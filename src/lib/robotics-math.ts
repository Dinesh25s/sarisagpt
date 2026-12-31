export interface Quaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface NedEnuResult {
  inputEulerDeg: { roll: number; pitch: number; yaw: number };
  nedQuaternion: Quaternion;
  enuQuaternion: Quaternion;
  enuEulerDeg: { roll: number; pitch: number; yaw: number };
  rotationMatrixNedToEnu: number[][];
  rotationMatrixValidSo3: boolean;
  ros2TransformNote: string;
}

export function validateRotationMatrixSO3(r: number[][], tol = 1e-5): {
  valid: boolean;
  maxOrthoError: number;
  determinant: number;
} {
  if (r.length !== 3 || r.some((row) => row.length !== 3)) {
    return { valid: false, maxOrthoError: Number.POSITIVE_INFINITY, determinant: Number.NaN };
  }
  let maxOrthoError = 0;
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const dot = r[0][i] * r[0][j] + r[1][i] * r[1][j] + r[2][i] * r[2][j];
      const expected = i === j ? 1 : 0;
      maxOrthoError = Math.max(maxOrthoError, Math.abs(dot - expected));
    }
  }
  const det =
    r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1]) -
    r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0]) +
    r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]);
  return {
    valid: maxOrthoError <= tol && Math.abs(det - 1) <= tol,
    maxOrthoError: Number(maxOrthoError.toExponential(3)),
    determinant: Number(det.toFixed(6)),
  };
}

export function nedPositionToEnu(northM: number, eastM: number, downM: number): { xEastM: number; yNorthM: number; zUpM: number } {
  return { xEastM: eastM, yNorthM: northM, zUpM: -downM };
}

export function enuPositionToNed(eastM: number, northM: number, upM: number): { northM: number; eastM: number; downM: number } {
  return { northM, eastM, downM: -upM };
}

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

export function normalizeQuaternion(q: Quaternion): Quaternion {
  const norm = Math.hypot(q.x, q.y, q.z, q.w);
  if (norm < 1e-12) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / norm, y: q.y / norm, z: q.z / norm, w: q.w / norm };
}

export function eulerDegToQuaternion(rollDeg: number, pitchDeg: number, yawDeg: number): Quaternion {
  const cr = Math.cos(rollDeg * DEG_TO_RAD * 0.5);
  const sr = Math.sin(rollDeg * DEG_TO_RAD * 0.5);
  const cp = Math.cos(pitchDeg * DEG_TO_RAD * 0.5);
  const sp = Math.sin(pitchDeg * DEG_TO_RAD * 0.5);
  const cy = Math.cos(yawDeg * DEG_TO_RAD * 0.5);
  const sy = Math.sin(yawDeg * DEG_TO_RAD * 0.5);

  return normalizeQuaternion({
    w: cr * cp * cy + sr * sp * sy,
    x: sr * cp * cy - cr * sp * sy,
    y: cr * sp * cy + sr * cp * sy,
    z: cr * cp * sy - sr * sp * cy,
  });
}

export function quaternionToEulerDeg(input: Quaternion): { roll: number; pitch: number; yaw: number } {
  const q = normalizeQuaternion(input);
  const { x, y, z, w } = q;

  const sinrCosp = 2 * (w * x + y * z);
  const cosrCosp = 1 - 2 * (x * x + y * y);
  const roll = Math.atan2(sinrCosp, cosrCosp) * RAD_TO_DEG;

  const sinp = 2 * (w * y - z * x);
  const pitch = (Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp)) * RAD_TO_DEG;

  const sinyCosp = 2 * (w * z + x * y);
  const cosyCosp = 1 - 2 * (y * y + z * z);
  const yaw = Math.atan2(sinyCosp, cosyCosp) * RAD_TO_DEG;

  return {
    roll: Number(roll.toFixed(3)),
    pitch: Number(pitch.toFixed(3)),
    yaw: Number(yaw.toFixed(3)),
  };
}

/**
 * Converts aerospace NED/FRD attitude (North-East-Down, Forward-Right-Down)
 * into ROS 2 REP-103 ENU/FLU attitude (East-North-Up, Forward-Left-Up).
 * World NED -> ENU swaps X/Y and negates Z; Body FRD -> FLU negates Y and Z.
 */
export function convertNedToEnu(rollNedDeg: number, pitchNedDeg: number, yawNedDeg: number): NedEnuResult {
  const nedQuaternion = eulerDegToQuaternion(rollNedDeg, pitchNedDeg, yawNedDeg);
  // ENU equivalent from aerospace NED:
  // roll_enu = roll_ned, pitch_enu = -pitch_ned, yaw_enu = (90 - yaw_ned) wrapped to [-180, 180]
  let yawEnu = 90 - yawNedDeg;
  while (yawEnu > 180) yawEnu -= 360;
  while (yawEnu < -180) yawEnu += 360;

  const enuEulerDeg = {
    roll: Number(rollNedDeg.toFixed(3)),
    pitch: Number((-pitchNedDeg).toFixed(3)),
    yaw: Number(yawEnu.toFixed(3)),
  };
  const enuQuaternion = eulerDegToQuaternion(enuEulerDeg.roll, enuEulerDeg.pitch, enuEulerDeg.yaw);
  const rotMat = [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ];

  return {
    inputEulerDeg: { roll: rollNedDeg, pitch: pitchNedDeg, yaw: yawNedDeg },
    nedQuaternion: {
      x: Number(nedQuaternion.x.toFixed(5)),
      y: Number(nedQuaternion.y.toFixed(5)),
      z: Number(nedQuaternion.z.toFixed(5)),
      w: Number(nedQuaternion.w.toFixed(5)),
    },
    enuQuaternion: {
      x: Number(enuQuaternion.x.toFixed(5)),
      y: Number(enuQuaternion.y.toFixed(5)),
      z: Number(enuQuaternion.z.toFixed(5)),
      w: Number(enuQuaternion.w.toFixed(5)),
    },
    enuEulerDeg,
    rotationMatrixNedToEnu: rotMat,
    rotationMatrixValidSo3: validateRotationMatrixSO3(rotMat).valid,
    ros2TransformNote:
      "Position mapping: ENU(x=East, y=North, z=Up) = NED(y_E, x_N, -z_D). Never feed ENU +Z directly to PX4 TrajectorySetpoint without uas_flight_bridge.",
  };
}

export interface UavPropulsionInput {
  auwKg: number;
  rotorCount: number;
  maxThrustPerRotorKg: number;
  hoverEfficiencyGPerW?: number;
  batteryCellsS: number;
  batteryCapacityMah: number;
  avionicsDrawW?: number;
  cruiseMultiplier?: number;
}

export interface UavPropulsionResult {
  totalMaxThrustKg: number;
  thrustToWeightRatio: number;
  hoverThrottlePct: number;
  maxPayloadHeadroomKg: number;
  hoverPowerW: number;
  hoverCurrentA: number;
  usableWh: number;
  estimatedHoverMinutes: number;
  estimatedCruiseMinutes: number;
  status: "OPTIMAL (>= 2.0 TWR)" | "MARGINAL (1.5 - 2.0 TWR)" | "UNSAFE (< 1.5 TWR)";
  recommendation: string;
}

export function calculateUavPropulsion(input: UavPropulsionInput): UavPropulsionResult {
  const auwKg = Math.max(0.2, input.auwKg);
  const rotorCount = Math.max(1, Math.round(input.rotorCount));
  const maxThrustPerRotorKg = Math.max(0.1, input.maxThrustPerRotorKg);
  const efficiencyGPerW = Math.max(2.5, input.hoverEfficiencyGPerW ?? 7.5);
  const cells = Math.max(2, Math.round(input.batteryCellsS));
  const mah = Math.max(500, input.batteryCapacityMah);
  const avionicsW = Math.max(5, input.avionicsDrawW ?? 22);
  const cruiseMult = Math.max(1.0, input.cruiseMultiplier ?? 1.28);

  const totalMaxThrustKg = Number((rotorCount * maxThrustPerRotorKg).toFixed(2));
  const thrustToWeightRatio = Number((totalMaxThrustKg / auwKg).toFixed(2));
  // Quadratic thrust-throttle curve approximation: throttle ~ sqrt(W / T_max)
  const hoverThrottlePct = Number(Math.min(100, Math.sqrt(auwKg / totalMaxThrustKg) * 100).toFixed(1));
  // Max AUW for safe 2.0:1 hover margin
  const maxPayloadHeadroomKg = Number((totalMaxThrustKg / 2.0 - auwKg).toFixed(2));

  const nominalVoltage = cells * 3.7;
  const hoverShaftW = (auwKg * 1000) / efficiencyGPerW;
  const hoverPowerW = Number((hoverShaftW + avionicsW).toFixed(1));
  const hoverCurrentA = Number((hoverPowerW / nominalVoltage).toFixed(1));

  const totalWh = (mah / 1000) * nominalVoltage;
  const usableWh = Number((totalWh * 0.85).toFixed(1)); // 15% LiPo reserve per UAS_Common_Core
  const estimatedHoverMinutes = Number(((usableWh / hoverPowerW) * 60).toFixed(1));
  const estimatedCruiseMinutes = Number(((usableWh / (hoverPowerW * cruiseMult)) * 60).toFixed(1));

  const status =
    thrustToWeightRatio >= 2.0
      ? "OPTIMAL (>= 2.0 TWR)"
      : thrustToWeightRatio >= 1.5
      ? "MARGINAL (1.5 - 2.0 TWR)"
      : "UNSAFE (< 1.5 TWR)";

  const recommendation =
    thrustToWeightRatio >= 2.0
      ? `Safe flight envelope (${hoverThrottlePct}% hover throttle, ${maxPayloadHeadroomKg >= 0 ? `+${maxPayloadHeadroomKg} kg` : "0 kg"} headroom at 2.0:1 gate). Configure UAS_Common_Core battery RTL at 25% (${(totalWh * 0.25).toFixed(0)} Wh remaining).`
      : thrustToWeightRatio >= 1.5
      ? `Low control authority in wind gusts (${hoverThrottlePct}% hover throttle). Increase prop pitch/motor KV or shave ${(auwKg - totalMaxThrustKg / 2).toFixed(2)} kg AUW before field flight.`
      : `CRITICAL: Thrust-to-weight ${thrustToWeightRatio}:1 cannot maintain safe attitude recovery. Do not fly until TWR >= 2.0:1.`;

  return {
    totalMaxThrustKg,
    thrustToWeightRatio,
    hoverThrottlePct,
    maxPayloadHeadroomKg,
    hoverPowerW,
    hoverCurrentA,
    usableWh,
    estimatedHoverMinutes,
    estimatedCruiseMinutes,
    status,
    recommendation,
  };
}

export interface InertiaValidation {
  valid: boolean;
  positiveDefinite: boolean;
  triangleInequalityOk: boolean;
  warnings: string[];
}

export interface UrdfInertiaResult {
  shape: "box" | "cylinder" | "sphere";
  axis?: "x" | "y" | "z";
  massKg: number;
  ixx: number;
  iyy: number;
  izz: number;
  ixy: number;
  ixz: number;
  iyz: number;
  validation: InertiaValidation;
  urdfXml: string;
}

export function validateInertiaTensor(params: {
  ixx: number;
  iyy: number;
  izz: number;
  ixy?: number;
  ixz?: number;
  iyz?: number;
  tol?: number;
}): InertiaValidation {
  const { ixx, iyy, izz, ixy = 0, ixz = 0, iyz = 0, tol = 1e-12 } = params;
  const warnings: string[] = [];
  if (ixx <= 0 || iyy <= 0 || izz <= 0) {
    warnings.push("Diagonal moments ixx, iyy, izz must be strictly positive.");
  }
  const d1 = ixx;
  const d2 = ixx * iyy - ixy * ixy;
  const det =
    ixx * (iyy * izz - iyz * iyz) -
    ixy * (ixy * izz - iyz * ixz) +
    ixz * (ixy * iyz - iyy * ixz);
  const positiveDefinite = d1 > tol && d2 > tol && det > tol;
  if (!positiveDefinite) {
    warnings.push("Inertia tensor fails Sylvester positive-definiteness test.");
  }
  const triOk =
    ixx + iyy + tol >= izz &&
    ixx + izz + tol >= iyy &&
    iyy + izz + tol >= ixx;
  if (!triOk) {
    warnings.push("Inertia tensor violates principal triangle inequality (I1 + I2 >= I3); verify cylinder axis/units.");
  }
  return {
    valid: positiveDefinite && triOk && warnings.length === 0,
    positiveDefinite,
    triangleInequalityOk: triOk,
    warnings,
  };
}

export function calculateUrdfInertia(params: {
  shape: "box" | "cylinder" | "sphere";
  massKg: number;
  xM?: number;
  yM?: number;
  zM?: number;
  radiusM?: number;
  lengthM?: number;
  axis?: "x" | "y" | "z";
  originXyzM?: [number, number, number];
}): UrdfInertiaResult {
  const m = Math.max(0.01, params.massKg);
  const axis = params.axis ?? "z";
  let ixx = 0;
  let iyy = 0;
  let izz = 0;

  if (params.shape === "box") {
    const x = Math.max(0.01, params.xM ?? 0.4);
    const y = Math.max(0.01, params.yM ?? 0.3);
    const z = Math.max(0.01, params.zM ?? 0.12);
    ixx = (m / 12) * (y * y + z * z);
    iyy = (m / 12) * (x * x + z * z);
    izz = (m / 12) * (x * x + y * y);
  } else if (params.shape === "cylinder") {
    const r = Math.max(0.01, params.radiusM ?? 0.1);
    const l = Math.max(0.01, params.lengthM ?? 0.25);
    const iAxial = 0.5 * m * r * r;
    const iTrans = (m / 12) * (3 * r * r + l * l);
    if (axis === "x") {
      ixx = iAxial;
      iyy = iTrans;
      izz = iTrans;
    } else if (axis === "y") {
      ixx = iTrans;
      iyy = iAxial;
      izz = iTrans;
    } else {
      ixx = iTrans;
      iyy = iTrans;
      izz = iAxial;
    }
  } else {
    const r = Math.max(0.01, params.radiusM ?? 0.12);
    ixx = 0.4 * m * r * r;
    iyy = ixx;
    izz = ixx;
  }

  const [ox, oy, oz] = params.originXyzM ?? [0, 0, 0];
  ixx += m * (oy * oy + oz * oz);
  iyy += m * (ox * ox + oz * oz);
  izz += m * (ox * ox + oy * oy);
  const ixy = -m * ox * oy;
  const ixz = -m * ox * oz;
  const iyz = -m * oy * oz;

  const validation = validateInertiaTensor({ ixx, iyy, izz, ixy, ixz, iyz });
  const fmt = (v: number) => v.toFixed(6);
  const urdfXml = [
    "<inertial>",
    `  <origin xyz="${ox.toFixed(4)} ${oy.toFixed(4)} ${oz.toFixed(4)}" rpy="0 0 0" />`,
    `  <mass value="${m.toFixed(4)}" />`,
    `  <inertia ixx="${fmt(ixx)}" ixy="${fmt(ixy)}" ixz="${fmt(ixz)}" iyy="${fmt(iyy)}" iyz="${fmt(iyz)}" izz="${fmt(izz)}" />`,
    "</inertial>",
  ].join("\n");

  return {
    shape: params.shape,
    axis,
    massKg: m,
    ixx: Number(ixx.toFixed(6)),
    iyy: Number(iyy.toFixed(6)),
    izz: Number(izz.toFixed(6)),
    ixy: Number(ixy.toFixed(6)),
    ixz: Number(ixz.toFixed(6)),
    iyz: Number(iyz.toFixed(6)),
    validation,
    urdfXml,
  };
}

export interface BandwidthResult {
  mode: "camera" | "lidar";
  megabitsPerSec: number;
  megabytesPerSec: number;
  gbPerMinute: number;
  gbPerHour: number;
  linkAssessment: string;
}

export function estimateSensorBandwidth(params: {
  mode: "camera" | "lidar";
  width?: number;
  height?: number;
  fps?: number;
  bytesPerPixel?: number;
  pointsPerSec?: number;
  bytesPerPoint?: number;
}): BandwidthResult {
  const bytesPerSec =
    params.mode === "camera"
      ? Math.max(1, params.width ?? 1280) *
        Math.max(1, params.height ?? 720) *
        Math.max(1, params.fps ?? 30) *
        Math.max(1, params.bytesPerPixel ?? 3)
      : Math.max(1000, params.pointsPerSec ?? 1310720) * Math.max(4, params.bytesPerPoint ?? 16);

  const megabytesPerSec = Number((bytesPerSec / 1e6).toFixed(2));
  const megabitsPerSec = Number(((bytesPerSec * 8) / 1e6).toFixed(1));
  const gbPerMinute = Number(((bytesPerSec * 60) / 1e9).toFixed(2));
  const gbPerHour = Number(((bytesPerSec * 3600) / 1e9).toFixed(1));

  const linkAssessment =
    megabitsPerSec > 850
      ? "EXCEEDS 1GbE raw link: enable GStreamer H.264/H.265 NVENC hardware compression or downsample FPS."
      : megabitsPerSec > 100
      ? "Fits 1GbE / PCIe internal bus; too heavy for raw Wi-Fi telemetry — use compressed image_transport or Zenoh."
      : "Fits Gigabit Ethernet and local Jetson CSI/USB3 capture with comfortable headroom.";

  return { mode: params.mode, megabitsPerSec, megabytesPerSec, gbPerMinute, gbPerHour, linkAssessment };
}

export function generateDdsZenohConfig(params: {
  middleware: "zenoh" | "cyclonedds" | "fastdds";
  domainId?: number;
  interfaceName?: string;
  multicastDisabled?: boolean;
}): { middleware: string; envVars: string[]; configSnippet: string; guidance: string } {
  const domainId = Math.max(0, Math.min(232, Math.round(params.domainId ?? 0)));
  const iface = params.interfaceName || "eth0";

  if (params.middleware === "zenoh") {
    return {
      middleware: "rmw_zenoh_cpp",
      envVars: [`ROS_DOMAIN_ID=${domainId}`, "RMW_IMPLEMENTATION=rmw_zenoh_cpp"],
      configSnippet: `{
  mode: "router",
  listen: { endpoints: ["tcp/0.0.0.0:7447"] },
  scouting: {
    multicast: { enabled: ${params.multicastDisabled ? "false" : "true"} }
  },
  transport: {
    unicast: { lowlatency: true }
  }
}`,
      guidance:
        "rmw_zenoh_cpp eliminates DDS SPDP multicast discovery storms across tactical mesh/4G/Wi-Fi UAV swarms.",
    };
  }

  if (params.middleware === "cyclonedds") {
    return {
      middleware: "rmw_cyclonedds_cpp",
      envVars: [
        `ROS_DOMAIN_ID=${domainId}`,
        "RMW_IMPLEMENTATION=rmw_cyclonedds_cpp",
        "CYCLONEDDS_URI=file:///etc/ros/cyclonedds.xml",
      ],
      configSnippet: `<CycloneDDS>
  <Domain id="${domainId}">
    <General>
      <Interfaces><NetworkInterface name="${iface}" /></Interfaces>
      <AllowMulticast>${params.multicastDisabled ? "false" : "spdp"}</AllowMulticast>
    </General>
    <Internal>
      <SocketReceiveBufferSize min="10MB"/>
    </Internal>
  </Domain>
</CycloneDDS>`,
      guidance:
        "Pin NetworkInterface to your companion-to-FCU Ethernet interface and keep Best-Effort QoS for PX4 sensor/odometry topics.",
    };
  }

  return {
    middleware: "rmw_fastrtps_cpp",
    envVars: [
      `ROS_DOMAIN_ID=${domainId}`,
      "RMW_IMPLEMENTATION=rmw_fastrtps_cpp",
      "FASTRTPS_DEFAULT_PROFILES_FILE=/etc/ros/fastdds.xml",
    ],
    configSnippet: `<profiles xmlns="http://www.eprosima.com/XMLSchemas/fastRTPS_Profiles">
  <participant profile_name="sarisa_fastdds" is_default_profile="true">
    <rtps>
      <builtin>
        <discovery_config>
          <leaseDuration><sec>5</sec></leaseDuration>
        </discovery_config>
      </builtin>
    </rtps>
  </participant>
</profiles>`,
    guidance:
      "Use FastDDS SHM transport for co-located Jetson perception + control nodes; match PX4 uXRCE-DDS QoS reliability.",
  };
}

export function generateRos2Scaffold(params: {
  target: "px4-offboard" | "ardupilot-mavros" | "dockerfile" | "uas-yaml";
  rosDistro?: "humble" | "jazzy" | "lyrical";
  vehicleType?: "multirotor" | "fixed_wing" | "vtol";
}): { title: string; language: string; code: string; notes: string } {
  const distro = params.rosDistro || "humble";
  const vehicle = params.vehicleType || "multirotor";

  if (params.target === "dockerfile") {
    return {
      title: `ROS 2 ${distro.toUpperCase()} + Gazebo + PX4/ArduPilot Dockerfile`,
      language: "dockerfile",
      code: `FROM ros:${distro}-ros-base
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \\
  python3-colcon-common-extensions python3-pip git curl \\
  ros-${distro}-rmw-zenoh-cpp ros-${distro}-mavros ros-${distro}-cv-bridge \\
  && rm -rf /var/lib/apt/lists/*
WORKDIR /ros2_ws
COPY src ./src
RUN . /opt/ros/${distro}/setup.sh && colcon build --symlink-install
CMD ["bash", "-lc", "source /opt/ros/${distro}/setup.sh && source install/setup.bash && exec bash"]`,
      notes: `Pinned for ROS 2 ${distro}; swap base image to nvcr.io/nvidia/l4t-jetpack for Jetson Orin TensorRT builds.`,
    };
  }

  if (params.target === "uas-yaml") {
    return {
      title: `SARISA UAS_${vehicle.toUpperCase()} Parameter Profile`,
      language: "yaml",
      code: `uas_${vehicle}:
  ros__parameters:
    autopilot_backend: "${vehicle === "fixed_wing" ? "ardupilot_mavros" : "px4_xrce_dds"}"
    use_sim_time: true
    frame_id_map: "map"       # ROS 2 REP-103 ENU
    frame_id_base: "base_link" # ROS 2 REP-103 FLU
    uas_flight_bridge:
      isolate_ned_frd: true
      offboard_heartbeat_hz: 20.0
    safety:
      max_altitude_m: ${vehicle === "vtol" ? "150.0" : "120.0"}
      geofence_radius_m: 500.0
      battery_rtl_pct: 25.0
      battery_land_pct: 15.0`,
      notes: "Isolates NED/FRD transforms inside uas_flight_bridge and enforces SARISA geofence/battery gates.",
    };
  }

  if (params.target === "ardupilot-mavros") {
    return {
      title: "ArduPilot GUIDED Velocity & Precision Land Node (ROS 2)",
      language: "python",
      code: `import rclpy
from rclpy.node import Node
from geometry_msgs.msg import TwistStamped

class PrecisionApproachNode(Node):
    def __init__(self):
        super().__init__('sarisa_ardupilot_approach')
        self.pub = self.create_publisher(TwistStamped, '/mavros/setpoint_velocity/cmd_vel', 10)
        self.timer = self.create_timer(0.05, self.publish_cmd)  # 20 Hz

    def publish_cmd(self):
        msg = TwistStamped()
        msg.header.stamp = self.get_clock().now().to_msg()
        msg.header.frame_id = 'base_link'  # ENU/FLU via MAVROS bridge
        msg.twist.linear.z = -0.35         # damped descent rate (m/s)
        self.pub.publish(msg)

def main():
    rclpy.init()
    rclpy.spin(PrecisionApproachNode())`,
      notes: "Ensure ArduPilot is in GUIDED mode with rangefinder + optical/AprilTag wave-off gate active.",
    };
  }

  return {
    title: "PX4 uXRCE-DDS Offboard Heartbeat + NED Trajectory Node (ROS 2)",
    language: "python",
    code: `import rclpy
from rclpy.node import Node
from rclpy.qos import QoSProfile, ReliabilityPolicy, HistoryPolicy
from px4_msgs.msg import OffboardControlMode, TrajectorySetpoint

class SarisaPx4Offboard(Node):
    def __init__(self):
        super().__init__('sarisa_px4_offboard')
        qos = QoSProfile(reliability=ReliabilityPolicy.BEST_EFFORT, history=HistoryPolicy.KEEP_LAST, depth=1)
        self.mode_pub = self.create_publisher(OffboardControlMode, '/fmu/in/offboard_control_mode', qos)
        self.sp_pub = self.create_publisher(TrajectorySetpoint, '/fmu/in/trajectory_setpoint', qos)
        self.timer = self.create_timer(0.05, self.tick)  # 20 Hz (>= 5 Hz required)

    def tick(self):
        now_us = int(self.get_clock().now().nanoseconds / 1000)
        mode = OffboardControlMode(timestamp=now_us, position=True)
        # PX4 NED frame: z = -5.0 means 5.0m UP! Converted strictly via uas_flight_bridge.
        sp = TrajectorySetpoint(timestamp=now_us, position=[0.0, 0.0, -5.0], yaw=0.0)
        self.mode_pub.publish(mode)
        self.sp_pub.publish(sp)`,
    notes: "Stream >= 5 Hz OffboardControlMode setpoints before engaging PX4 OFFBOARD mode; remember NED Z is negative upward.",
  };
}
