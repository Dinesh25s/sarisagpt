import math

import numpy as np
import pytest

from sarisa.robotics.engine import RoboticsAnalyzer, compute_urdf_inertia, validate_inertia_tensor
from sarisa.simulation.ekf_precision_landing import EkfLandingConfig, run_ekf_precision_landing

SAMPLE_URDF = """
<robot name="sarisa_quad_arm">
  <link name="base_link"/>
  <link name="arm_link1"/>
  <link name="camera_mount"/>
  <joint name="arm_joint" type="revolute">
    <parent link="base_link"/>
    <child link="arm_link1"/>
    <limit lower="-1.5" upper="1.5" effort="12" velocity="3.0"/>
  </joint>
</robot>
"""

BAD_INERTIA_URDF = """
<robot name="bad_inertia_bot">
  <link name="link_x">
    <inertial>
      <mass value="2.0" />
      <inertia ixx="0.01" ixy="0.0" ixz="0.0" iyy="0.01" iyz="0.0" izz="0.5" />
    </inertial>
  </link>
</robot>
"""


def test_urdf_analyzer_kinematics_and_safety() -> None:
    ra = RoboticsAnalyzer()
    rep = ra.analyze_urdf(SAMPLE_URDF)
    assert rep.robot_name == "sarisa_quad_arm"
    assert rep.link_count == 3
    assert rep.inertia_valid is True
    assert "camera_mount" in rep.orphan_links

    bad_rep = ra.analyze_urdf(BAD_INERTIA_URDF)
    assert bad_rep.inertia_valid is False
    assert any("triangle inequality" in w.lower() for w in bad_rep.warnings)

    fk = ra.planar_2dof_fk_and_jacobian(1.0, 1.0, 0.0, 0.0)
    assert fk.end_effector_x_m == pytest.approx(2.0, abs=1e-5)
    assert fk.near_singularity is True  # stretched straight singularity

    interlock = ra.verify_actuation_interlock(human_approved=True)
    assert interlock["actuation_allowed"] is False


def test_cylinder_inertia_axes_steiner_and_triangle_regression() -> None:
    # Regression guard: rotating cylinder axis from z to x MUST shift minor axial moment to Ixx
    cyl_z = compute_urdf_inertia("cylinder", mass_kg=2.0, radius_m=0.05, length_m=0.6, axis="z")
    cyl_x = compute_urdf_inertia("cylinder", mass_kg=2.0, radius_m=0.05, length_m=0.6, axis="x")
    assert cyl_z.validation.valid is True
    assert cyl_x.validation.valid is True
    assert cyl_z.izz < cyl_z.ixx
    assert cyl_x.ixx < cyl_x.izz
    assert cyl_x.ixx == pytest.approx(cyl_z.izz, abs=1e-6)

    # Steiner parallel-axis offset adds m*d^2 and off-diagonals
    shifted = compute_urdf_inertia("box", mass_kg=3.0, x_m=0.2, y_m=0.2, z_m=0.2, origin_xyz=(0.1, 0.2, 0.0))
    assert shifted.ixy == pytest.approx(-3.0 * 0.1 * 0.2, abs=1e-6)
    assert shifted.validation.valid is True

    # Triangle inequality violation (swapped or corrupted axis moment) fails validation
    bad_tri = validate_inertia_tensor(ixx=0.02, iyy=0.02, izz=0.50)
    assert bad_tri.valid is False
    assert bad_tri.triangle_inequality_ok is False

    # Negative eigenvalue / non-positive-definite fails validation
    bad_pd = validate_inertia_tensor(ixx=0.1, iyy=0.1, izz=0.1, ixy=0.2)
    assert bad_pd.valid is False
    assert bad_pd.positive_definite is False


def test_ik_pid_and_mpc_solvers() -> None:
    ra = RoboticsAnalyzer()
    ik_ok = ra.planar_2dof_ik(l1_m=1.0, l2_m=0.8, target_x_m=1.1, target_y_m=0.7)
    assert ik_ok.reachable is True
    assert ik_ok.position_error_m < 1e-4

    ik_oob = ra.planar_2dof_ik(l1_m=1.0, l2_m=1.0, target_x_m=3.0, target_y_m=0.0)
    assert ik_oob.reachable is False
    assert ik_oob.clamped_to_workspace is True

    pid = ra.simulate_pid_step(kp=14.0, ki=3.5, kd=6.0)
    assert pid.stable is True
    assert pid.steady_state_error < 0.02

    mpc = ra.solve_linear_mpc_2d(initial_pos=2.0, horizon=14, u_max=3.0)
    assert mpc.converged is True
    assert mpc.max_abs_control <= 3.0001
    assert mpc.terminal_error < 0.1


def test_ekf_analytical_jacobian_and_landing_beats_baselines() -> None:
    # Verify finite-difference vs analytical EKF state transition Jacobian F
    dt = 0.05
    f_analytic = np.eye(9)
    f_analytic[0:3, 3:6] = np.eye(3) * dt
    f_analytic[0:3, 6:9] = -0.5 * (dt ** 2) * np.eye(3)
    f_analytic[3:6, 6:9] = -dt * np.eye(3)

    def propagate(x: np.ndarray, imu: np.ndarray) -> np.ndarray:
        out = x.copy()
        u = imu - x[6:9]
        out[0:3] += x[3:6] * dt + 0.5 * u * (dt ** 2)
        out[3:6] += u * dt
        return out

    x0 = np.array([1.0, -0.5, 5.0, 0.2, -0.1, -0.4, 0.05, -0.03, 0.02])
    imu0 = np.array([0.1, 0.2, 9.81])
    eps = 1e-6
    f_fd = np.zeros((9, 9))
    for j in range(9):
        dx = np.zeros(9)
        dx[j] = eps
        f_fd[:, j] = (propagate(x0 + dx, imu0) - propagate(x0 - dx, imu0)) / (2.0 * eps)
    assert np.max(np.abs(f_fd - f_analytic)) < 1e-8

    res = run_ekf_precision_landing(
        EkfLandingConfig(
            gust_magnitude_mps2=1.2,
            tag_dropout_start_s=6.0,
            tag_dropout_end_s=9.0,
        )
    )
    assert res.positive_definite_ok is True
    assert res.ekf_rmse_m < res.raw_gps_rmse_m
    assert res.ekf_rmse_m < res.complementary_rmse_m
    assert res.ekf_improvement_vs_raw_pct > 50.0
    assert math.isfinite(res.final_touchdown_error_m)
    assert "sarisa_ekf_landing_node.py" in res.artifacts
    assert "precision_landing.launch.py" in res.artifacts
    assert "Dockerfile.ros2_ekf" in res.artifacts
    assert res.sitl_status["physical_actuation_locked"] is True
