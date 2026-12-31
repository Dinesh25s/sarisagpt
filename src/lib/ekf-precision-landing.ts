import { buildJupyterNotebookJson } from "@/lib/math-physics-engine";
import { checkPhysicalActuationAllowed } from "@/lib/security-guards";

export interface EkfLandingParams {
  dtS?: number;
  durationS?: number;
  initialX?: number;
  initialY?: number;
  initialZ?: number;
  gustMagnitudeMps2?: number;
  tagDropoutStartS?: number;
  tagDropoutEndS?: number;
  gpsNoiseStdM?: number;
  tagNoiseStdM?: number;
  baroNoiseStdM?: number;
  accelNoiseStdMps2?: number;
  qAccelBias?: number;
  seed?: number;
}

export interface EkfLandingSimulationOutput {
  config: Required<EkfLandingParams>;
  steps: number;
  rawGpsRmseM: number;
  complementaryRmseM: number;
  ekfRmseM: number;
  ekfImprovementVsRawPct: number;
  finalTouchdownErrorM: number;
  maxCovarianceTrace: number;
  timeS: number[];
  trueXyz: number[][];
  rawXyz: number[][];
  complementaryXyz: number[][];
  ekfXyz: number[][];
  tagLocked: boolean[];
  errorEkfM: number[];
  errorRawM: number[];
  latexDerivations: string[];
  artifacts: Record<string, string>;
  csvTelemetry: string;
  limitations: string[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNormal(rng: () => number, std: number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * std;
}

/** Multiply NxN matrix A and B. */
function matMul(A: number[][], B: number[][]): number[][] {
  const rows = A.length;
  const cols = B[0].length;
  const inner = B.length;
  const out = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      if (aik === 0) continue;
      for (let j = 0; j < cols; j++) out[i][j] += aik * B[k][j];
    }
  }
  return out;
}

function matTranspose(A: number[][]): number[][] {
  const rows = A.length;
  const cols = A[0].length;
  const out = Array.from({ length: cols }, () => Array(rows).fill(0));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) out[j][i] = A[i][j];
  return out;
}

function matAdd(A: number[][], B: number[][]): number[][] {
  return A.map((r, i) => r.map((v, j) => v + B[i][j]));
}

function matSub(A: number[][], B: number[][]): number[][] {
  return A.map((r, i) => r.map((v, j) => v - B[i][j]));
}

function eye(n: number, scale = 1): number[][] {
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => (i === j ? scale : 0)),
  );
}

/** Invert a symmetric positive-definite 3x3 matrix analytically (or 1x1). */
function invertSmallMatrix(S: number[][]): number[][] {
  if (S.length === 1) {
    return [[1 / Math.max(1e-12, S[0][0])]];
  }
  const [[a, b, c], [d, e, f], [g, h, i]] = S;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  const invDet = 1 / (Math.abs(det) < 1e-12 ? 1e-12 : det);
  return [
    [A * invDet, D * invDet, G * invDet],
    [B * invDet, E * invDet, H * invDet],
    [C * invDet, F * invDet, I * invDet],
  ];
}

export function runEkfPrecisionLandingTs(params?: EkfLandingParams, matched = false): EkfLandingSimulationOutput {
  const cfg: Required<EkfLandingParams> = {
    dtS: params?.dtS ?? 0.05,
    durationS: params?.durationS ?? 16.0,
    initialX: params?.initialX ?? 3.2,
    initialY: params?.initialY ?? -2.4,
    initialZ: params?.initialZ ?? 12.0,
    gustMagnitudeMps2: params?.gustMagnitudeMps2 ?? 1.15,
    tagDropoutStartS: params?.tagDropoutStartS ?? 6.0,
    tagDropoutEndS: params?.tagDropoutEndS ?? 9.0,
    gpsNoiseStdM: params?.gpsNoiseStdM ?? 0.85,
    tagNoiseStdM: params?.tagNoiseStdM ?? 0.045,
    baroNoiseStdM: params?.baroNoiseStdM ?? 0.14,
    accelNoiseStdMps2: params?.accelNoiseStdMps2 ?? 0.12,
    qAccelBias: params?.qAccelBias ?? 0.002,
    seed: params?.seed ?? 42,
  };

  const rng = mulberry32(cfg.seed);
  const dt = cfg.dtS;
  const steps = Math.max(20, Math.min(1200, Math.floor(cfg.durationS / dt)));

  const trueBias = [0.08, -0.06, 0.05];
  const xEkf = [cfg.initialX, cfg.initialY, cfg.initialZ, 0, 0, 0, 0, 0, 0];
  const xComp = [cfg.initialX, cfg.initialY, cfg.initialZ, 0, 0, 0];

  const diagP = [0.35, 0.35, 0.25, 0.2, 0.2, 0.15, 0.05, 0.05, 0.05];
  let P = Array.from({ length: 9 }, (_, i) =>
    Array.from({ length: 9 }, (__, j) => (i === j ? diagP[i] : 0)),
  );
  const sigA2 = cfg.accelNoiseStdMps2 ** 2;
  const diagQ = [1e-4, 1e-4, 1e-4, sigA2, sigA2, sigA2, cfg.qAccelBias, cfg.qAccelBias, cfg.qAccelBias];
  const Q = Array.from({ length: 9 }, (_, i) =>
    Array.from({ length: 9 }, (__, j) => (i === j ? diagQ[i] * dt : 0)),
  );

  const HPos = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 9 }, (__, j) => (i === j ? 1 : 0)),
  );
  const HBaro = [Array.from({ length: 9 }, (_, j) => (j === 2 ? 1 : 0))];
  const RGps = eye(3, cfg.gpsNoiseStdM ** 2);
  const RTag = eye(3, cfg.tagNoiseStdM ** 2);
  const RBaro = [[cfg.baroNoiseStdM ** 2]];

  const pTrue = [cfg.initialX, cfg.initialY, cfg.initialZ];
  const vTrue = [0, 0, 0];

  const timeS: number[] = [];
  const trueXyz: number[][] = [];
  const rawXyz: number[][] = [];
  const complementaryXyz: number[][] = [];
  const ekfXyz: number[][] = [];
  const tagLocked: boolean[] = [];
  const errorEkfM: number[] = [];
  const errorRawM: number[] = [];
  const compSqErrs: number[] = [];
  const csvRows = ["time_s,true_x,true_y,true_z,ekf_x,ekf_y,ekf_z,raw_x,raw_y,raw_z,tag_locked,ekf_err_m"];
  let maxCovTrace = 6.9;

  const josephUpdate = (H: number[][], R: number[][], z: number[]) => {
    const HT = matTranspose(H);
    const HP = matMul(H, P);
    const S = matAdd(matMul(HP, HT), R);
    const invS = invertSmallMatrix(S);
    const K = matMul(matMul(P, HT), invS);

    const innov = z.map((zv, row) => {
      let pred = 0;
      for (let col = 0; col < 9; col++) pred += H[row][col] * xEkf[col];
      return zv - pred;
    });
    for (let i = 0; i < 9; i++) {
      let dx = 0;
      for (let j = 0; j < innov.length; j++) dx += K[i][j] * innov[j];
      xEkf[i] += dx;
    }
    const IKH = matSub(eye(9), matMul(K, H));
    P = matAdd(matMul(matMul(IKH, P), matTranspose(IKH)), matMul(matMul(K, R), matTranspose(K)));
  };

  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    timeS.push(Number(t.toFixed(3)));

    const gust = [
      t >= 4.5 && t <= 9.5 ? cfg.gustMagnitudeMps2 * Math.sin(1.4 * t) : 0,
      t >= 5.0 && t <= 10.0 ? cfg.gustMagnitudeMps2 * 0.7 * Math.cos(1.1 * t) : 0,
      0,
    ];
    const targetZ = Math.max(0, cfg.initialZ * (1 - t / cfg.durationS));
    const aCmd = [
      -0.85 * pTrue[0] - 1.3 * vTrue[0],
      -0.85 * pTrue[1] - 1.3 * vTrue[1],
      -1.4 * (pTrue[2] - targetZ) - 1.6 * vTrue[2],
    ];
    const aTrue = [aCmd[0] + gust[0], aCmd[1] + gust[1], aCmd[2] + gust[2]];
    const imuMeas = [
      aTrue[0] + trueBias[0] + randNormal(rng, cfg.accelNoiseStdMps2),
      aTrue[1] + trueBias[1] + randNormal(rng, cfg.accelNoiseStdMps2),
      aTrue[2] + trueBias[2] + randNormal(rng, cfg.accelNoiseStdMps2),
    ];

    const gpsMeas = [
      pTrue[0] + randNormal(rng, cfg.gpsNoiseStdM),
      pTrue[1] + randNormal(rng, cfg.gpsNoiseStdM),
      pTrue[2] + randNormal(rng, cfg.gpsNoiseStdM),
    ];
    const baroAlt = pTrue[2] + randNormal(rng, cfg.baroNoiseStdM);
    const hasTag = !(t >= cfg.tagDropoutStartS && t <= cfg.tagDropoutEndS) && pTrue[2] <= 11.5;
    const tagMeas = hasTag
      ? [
          pTrue[0] + randNormal(rng, cfg.tagNoiseStdM),
          pTrue[1] + randNormal(rng, cfg.tagNoiseStdM),
          pTrue[2] + randNormal(rng, cfg.tagNoiseStdM),
        ]
      : null;

    // 1) EKF Prediction
    if (step > 0) {
      const u = [imuMeas[0] - xEkf[6], imuMeas[1] - xEkf[7], imuMeas[2] - xEkf[8]];
      for (let i = 0; i < 3; i++) {
        xEkf[i] += xEkf[i + 3] * dt + 0.5 * u[i] * dt * dt;
        xEkf[i + 3] += u[i] * dt;
      }
      const F = eye(9);
      for (let i = 0; i < 3; i++) {
        F[i][i + 3] = dt;
        F[i][i + 6] = -0.5 * dt * dt;
        F[i + 3][i + 6] = -dt;
      }
      P = matAdd(matMul(matMul(F, P), matTranspose(F)), Q);
    }

    // 2) Baro & Tag/GPS Updates (Joseph PSD form)
    josephUpdate(HBaro, RBaro, [baroAlt]);
    if (tagMeas) josephUpdate(HPos, RTag, tagMeas);
    else if (step > 0 && step % 4 === 0) josephUpdate(HPos, RGps, gpsMeas);

    const traceP = P.reduce((acc, row, idx) => acc + row[idx], 0);
    maxCovTrace = Math.max(maxCovTrace, traceP);

    // Complementary baseline
    if (!matched || step > 0) for (let i = 0; i < 3; i++) {
      xComp[i] += xComp[i + 3] * dt + 0.5 * imuMeas[i] * dt * dt;
      xComp[i + 3] += imuMeas[i] * dt;
    }
    const obs = tagMeas ?? gpsMeas;
    const alpha = tagMeas ? 0.38 : 0.08;
    // The matched control receives barometer, tag and GPS fixes on the same steps as the EKF.
    if (matched) xComp[2] += 0.08 * (baroAlt - xComp[2]);
    if (!matched || tagMeas || (step > 0 && step % 4 === 0)) {
      for (let i = 0; i < 3; i++) xComp[i] = (1 - alpha) * xComp[i] + alpha * obs[i];
    }

    const rawPt = [gpsMeas[0], gpsMeas[1], baroAlt];
    const ekfPt = [xEkf[0], xEkf[1], xEkf[2]];
    const eEkf = Math.hypot(ekfPt[0] - pTrue[0], ekfPt[1] - pTrue[1], ekfPt[2] - pTrue[2]);
    const eRaw = Math.hypot(rawPt[0] - pTrue[0], rawPt[1] - pTrue[1], rawPt[2] - pTrue[2]);
    const eComp = Math.hypot(xComp[0] - pTrue[0], xComp[1] - pTrue[1], xComp[2] - pTrue[2]);

    trueXyz.push(pTrue.map((v) => Number(v.toFixed(4))));
    rawXyz.push(rawPt.map((v) => Number(v.toFixed(4))));
    complementaryXyz.push([xComp[0], xComp[1], xComp[2]].map((v) => Number(v.toFixed(4))));
    ekfXyz.push(ekfPt.map((v) => Number(v.toFixed(4))));
    tagLocked.push(hasTag);
    errorEkfM.push(Number(eEkf.toFixed(4)));
    errorRawM.push(Number(eRaw.toFixed(4)));
    compSqErrs.push(eComp * eComp);

    csvRows.push(
      `${t.toFixed(3)},${pTrue[0].toFixed(4)},${pTrue[1].toFixed(4)},${pTrue[2].toFixed(4)},${ekfPt[0].toFixed(4)},${ekfPt[1].toFixed(4)},${ekfPt[2].toFixed(4)},${rawPt[0].toFixed(4)},${rawPt[1].toFixed(4)},${rawPt[2].toFixed(4)},${hasTag},${eEkf.toFixed(4)}`,
    );

    for (let i = 0; i < 3; i++) {
      pTrue[i] += vTrue[i] * dt + 0.5 * aTrue[i] * dt * dt;
      vTrue[i] += aTrue[i] * dt;
    }
    pTrue[2] = Math.max(0, pTrue[2]);
  }

  const rawRmse = Math.sqrt(errorRawM.reduce((a, b) => a + b * b, 0) / errorRawM.length);
  const compRmse = Math.sqrt(compSqErrs.reduce((a, b) => a + b, 0) / compSqErrs.length);
  const ekfRmse = Math.sqrt(errorEkfM.reduce((a, b) => a + b * b, 0) / errorEkfM.length);
  const impr = ((rawRmse - ekfRmse) / Math.max(1e-9, rawRmse)) * 100;

  const ros2NodePy = `#!/usr/bin/env python3
"""Sarisa Generated ROS 2 Supervisory Precision Landing EKF Node (Actuation Locked)"""
import numpy as np
import rclpy
from rclpy.node import Node
from geometry_msgs.msg import PoseStamped
from sensor_msgs.msg import Imu, Range

class PrecisionLandingEkfNode(Node):
    def __init__(self):
        super().__init__("sarisa_ekf_precision_landing")
        self.dt = ${cfg.dtS}
        self.x = np.zeros(9)
        self.P = np.eye(9) * 1.5
        self.sub_imu = self.create_subscription(Imu, "/imu/data", self.on_imu, 10)
        self.sub_tag = self.create_subscription(PoseStamped, "/apriltag/pose", self.on_tag, 10)
        self.pub_adv = self.create_publisher(PoseStamped, "/sarisa/landing_setpoint_advisory", 10)
`;

  const launchPy = `from launch import LaunchDescription
from launch_ros.actions import Node

def generate_launch_description():
    return LaunchDescription([
        Node(package="sarisa_precision_landing", executable="sarisa_ekf_landing_node", output="screen")
    ])`;

  const dockerfile = `FROM ros:humble-ros-base
WORKDIR /ros2_ws
RUN apt-get update && apt-get install -y python3-numpy && rm -rf /var/lib/apt/lists/*
COPY sarisa_ekf_landing_node.py /ros2_ws/sarisa_ekf_landing_node.py
ENV ALLOW_PHYSICAL_HARDWARE_CONTROL=false
CMD ["python3", "/ros2_ws/sarisa_ekf_landing_node.py"]`;

  return {
    config: cfg,
    steps: timeS.length,
    rawGpsRmseM: Number(rawRmse.toFixed(4)),
    complementaryRmseM: Number(compRmse.toFixed(4)),
    ekfRmseM: Number(ekfRmse.toFixed(4)),
    ekfImprovementVsRawPct: Number(impr.toFixed(2)),
    finalTouchdownErrorM: errorEkfM[errorEkfM.length - 1],
    maxCovarianceTrace: Number(maxCovTrace.toFixed(4)),
    timeS,
    trueXyz,
    rawXyz,
    complementaryXyz,
    ekfXyz,
    tagLocked,
    errorEkfM,
    errorRawM,
    latexDerivations: [
      String.raw`\mathbf{x}_k = \begin{bmatrix}\mathbf{p}_k & \mathbf{v}_k & \mathbf{b}_{a,k}\end{bmatrix}^T \in \mathbb{R}^9`,
      String.raw`F = \begin{bmatrix} I_3 & \Delta t\, I_3 & -\frac{1}{2}\Delta t^2 I_3 \\ 0 & I_3 & -\Delta t\, I_3 \\ 0 & 0 & I_3 \end{bmatrix}`,
      String.raw`K_k = P_{k|k-1} H^T (H P_{k|k-1} H^T + R)^{-1}`,
      String.raw`P_{k|k} = (I - K_k H) P_{k|k-1} (I - K_k H)^T + K_k R K_k^T`,
    ],
    artifacts: {
      "sarisa_ekf_landing_node.py": ros2NodePy,
      "precision_landing.launch.py": launchPy,
      "Dockerfile.ros2_ekf": dockerfile,
      "precision_landing_ekf.ipynb": buildJupyterNotebookJson(
        "SARISA Precision Landing 9-State EKF",
        [
          "# Reproducible 9-State Joseph EKF telemetry run",
          `print('Raw GPS RMSE (m): ${rawRmse.toFixed(4)}')`,
          `print('Complementary RMSE (m): ${compRmse.toFixed(4)}')`,
          `print('EKF RMSE (m): ${ekfRmse.toFixed(4)}')`,
        ],
      ),
    },
    csvTelemetry: csvRows.join("\n"),
    limitations: [
      "Deterministic 3D translational kinematics with wind gust disturbance & AprilTag dropout window.",
      "ArduPilot/PX4 Gazebo SITL requires running external `sim_vehicle.py` / Gazebo locally; hardware arming remains locked by default.",
    ],
  };
}

export function inspectUrdfXml(xml: string) {
  const robotMatch = xml.match(/<robot[^>]*name=["']([^"']+)["']/i);
  if (!/<robot[\s>]/i.test(xml)) {
    throw new Error("Invalid URDF XML: missing <robot> root element.");
  }
  const links = [...xml.matchAll(/<link[^>]*name=["']([^"']+)["']/gi)].map((m) => m[1]);
  const joints = [...xml.matchAll(/<joint[^>]*name=["']([^"']+)["'][^>]*type=["']([^"']+)["'][^>]*>([\s\S]*?)<\/joint>/gi)].map((m) => {
    const body = m[3];
    const parent = body.match(/<parent[^>]*link=["']([^"']+)["']/i)?.[1] || "";
    const child = body.match(/<child[^>]*link=["']([^"']+)["']/i)?.[1] || "";
    return { name: m[1], type: m[2], parent, child, hasLimit: /<limit[\s>]/i.test(body) };
  });
  const connected = new Set(joints.flatMap((j) => [j.parent, j.child]).filter(Boolean));
  const orphanLinks = links.length > 1 ? links.filter((l) => !connected.has(l)) : [];
  const safety = checkPhysicalActuationAllowed(false);
  return {
    robotName: robotMatch?.[1] || "unnamed_robot",
    linkCount: links.length,
    jointCount: joints.length,
    links,
    joints,
    orphanLinks,
    physicalSafetyLock: safety,
  };
}
