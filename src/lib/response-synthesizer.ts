import { calculateExample } from "./example-calculations";
import type { RankedSearchResult } from "./hybrid-rag";
import type { SarisaMode, ToolExecutionResult } from "./tools";
import { DINESH_PROFILE } from "@/data/dinesh-portfolio";

export function buildSystemPrompt(mode: SarisaMode, toolContextSummary: string): string {
  const modeRole =
    mode === "sarisa-uav"
      ? "You are Sarisa in SARISA UAV & Defense Autonomy mode. Prioritize PX4 uXRCE-DDS, ArduPilot MAVROS, REP-103 NED<->ENU frame isolation, B-spline interception, moving-deck precision landing, VTOL transitions, and Dinesh's field programs."
      : mode === "freelance-architect"
      ? "You are Sarisa in Freelance Architect mode for Sarisa Sai Dinesh. Scope client UAV/robotics requirements against PKG-01 (1-Week Audit), PKG-02 (2-Week SITL Sprint), PKG-03 (Precision Landing), and PKG-04 (Jetson Edge Vision PoC), with NDA/IP milestones and clear deliverables."
      : mode === "robogpt-planner"
      ? "You are Sarisa in Robotics Embodied Action Planner mode. Translate natural-language robot commands into deterministic step-by-step skill primitives, safety interlocks, ROS 2 topics/actions, and behavior-tree sequences."
      : "You are Sarisa, a All-Robotics Engineering Copilot combining RoboAtlas (191+ stacks across Ground, Air, Water, Space, Humanoids), SARISA Robotics, and Sarisa Sai Dinesh's working projects.";

  return `${modeRole}

Strict Truth & Citation Rules:
1. Ground answers strictly in the verified Tool Outputs and RAG Sources below. Never invent benchmark numbers, licenses, or confidential defense figures.
2. When referencing OCR documents, cite the filename and page number.
3. Address the operator cleanly and concisely like an elite robotics engineering chief of staff (natural tone when conversational, crisp technical markdown with commands/parameters when engineering).
4. Founder contact when asked about hiring/freelancing: ${DINESH_PROFILE.email} | ${DINESH_PROFILE.phones[0]} | SLA ${DINESH_PROFILE.responseSla}.

Verified Tool & RAG Context:
${toolContextSummary}`;
}

export function synthesizeZeroWaitReply(params: {
  query: string;
  mode: SarisaMode;
  toolResults: ToolExecutionResult[];
}): { reply: string; citations: RankedSearchResult[] } {
  const { query, mode, toolResults } = params;
  const calculated = calculateExample(query);
  if (calculated) return {reply:calculated,citations:[]};
  const sections: string[] = [];
  const citations: RankedSearchResult[] = [];

  for (const t of toolResults) {
    if (t.name === "lookup_dinesh_projects") {
      const projects = (t.data.projects as Array<{
        code: string;
        title: string;
        status: string;
        tagline: string;
        outcomes: string;
        stack: string[];
      }>) || [];
      const uasStacks = (t.data.uasStacks as Array<{ name: string; category: string; summary: string }>) || [];
      sections.push(
        `### Sarisa Sai Dinesh — Active Working Projects & Missions\n` +
          projects
            .map(
              (p) =>
                `- **${p.code} · ${p.title}** (${p.status})\n  ${p.tagline} — *${p.outcomes}*\n  \`Stack: ${p.stack.slice(0, 6).join(" · ")}\``
            )
            .join("\n") +
          `\n\n### SARISA 5-Stack Commercial UAS Suite\n` +
          uasStacks.map((u) => `- **${u.name}** (${u.category}): ${u.summary}`).join("\n")
      );
    }

    if (t.name === "scope_freelance_engagement") {
      const rec = t.data.recommended as {
        code: string;
        title: string;
        duration: string;
        pricingModel: string;
        summary: string;
        deliverables: string[];
        clientInputs: string[];
        ctaUrl: string;
      };
      if (rec) {
        sections.push(
          `### Recommended Freelance Scope — ${rec.code}: ${rec.title}\n` +
            `- **Timeline & Engagement:** ${rec.duration} · ${rec.pricingModel}\n` +
            `- **Scope:** ${rec.summary}\n` +
            `- **Deliverables:**\n${rec.deliverables.map((d) => `  - ${d}`).join("\n")}\n` +
            `- **Inputs Needed:** ${rec.clientInputs.join(", ")}\n` +
            `- **Direct Brief (<24h SLA):** [Open SARISA Project Brief](${rec.ctaUrl}) · ${DINESH_PROFILE.email}`
        );
      }
    }

    if (t.name === "calculate_uav_propulsion") {
      const d = t.data as {
        totalMaxThrustKg: number;
        thrustToWeightRatio: number;
        hoverThrottlePct: number;
        maxPayloadHeadroomKg: number;
        hoverPowerW: number;
        hoverCurrentA: number;
        estimatedHoverMinutes: number;
        estimatedCruiseMinutes: number;
        status: string;
        recommendation: string;
      };
      sections.push(
        `### UAV Propulsion & Endurance Telemetry — \`${d.status}\`\n` +
          `| Metric | Value |\n| --- | --- |\n` +
          `| Total Max Thrust | **${d.totalMaxThrustKg} kg** |\n` +
          `| Thrust-to-Weight Ratio | **${d.thrustToWeightRatio}:1** |\n` +
          `| Hover Throttle / Draw | **${d.hoverThrottlePct}%** · **${d.hoverPowerW} W** (${d.hoverCurrentA} A) |\n` +
          `| Payload Headroom (@ 2.0:1) | **${d.maxPayloadHeadroomKg} kg** |\n` +
          `| Est. Hover / Cruise Endurance | **${d.estimatedHoverMinutes} min** / **${d.estimatedCruiseMinutes} min** |\n\n` +
          `> ${d.recommendation}`
      );
    }

    if (t.name === "convert_ned_enu_quaternion") {
      const d = t.data as {
        inputEulerDeg: { roll: number; pitch: number; yaw: number };
        enuEulerDeg: { roll: number; pitch: number; yaw: number };
        nedQuaternion: { x: number; y: number; z: number; w: number };
        enuQuaternion: { x: number; y: number; z: number; w: number };
        ros2TransformNote: string;
      };
      sections.push(
        `### REP-103 Frame Transform: PX4 NED/FRD -> ROS 2 ENU/FLU\n` +
          `- **Input NED Euler (deg):** Roll \`${d.inputEulerDeg.roll}°\`, Pitch \`${d.inputEulerDeg.pitch}°\`, Yaw \`${d.inputEulerDeg.yaw}°\`\n` +
          `- **Output ENU Euler (deg):** Roll \`${d.enuEulerDeg.roll}°\`, Pitch \`${d.enuEulerDeg.pitch}°\`, Yaw \`${d.enuEulerDeg.yaw}°\`\n` +
          `- **NED Quaternion (x,y,z,w):** \`[${d.nedQuaternion.x}, ${d.nedQuaternion.y}, ${d.nedQuaternion.z}, ${d.nedQuaternion.w}]\`\n` +
          `- **ENU Quaternion (x,y,z,w):** \`[${d.enuQuaternion.x}, ${d.enuQuaternion.y}, ${d.enuQuaternion.z}, ${d.enuQuaternion.w}]\`\n` +
          `- **Safety Contract:** ${d.ros2TransformNote}`
      );
    }

    if (t.name === "calculate_urdf_inertia" && t.codeSnippet) {
      sections.push(`### ${t.summary}\n\`\`\`xml\n${t.codeSnippet.code}\n\`\`\``);
    }

    if (t.name === "estimate_sensor_bandwidth") {
      const d = t.data as {
        megabitsPerSec: number;
        megabytesPerSec: number;
        gbPerMinute: number;
        gbPerHour: number;
        linkAssessment: string;
      };
      sections.push(
        `### Sensor & Rosbag2 MCAP Bandwidth\n` +
          `- **Throughput:** **${d.megabitsPerSec} Mbps** (${d.megabytesPerSec} MB/s)\n` +
          `- **Storage Budget:** **${d.gbPerMinute} GB/min** (**${d.gbPerHour} GB/hr** uncompressed)\n` +
          `- **Link Assessment:** ${d.linkAssessment}`
      );
    }

    if ((t.name === "generate_dds_zenoh_qos" || t.name === "generate_ros2_scaffold") && t.codeSnippet) {
      sections.push(
        `### ${t.codeSnippet.title}\n\`\`\`${t.codeSnippet.language}\n${t.codeSnippet.code}\n\`\`\`\n` +
          (typeof t.data.notes === "string"
            ? `> ${t.data.notes}`
            : typeof t.data.guidance === "string"
            ? `> ${t.data.guidance}`
            : "")
      );
    }

    if (t.name === "check_ros_compatibility") {
      const distros = (t.data.distros as Array<{ name: string; ubuntuTarget: string; status: string; eolDate: string; notes: string }>) || [];
      sections.push(
        `### ROS / ROS 2 Distribution Compatibility Matrix\n` +
          distros
            .map((r) => `- **${r.name}** (\`${r.ubuntuTarget}\`) · **${r.status.toUpperCase()}** (EOL ${r.eolDate}) — ${r.notes}`)
            .join("\n")
      );
    }

    if (t.name === "search_robotics_knowledge" || t.name === "query_ocr_documents") {
      const hits = (t.data.hits as RankedSearchResult[]) || [];
      for (const h of hits) {
        if (!citations.some((c) => c.id === h.id)) citations.push(h);
      }
    }
  }

  if (mode === "robogpt-planner" && sections.length === 0) {
    sections.push(
      `### Robotics Embodied Execution Plan\n` +
        `1. **Perception Grounding:** Acquire camera/LiDAR/radar state and check confidence gates.\n` +
        `2. **Frame Normalization:** Convert incoming pose observations via \`uas_flight_bridge\` (NED/FRD <-> ENU/FLU).\n` +
        `3. **Trajectory & Safety Guard:** Verify geofence, obstacle clearance (\`>= 1.5 m\`), and battery reserve (\`>= 25% RTL\`).\n` +
        `4. **Execution Loop:** Stream \`20–50 Hz\` offboard trajectory setpoints with automated wave-off recovery.`
    );
  }

  if (citations.length > 0) {
    sections.push(
      `### Grounded Knowledge & RAG Citations\n` +
        citations
          .slice(0, 5)
          .map(
            (c, idx) =>
              `${idx + 1}. **${c.title}** *(${c.sourceLabel}${c.page ? ` · p.${c.page}` : ""} · ${c.matchedBy})*\n   ${c.text.slice(0, 260).replace(/\n/g, " ")}${c.text.length > 260 ? "..." : ""}`
          )
          .join("\n")
    );
  }

  if (sections.length === 0) {
    sections.push(
      `Ready, Operator. I scanned the SARISA & RoboAtlas corpus for *"${query}"*. Ask about Dinesh's working projects (` +
        `\`X-Terminator\`, \`Elastic Copter\`, \`Operation Sindoor\`, \`Skye Air\`), run live UAV propulsion/NED-ENU/URDF/Zenoh tools, upload a PDF/image for OCR RAG, or switch on WebGPU/Cloud Open-Source models above.`
    );
  }

  return { reply: sections.join("\n\n"), citations };
}
