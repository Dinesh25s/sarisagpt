import { describe, expect, it } from "vitest";
import { getStaticKnowledgeCorpus } from "@/lib/knowledge-base";
import { chunkDocumentText, hybridSearchCorpus } from "@/lib/hybrid-rag";
import {
  calculateUavPropulsion,
  calculateUrdfInertia,
  convertNedToEnu,
  enuPositionToNed,
  nedPositionToEnu,
  validateInertiaTensor,
  validateRotationMatrixSO3,
} from "@/lib/robotics-math";
import { executeRoboticsTool, selectToolsForPrompt } from "@/lib/tools";

describe("SARISAGPT Knowledge Corpus & Hybrid RAG", () => {
  it("loads Dinesh projects, freelance packages, SARISA UAS stacks, and 191+ RoboAtlas stacks", () => {
    const corpus = getStaticKnowledgeCorpus();
    expect(corpus.length).toBeGreaterThan(220);
    expect(corpus.some((c) => c.id === "proj-x-terminator")).toBe(true);
    expect(corpus.some((c) => c.id === "proj-elastic-copter")).toBe(true);
    expect(corpus.some((c) => c.id === "proj-skye-air-bvlos")).toBe(true);
    expect(corpus.some((c) => c.id === "freelance-precision-landing")).toBe(true);
    expect(corpus.some((c) => c.id === "uas-uas-common-core")).toBe(true);
    expect(corpus.some((c) => c.id === "stack-nav2")).toBe(true);
    const labChunks = corpus.filter((c) => c.category === "lab_recipe");
    expect(labChunks.length).toBeGreaterThan(0);
    expect(labChunks.every((c) => !c.text.includes("[object Object]"))).toBe(true);
  });

  it("chunks OCR documents and retrieves page-cited chunks via Hybrid RAG", () => {
    const ocrChunks = chunkDocumentText({
      docId: "doc-pixhawk",
      filename: "pixhawk6x-wiring.pdf",
      pages: [
        { page: 1, text: "TELEM1 UART baudrate 921600 connects to Jetson Orin NX uXRCE-DDS client.", confidence: 97 },
        { page: 2, text: "Safety switch and CAN1 GPS port power budget is 1.5A max.", confidence: 95 },
      ],
    });
    expect(ocrChunks.length).toBe(2);

    const hits = hybridSearchCorpus({
      query: "Jetson Orin TELEM1 baudrate",
      chunks: getStaticKnowledgeCorpus(),
      ocrChunks,
      topK: 5,
    });
    expect(hits[0].category).toBe("ocr_document");
    expect(hits[0].page).toBe(1);
    expect(hits[0].text).toContain("921600");
  });
});

describe("SARISAGPT Real-Time Tools & Robotics Physics", () => {
  it("computes UAV propulsion TWR >= 2.0 safety gate and LiPo endurance", () => {
    const res = calculateUavPropulsion({
      auwKg: 3.6,
      rotorCount: 4,
      maxThrustPerRotorKg: 2.1,
      batteryCellsS: 6,
      batteryCapacityMah: 10000,
    });
    expect(res.totalMaxThrustKg).toBe(8.4);
    expect(res.thrustToWeightRatio).toBeCloseTo(2.33, 2);
    expect(res.status).toBe("OPTIMAL (>= 2.0 TWR)");
    expect(res.estimatedHoverMinutes).toBeGreaterThan(10);
  });

  it("converts PX4 NED Euler 0,5,90 deg to ROS 2 ENU attitude cleanly", () => {
    const conv = convertNedToEnu(0, 5, 90);
    expect(conv.enuEulerDeg.pitch).toBe(-5);
    expect(conv.enuEulerDeg.yaw).toBe(0);
    expect(Math.hypot(conv.enuQuaternion.x, conv.enuQuaternion.y, conv.enuQuaternion.z, conv.enuQuaternion.w)).toBeCloseTo(1, 3);
  });

  it("computes URDF inertia XML and routes intents to live tools", () => {
    const inertia = calculateUrdfInertia({ shape: "box", massKg: 2.5, xM: 0.4, yM: 0.3, zM: 0.12 });
    expect(inertia.urdfXml).toContain('<mass value="2.5000" />');

    const selected = selectToolsForPrompt(
      "Scope a freelance sprint for AprilTag precision landing and tell me Dinesh's Arka projects",
      "freelance-architect",
      []
    );
    const names = selected.map((s) => s.name);
    expect(names).toContain("lookup_dinesh_projects");
    expect(names).toContain("scope_freelance_engagement");

    const projTool = executeRoboticsTool("lookup_dinesh_projects", { filter: "arka" });
    expect(projTool.status).toBe("success");
    expect(projTool.summary).toContain("SARISA UAS");
  });

  it("validates cylinder inertia axes, Steiner shift, triangle inequality, and SO(3) NED/ENU transforms", () => {
    const cylZ = calculateUrdfInertia({ shape: "cylinder", massKg: 2.0, radiusM: 0.05, lengthM: 0.6, axis: "z" });
    const cylX = calculateUrdfInertia({ shape: "cylinder", massKg: 2.0, radiusM: 0.05, lengthM: 0.6, axis: "x" });
    expect(cylZ.validation.valid).toBe(true);
    expect(cylX.validation.valid).toBe(true);
    expect(cylX.ixx).toBeLessThan(cylX.izz);
    expect(cylX.ixx).toBeCloseTo(cylZ.izz, 5);

    const shifted = calculateUrdfInertia({
      shape: "box",
      massKg: 3.0,
      xM: 0.2,
      yM: 0.2,
      zM: 0.2,
      originXyzM: [0.1, 0.2, 0],
    });
    expect(shifted.ixy).toBeCloseTo(-0.06, 5);
    expect(shifted.validation.valid).toBe(true);

    const badTri = validateInertiaTensor({ ixx: 0.02, iyy: 0.02, izz: 0.5 });
    expect(badTri.valid).toBe(false);
    expect(badTri.triangleInequalityOk).toBe(false);

    const ned = convertNedToEnu(0, 5, 90);
    expect(ned.rotationMatrixValidSo3).toBe(true);
    expect(validateRotationMatrixSO3([[0, 1, 0], [1, 0, 0], [0, 0, -1]]).valid).toBe(true);
    const enuPos = nedPositionToEnu(12.5, -3.2, -5.0);
    expect(enuPos).toEqual({ xEastM: -3.2, yNorthM: 12.5, zUpM: 5.0 });
    expect(enuPositionToNed(enuPos.xEastM, enuPos.yNorthM, enuPos.zUpM)).toEqual({ northM: 12.5, eastM: -3.2, downM: -5.0 });
  });
});
