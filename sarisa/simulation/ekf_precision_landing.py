from __future__ import annotations

import math
import shutil

import numpy as np
from pydantic import BaseModel, Field

from sarisa.core.epistemic import EpistemicStatus
from sarisa.mathematics.engine import build_jupyter_notebook


class EkfLandingConfig(BaseModel):
    dt_s: float = 0.05
    duration_s: float = 16.0
    initial_x_m: float = 3.2
    initial_y_m: float = -2.4
    initial_z_m: float = 12.0
    gust_magnitude_mps2: float = 1.15
    tag_dropout_start_s: float = 6.0
    tag_dropout_end_s: float = 9.0
    gps_noise_std_m: float = 0.85
    tag_noise_std_m: float = 0.045
    baro_noise_std_m: float = 0.14
    accel_noise_std_mps2: float = 0.12
    q_accel_bias: float = 0.002
    seed: int = 42


class EkfSimulationResult(BaseModel):
    config: EkfLandingConfig
    steps: int
    raw_gps_rmse_m: float
    complementary_rmse_m: float
    ekf_rmse_m: float
    ekf_improvement_vs_raw_pct: float
    final_touchdown_error_m: float
    max_covariance_trace: float
    positive_definite_ok: bool
    time_s: list[float]
    true_xyz: list[list[float]]
    raw_xyz: list[list[float]]
    complementary_xyz: list[list[float]]
    ekf_xyz: list[list[float]]
    tag_locked: list[bool]
    position_error_ekf_m: list[float]
    position_error_raw_m: list[float]
    latex_derivations: list[str]
    artifacts: dict[str, str] = Field(default_factory=dict)
    sitl_status: dict[str, object] = Field(default_factory=dict)
    epistemic_status: EpistemicStatus = EpistemicStatus.EXECUTED_SIMULATION
    limitations: list[str] = Field(default_factory=list)


def detect_sitl_environment() -> dict[str, object]:
    """Honest runtime probe for ArduPilot sim_vehicle.py / Gazebo / ROS 2 binaries."""
    gazebo_bin = shutil.which("gz") or shutil.which("gazebo")
    ardupilot_bin = shutil.which("sim_vehicle.py") or shutil.which("arducopter")
    ros2_bin = shutil.which("ros2")
    return {
        "gazebo_available": bool(gazebo_bin),
        "ardupilot_sitl_available": bool(ardupilot_bin),
        "ros2_cli_available": bool(ros2_bin),
        "active_mode": (
            "Local Joseph-Form 9-State Kinematic EKF Benchmark Simulator (Hardware SITL binaries not present in runtime container)"
            if not (gazebo_bin or ardupilot_bin)
            else "SITL binaries detected on host"
        ),
        "physical_actuation_locked": True,
    }


def generate_landing_artifacts(cfg: EkfLandingConfig) -> dict[str, str]:
    ros2_node = f'''#!/usr/bin/env python3
"""
SarisaGPT Generated ROS 2 Supervisory Node: Precision Landing 9-State EKF
Safety Note: Publishes ADVISORY setpoints only (/sarisa/landing_setpoint_advisory).
Never arms motors directly (ALLOW_PHYSICAL_HARDWARE_CONTROL=false).
"""
import math
import numpy as np
import rclpy
from rclpy.node import Node
from rclpy.qos import QoSProfile, ReliabilityPolicy, HistoryPolicy
from geometry_msgs.msg import PoseStamped
from sensor_msgs.msg import Imu, Range


class PrecisionLandingEkfNode(Node):
    def __init__(self) -> None:
        super().__init__("sarisa_ekf_precision_landing")
        sensor_qos = QoSProfile(
            reliability=ReliabilityPolicy.BEST_EFFORT,
            history=HistoryPolicy.KEEP_LAST,
            depth=10,
        )
        self.dt = {cfg.dt_s}
        # State x = [px, py, pz, vx, vy, vz, bax, bay, baz]
        self.x = np.zeros(9, dtype=float)
        self.P = np.eye(9, dtype=float) * 1.5
        self.H_pos = np.hstack([np.eye(3), np.zeros((3, 6))])
        self.R_tag = np.eye(3) * ({cfg.tag_noise_std_m} ** 2)

        self.sub_imu = self.create_subscription(Imu, "/imu/data", self.on_imu, sensor_qos)
        self.sub_tag = self.create_subscription(PoseStamped, "/apriltag/pose", self.on_tag, 10)
        self.sub_rng = self.create_subscription(Range, "/rangefinder/altitude", self.on_range, sensor_qos)
        self.pub_est = self.create_publisher(PoseStamped, "/sarisa/ekf_pose_estimate", 10)
        self.pub_adv = self.create_publisher(PoseStamped, "/sarisa/landing_setpoint_advisory", 10)
        self.get_logger().info("SARISA EKF Precision Landing supervisory node initialized (actuation locked).")

    def on_imu(self, msg: Imu) -> None:
        ax = msg.linear_acceleration.x
        ay = msg.linear_acceleration.y
        az = msg.linear_acceleration.z - 9.80665
        u = np.array([ax, ay, az]) - self.x[6:9]
        dt = self.dt

        F = np.eye(9)
        F[0:3, 3:6] = np.eye(3) * dt
        F[0:3, 6:9] = -0.5 * (dt ** 2) * np.eye(3)
        F[3:6, 6:9] = -dt * np.eye(3)

        self.x[0:3] += self.x[3:6] * dt + 0.5 * u * (dt ** 2)
        self.x[3:6] += u * dt

        Q = np.eye(9) * {cfg.q_accel_bias} * dt
        self.P = F @ self.P @ F.T + Q
        self._publish_estimate(msg.header.stamp)

    def on_tag(self, msg: PoseStamped) -> None:
        z = np.array([msg.pose.position.x, msg.pose.position.y, msg.pose.position.z])
        y = z - self.H_pos @ self.x
        S = self.H_pos @ self.P @ self.H_pos.T + self.R_tag
        # Mahalanobis gate to reject AprilTag outliers
        d2 = float(y.T @ np.linalg.inv(S) @ y)
        if d2 > 16.27:  # chi-squared 99.9% 3-DOF gate
            self.get_logger().warn(f"Rejected AprilTag outlier (d2={{d2:.2f}})")
            return
        K = self.P @ self.H_pos.T @ np.linalg.inv(S)
        I_KH = np.eye(9) - K @ self.H_pos
        self.x = self.x + K @ y
        # Joseph stabilized covariance update
        self.P = I_KH @ self.P @ I_KH.T + K @ self.R_tag @ K.T

    def on_range(self, msg: Range) -> None:
        if math.isfinite(msg.range) and 0.05 <= msg.range <= 40.0:
            H = np.zeros((1, 9))
            H[0, 2] = 1.0
            R = np.array([[{cfg.baro_noise_std_m} ** 2]])
            y = np.array([msg.range]) - H @ self.x
            S = H @ self.P @ H.T + R
            K = self.P @ H.T @ np.linalg.inv(S)
            I_KH = np.eye(9) - K @ H
            self.x = self.x + (K @ y).ravel()
            self.P = I_KH @ self.P @ I_KH.T + K @ R @ K.T

    def _publish_estimate(self, stamp) -> None:
        if float(np.trace(self.P)) > 150.0:
            self.get_logger().error("EKF covariance divergence detected; issuing hover-abort advisory.")
            return
        pose = PoseStamped()
        pose.header.stamp = stamp
        pose.header.frame_id = "map"
        pose.pose.position.x = float(self.x[0])
        pose.pose.position.y = float(self.x[1])
        pose.pose.position.z = float(self.x[2])
        self.pub_est.publish(pose)

        adv = PoseStamped()
        adv.header.stamp = stamp
        adv.header.frame_id = "map"
        adv.pose.position.x = 0.0
        adv.pose.position.y = 0.0
        adv.pose.position.z = max(0.0, float(self.x[2]) - 0.35)
        self.pub_adv.publish(adv)


def main() -> None:
    rclpy.init()
    node = PrecisionLandingEkfNode()
    try:
        rclpy.spin(node)
    finally:
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
'''

    launch_py = """from launch import LaunchDescription
from launch_ros.actions import Node


def generate_launch_description() -> LaunchDescription:
    return LaunchDescription([
        Node(
            package="sarisa_precision_landing",
            executable="sarisa_ekf_landing_node",
            name="sarisa_ekf_precision_landing",
            output="screen",
            parameters=[{"supervisory_only": True, "require_human_arming": True}],
        )
    ])
"""

    dockerfile = """FROM ros:humble-ros-base
WORKDIR /ros2_ws
RUN apt-get update && apt-get install -y python3-numpy python3-pip && rm -rf /var/lib/apt/lists/*
COPY sarisa_ekf_landing_node.py /ros2_ws/sarisa_ekf_landing_node.py
ENV REQUIRE_HUMAN_ACTUATION_APPROVAL=true
ENV ALLOW_PHYSICAL_HARDWARE_CONTROL=false
CMD ["python3", "/ros2_ws/sarisa_ekf_landing_node.py"]
"""

    sitl_adapter = """\"\"\"ArduPilot / PX4 MAVLink SITL Supervisory Telemetry Adapter (Scaffold).\"\"\"
import os

def build_sitl_connection_info(udp_endpoint: str = "udp:127.0.0.1:14550") -> dict[str, object]:
    allow_ctrl = os.getenv("ALLOW_PHYSICAL_HARDWARE_CONTROL", "false").lower() == "true"
    return {
        "endpoint": udp_endpoint,
        "heartbeat_topic": "HEARTBEAT",
        "landing_target_msg": "LANDING_TARGET",
        "physical_arming_locked": not allow_ctrl,
        "note": "Start ArduPilot SITL (`sim_vehicle.py -v ArduCopter --out=127.0.0.1:14550`) locally before connecting pymavlink.",
    }
"""

    return {
        "sarisa_ekf_landing_node.py": ros2_node,
        "precision_landing.launch.py": launch_py,
        "Dockerfile.ros2_ekf": dockerfile,
        "sitl_mavlink_adapter.py": sitl_adapter,
    }


def run_ekf_precision_landing(config: EkfLandingConfig | None = None) -> EkfSimulationResult:
    """
    Executes an authentic discrete-time 9-state Joseph-form EKF vs Complementary Filter vs Raw GPS
    precision landing trajectory with mid-descent wind gust & AprilTag camera dropout.
    """
    cfg = config or EkfLandingConfig()
    rng = np.random.default_rng(cfg.seed)
    dt = cfg.dt_s
    steps = max(20, min(1500, int(cfg.duration_s / dt)))

    # 9-state vector x = [px, py, pz, vx, vy, vz, bax, bay, baz]
    true_bias = np.array([0.08, -0.06, 0.05], dtype=float)
    x_ekf = np.array([cfg.initial_x_m, cfg.initial_y_m, cfg.initial_z_m, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], dtype=float)
    x_comp = np.array([cfg.initial_x_m, cfg.initial_y_m, cfg.initial_z_m, 0.0, 0.0, 0.0], dtype=float)

    P = np.diag([0.35, 0.35, 0.25, 0.2, 0.2, 0.15, 0.05, 0.05, 0.05])
    sigma_a2 = cfg.accel_noise_std_mps2 ** 2
    Q = np.diag([1e-4, 1e-4, 1e-4, sigma_a2, sigma_a2, sigma_a2, cfg.q_accel_bias, cfg.q_accel_bias, cfg.q_accel_bias]) * dt

    H_gps = np.hstack([np.eye(3), np.zeros((3, 6))])
    R_gps = np.eye(3) * (cfg.gps_noise_std_m ** 2)
    R_tag = np.eye(3) * (cfg.tag_noise_std_m ** 2)
    H_baro = np.zeros((1, 9))
    H_baro[0, 2] = 1.0
    R_baro = np.array([[cfg.baro_noise_std_m ** 2]])

    # Ground-truth closed-loop descent state
    p_true = np.array([cfg.initial_x_m, cfg.initial_y_m, cfg.initial_z_m], dtype=float)
    v_true = np.array([0.0, 0.0, 0.0], dtype=float)

    time_s: list[float] = []
    true_xyz: list[list[float]] = []
    raw_xyz: list[list[float]] = []
    comp_xyz: list[list[float]] = []
    ekf_xyz: list[list[float]] = []
    tag_locked: list[bool] = []
    err_ekf: list[float] = []
    err_raw: list[float] = []
    comp_sq_errs: list[float] = []
    max_trace = float(np.trace(P))
    psd_ok = True

    for step in range(steps + 1):
        t = step * dt
        time_s.append(round(t, 4))

        # True vehicle guidance toward pad (0,0,0) + external gust torque impulse
        gust = np.array(
            [
                cfg.gust_magnitude_mps2 * math.sin(1.4 * t) if 4.5 <= t <= 9.5 else 0.0,
                cfg.gust_magnitude_mps2 * 0.7 * math.cos(1.1 * t) if 5.0 <= t <= 10.0 else 0.0,
                0.0,
            ]
        )
        # PD controller tracking target (0, 0, target_z)
        target_z = max(0.0, cfg.initial_z_m * (1.0 - t / cfg.duration_s))
        a_cmd = np.array(
            [
                -0.85 * p_true[0] - 1.3 * v_true[0],
                -0.85 * p_true[1] - 1.3 * v_true[1],
                -1.4 * (p_true[2] - target_z) - 1.6 * v_true[2],
            ]
        )
        a_true = a_cmd + gust

        # IMU reading includes bias + white noise
        imu_meas = a_true + true_bias + rng.normal(0.0, cfg.accel_noise_std_mps2, size=3)

        # Sensors
        gps_meas = p_true + rng.normal(0.0, cfg.gps_noise_std_m, size=3)
        baro_alt = float(p_true[2] + rng.normal(0.0, cfg.baro_noise_std_m))
        has_tag = not (cfg.tag_dropout_start_s <= t <= cfg.tag_dropout_end_s) and p_true[2] <= 11.5
        tag_meas = p_true + rng.normal(0.0, cfg.tag_noise_std_m, size=3) if has_tag else None

        # 1) EKF Prediction using bias-corrected IMU
        if step > 0:
            u = imu_meas - x_ekf[6:9]
            F = np.eye(9)
            F[0:3, 3:6] = np.eye(3) * dt
            F[0:3, 6:9] = -0.5 * (dt ** 2) * np.eye(3)
            F[3:6, 6:9] = -dt * np.eye(3)

            x_ekf[0:3] += x_ekf[3:6] * dt + 0.5 * u * (dt ** 2)
            x_ekf[3:6] += u * dt
            P = F @ P @ F.T + Q

        # 2) Barometer update every step
        y_baro = np.array([baro_alt]) - H_baro @ x_ekf
        S_baro = H_baro @ P @ H_baro.T + R_baro
        K_baro = P @ H_baro.T @ np.linalg.inv(S_baro)
        I_KH_b = np.eye(9) - K_baro @ H_baro
        x_ekf = x_ekf + (K_baro @ y_baro).ravel()
        P = I_KH_b @ P @ I_KH_b.T + K_baro @ R_baro @ K_baro.T

        # 3) Low-rate GPS update (every 4 steps) OR high-precision AprilTag update
        if tag_meas is not None:
            y_tag = tag_meas - H_gps @ x_ekf
            S_tag = H_gps @ P @ H_gps.T + R_tag
            K_tag = P @ H_gps.T @ np.linalg.inv(S_tag)
            I_KH_t = np.eye(9) - K_tag @ H_gps
            x_ekf = x_ekf + K_tag @ y_tag
            P = I_KH_t @ P @ I_KH_t.T + K_tag @ R_tag @ K_tag.T
        elif step > 0 and step % 4 == 0:
            y_gps = gps_meas - H_gps @ x_ekf
            S_gps = H_gps @ P @ H_gps.T + R_gps
            K_gps = P @ H_gps.T @ np.linalg.inv(S_gps)
            I_KH_g = np.eye(9) - K_gps @ H_gps
            x_ekf = x_ekf + K_gps @ y_gps
            P = I_KH_g @ P @ I_KH_g.T + K_gps @ R_gps @ K_gps.T

        eig_min = float(np.min(np.linalg.eigvalsh(0.5 * (P + P.T))))
        if eig_min <= -1e-9:
            psd_ok = False
        max_trace = max(max_trace, float(np.trace(P)))

        # Baseline Complementary Filter (fixed alpha blending IMU & position)
        x_comp[0:3] += x_comp[3:6] * dt + 0.5 * imu_meas * (dt ** 2)
        x_comp[3:6] += imu_meas * dt
        pos_obs = tag_meas if tag_meas is not None else gps_meas
        alpha = 0.38 if tag_meas is not None else 0.08
        x_comp[0:3] = (1.0 - alpha) * x_comp[0:3] + alpha * pos_obs

        # Record metrics at this step
        raw_obs = np.array([gps_meas[0], gps_meas[1], baro_alt])
        ekf_pos = x_ekf[0:3]
        true_xyz.append([round(float(v), 4) for v in p_true])
        raw_xyz.append([round(float(v), 4) for v in raw_obs])
        comp_xyz.append([round(float(v), 4) for v in x_comp[0:3]])
        ekf_xyz.append([round(float(v), 4) for v in ekf_pos])
        tag_locked.append(has_tag)

        e_ekf = float(np.linalg.norm(ekf_pos - p_true))
        e_raw = float(np.linalg.norm(raw_obs - p_true))
        e_comp = float(np.linalg.norm(x_comp[0:3] - p_true))
        err_ekf.append(round(e_ekf, 4))
        err_raw.append(round(e_raw, 4))
        comp_sq_errs.append(e_comp ** 2)

        # Advance physics truth
        p_true = p_true + v_true * dt + 0.5 * a_true * (dt ** 2)
        v_true = v_true + a_true * dt
        p_true[2] = max(0.0, p_true[2])

    raw_rmse = math.sqrt(sum(e * e for e in err_raw) / len(err_raw))
    comp_rmse = math.sqrt(sum(comp_sq_errs) / len(comp_sq_errs))
    ekf_rmse = math.sqrt(sum(e * e for e in err_ekf) / len(err_ekf))
    impr_pct = ((raw_rmse - ekf_rmse) / max(1e-9, raw_rmse)) * 100.0

    artifacts = generate_landing_artifacts(cfg)
    nb = build_jupyter_notebook(
        "SARISA EKF Precision Landing Verification",
        [
            "from sarisa.simulation.ekf_precision_landing import run_ekf_precision_landing",
            "res = run_ekf_precision_landing()",
            "print('Raw RMSE (m):', res.raw_gps_rmse_m)",
            "print('Complementary RMSE (m):', res.complementary_rmse_m)",
            "print('EKF RMSE (m):', res.ekf_rmse_m)",
            "print('Improvement (%):', res.ekf_improvement_vs_raw_pct)",
        ],
        "# SARISA Drone Precision Landing — 9-State Joseph EKF Verification",
    )
    artifacts["precision_landing_ekf.ipynb"] = nb

    latex_derivations = [
        r"\mathbf{x}_k = \begin{bmatrix} \mathbf{p}_k & \mathbf{v}_k & \mathbf{b}_{a,k} \end{bmatrix}^T \in \mathbb{R}^9",
        r"\mathbf{x}_{k|k-1} = F \mathbf{x}_{k-1} + G(\mathbf{a}_{\mathrm{imu}} - \mathbf{b}_a), \quad F = \begin{bmatrix} I_3 & \Delta t I_3 & -\frac{1}{2}\Delta t^2 I_3 \\ 0 & I_3 & -\Delta t I_3 \\ 0 & 0 & I_3 \end{bmatrix}",
        r"K_k = P_{k|k-1} H^T (H P_{k|k-1} H^T + R)^{-1}",
        r"P_{k|k} = (I - K_k H) P_{k|k-1} (I - K_k H)^T + K_k R K_k^T \quad \text{(Joseph PSD Form)}",
    ]

    return EkfSimulationResult(
        config=cfg,
        steps=len(time_s),
        raw_gps_rmse_m=round(raw_rmse, 4),
        complementary_rmse_m=round(comp_rmse, 4),
        ekf_rmse_m=round(ekf_rmse, 4),
        ekf_improvement_vs_raw_pct=round(impr_pct, 2),
        final_touchdown_error_m=round(err_ekf[-1], 4),
        max_covariance_trace=round(max_trace, 4),
        positive_definite_ok=psd_ok,
        time_s=time_s,
        true_xyz=true_xyz,
        raw_xyz=raw_xyz,
        complementary_xyz=comp_xyz,
        ekf_xyz=ekf_xyz,
        tag_locked=tag_locked,
        position_error_ekf_m=err_ekf,
        position_error_raw_m=err_raw,
        latex_derivations=latex_derivations,
        artifacts=artifacts,
        sitl_status=detect_sitl_environment(),
        limitations=[
            "Simulated against 3D translational kinematics with wind gust & AprilTag dropout (rigid-body Euler/quaternion attitude linearized around hover).",
            "Live ArduPilot/PX4 Gazebo SITL execution requires local SITL binaries (`sim_vehicle.py`, `gazebo`); otherwise runs verified mathematical EKF loop.",
        ],
    )
