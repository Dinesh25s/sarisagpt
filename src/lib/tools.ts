import { getStaticKnowledgeCorpus } from "./knowledge-base";
import { hybridSearchCorpus, type OcrDocumentChunk } from "./hybrid-rag";
import {
  calculateUavPropulsion,
  calculateUrdfInertia,
  convertNedToEnu,
  estimateSensorBandwidth,
  generateDdsZenohConfig,
  generateRos2Scaffold,
} from "./robotics-math";
import {
  DINESH_PROFILE,
  DINESH_PROJECTS,
  FREELANCE_PACKAGES,
  SARISA_UAS_STACKS,
} from "@/data/dinesh-portfolio";
import roboticsCatalog from "@/data/robotics-catalog.json";

export type SarisaMode =
  | "all-robotics"
  | "sarisa-uav"
  | "freelance-architect"
  | "robogpt-planner";

export type BayVehicleMode = "multirotor" | "vtol" | "fixed_wing" | "interceptor" | "amr";

export interface ToolExecutionResult {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "success" | "warning";
  durationMs: number;
  summary: string;
  data: Record<string, unknown>;
  codeSnippet?: { title: string; language: string; code: string };
  bayVehicle?: BayVehicleMode;
}

export interface OpenAiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
}

export const SARISAGPT_TOOLS: OpenAiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "search_robotics_knowledge",
      description:
        "Hybrid RAG search over 191+ RoboAtlas robotics stacks (Ground, Air, Water, Space, Humanoids), SARISA UAS stacks, architectures, failure modes, and lab build recipes.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Technical query or stack name" },
          domain: {
            type: "string",
            enum: ["all", "air", "ground", "water", "space", "humanoids", "core-stack"],
          },
          topK: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lookup_dinesh_projects",
      description:
        "Look up Sarisa Sai Dinesh's working projects (Arka Aerospace X-Terminator, Elastic Copter, Operation Sindoor, Decentralized Fixed-Wing Swarm), past missions (Skye Air Mobility BVLOS, SAE AUTONOM 2021), SARISA UAS stacks, or open-source repos.",
      parameters: {
        type: "object",
        properties: {
          filter: {
            type: "string",
            description: "Optional keyword like 'working', 'arka', 'skye', 'swarm', 'uas', 'all'",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scope_freelance_engagement",
      description:
        "Scope and estimate Dinesh's fixed-scope UAV autonomy freelance packages (PKG-01 Audit, PKG-02 SITL Sprint, PKG-03 Precision Landing, PKG-04 Jetson Edge Vision PoC).",
      parameters: {
        type: "object",
        properties: {
          requirement: { type: "string", description: "Client project requirement or package ID" },
        },
        required: ["requirement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_uav_propulsion",
      description:
        "Compute UAV thrust-to-weight ratio (TWR >= 2.0:1 safety gate), hover throttle %, payload margin, power draw, and LiPo flight endurance.",
      parameters: {
        type: "object",
        properties: {
          auwKg: { type: "number" },
          rotorCount: { type: "number" },
          maxThrustPerRotorKg: { type: "number" },
          batteryCellsS: { type: "number" },
          batteryCapacityMah: { type: "number" },
          hoverEfficiencyGPerW: { type: "number" },
        },
        required: ["auwKg", "rotorCount", "maxThrustPerRotorKg", "batteryCellsS", "batteryCapacityMah"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "convert_ned_enu_quaternion",
      description:
        "Convert PX4/ArduPilot aerospace NED-FRD Euler attitude (deg) into ROS 2 REP-103 ENU-FLU quaternions and Euler angles.",
      parameters: {
        type: "object",
        properties: {
          rollDeg: { type: "number" },
          pitchDeg: { type: "number" },
          yawDeg: { type: "number" },
        },
        required: ["rollDeg", "pitchDeg", "yawDeg"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate_urdf_inertia",
      description: "Compute exact URDF inertial tensor matrix (ixx, iyy, izz) and XML snippet for box, cylinder, or sphere.",
      parameters: {
        type: "object",
        properties: {
          shape: { type: "string", enum: ["box", "cylinder", "sphere"] },
          massKg: { type: "number" },
          xM: { type: "number" },
          yM: { type: "number" },
          zM: { type: "number" },
          radiusM: { type: "number" },
          lengthM: { type: "number" },
        },
        required: ["shape", "massKg"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "estimate_sensor_bandwidth",
      description: "Calculate uncompressed Mbps, MB/s, and rosbag2 MCAP GB/hour storage for camera or 3D LiDAR streams.",
      parameters: {
        type: "object",
        properties: {
          mode: { type: "string", enum: ["camera", "lidar"] },
          width: { type: "number" },
          height: { type: "number" },
          fps: { type: "number" },
          pointsPerSec: { type: "number" },
        },
        required: ["mode"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_dds_zenoh_qos",
      description: "Generate rmw_zenoh_cpp, CycloneDDS, or FastDDS QoS profiles for Jetson/UAV/swarm links.",
      parameters: {
        type: "object",
        properties: {
          middleware: { type: "string", enum: ["zenoh", "cyclonedds", "fastdds"] },
          domainId: { type: "number" },
          interfaceName: { type: "string" },
          multicastDisabled: { type: "boolean" },
        },
        required: ["middleware"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_ros2_scaffold",
      description: "Generate production ROS 2 Humble/Jazzy code: px4-offboard node, ardupilot-mavros node, Dockerfile, or SARISA UAS YAML.",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string", enum: ["px4-offboard", "ardupilot-mavros", "dockerfile", "uas-yaml"] },
          rosDistro: { type: "string", enum: ["humble", "jazzy", "lyrical"] },
          vehicleType: { type: "string", enum: ["multirotor", "fixed_wing", "vtol"] },
        },
        required: ["target"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_ros_compatibility",
      description: "Check Ubuntu, Gazebo, and EOL status for ROS / ROS 2 distributions.",
      parameters: {
        type: "object",
        properties: {
          distro: { type: "string", description: "e.g., humble, jazzy, lyrical, rolling, noetic" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "query_ocr_documents",
      description: "Search user-uploaded PDFs, scanned schematics, wiring diagrams, or log files indexed in the browser OCR RAG store.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          topK: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "control_jarvis_telemetry",
      description: "Switch the 3D Robotics HUD Telemetry Bay vehicle twin and telemetry state.",
      parameters: {
        type: "object",
        properties: {
          vehicle: { type: "string", enum: ["multirotor", "vtol", "fixed_wing", "interceptor", "amr"] },
          reason: { type: "string" },
        },
        required: ["vehicle"],
      },
    },
  },
];

export function executeRoboticsTool(
  name: string,
  args: Record<string, unknown>,
  ctx?: { ocrChunks?: OcrDocumentChunk[]; queryEmbedding?: number[] }
): ToolExecutionResult {
  const started = performance.now();
  const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  switch (name) {
    case "search_robotics_knowledge": {
      const query = String(args.query || "");
      const domain = String(args.domain || "all");
      const topK = Number(args.topK || 6);
      const hits = hybridSearchCorpus({
        query,
        chunks: getStaticKnowledgeCorpus(),
        ocrChunks: ctx?.ocrChunks,
        queryEmbedding: ctx?.queryEmbedding,
        domainFilter: domain,
        topK,
      });
      return {
        id,
        name,
        args,
        status: hits.length ? "success" : "warning",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Retrieved ${hits.length} verified robotics matches across SARISA & RoboAtlas (${domain})`,
        data: { hits },
      };
    }

    case "lookup_dinesh_projects": {
      const filter = String(args.filter || "all").toLowerCase();
      const matchedProjects =
        filter === "all" || !filter
          ? DINESH_PROJECTS
          : DINESH_PROJECTS.filter(
              (p) =>
                p.title.toLowerCase().includes(filter) ||
                p.category.toLowerCase().includes(filter) ||
                p.organization.toLowerCase().includes(filter) ||
                p.summary.toLowerCase().includes(filter) ||
                p.stack.some((s) => s.toLowerCase().includes(filter))
            );
      const projects = matchedProjects.length ? matchedProjects : DINESH_PROJECTS;
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Loaded ${projects.length} projects & ${SARISA_UAS_STACKS.length} SARISA UAS stacks for ${DINESH_PROFILE.name}`,
        data: {
          profile: DINESH_PROFILE,
          projects,
          uasStacks: SARISA_UAS_STACKS,
        },
        bayVehicle: filter.includes("x-terminator") || filter.includes("intercept") ? "interceptor" : undefined,
      };
    }

    case "scope_freelance_engagement": {
      const req = String(args.requirement || "").toLowerCase();
      const scored = FREELANCE_PACKAGES.map((pkg) => {
        let score = 1;
        if (req.includes("audit") || req.includes("review") || req.includes("bug") || req.includes("pkg-01")) {
          if (pkg.id === "audit") score += 5;
        }
        if (req.includes("sitl") || req.includes("gazebo") || req.includes("vtol") || req.includes("swarm") || req.includes("pkg-02")) {
          if (pkg.id === "sitl-sprint") score += 5;
        }
        if (req.includes("land") || req.includes("apriltag") || req.includes("dock") || req.includes("bvlos") || req.includes("pkg-03")) {
          if (pkg.id === "precision-landing") score += 5;
        }
        if (req.includes("jetson") || req.includes("vision") || req.includes("yolo") || req.includes("gstreamer") || req.includes("tensorrt") || req.includes("pkg-04")) {
          if (pkg.id === "perception-poc") score += 5;
        }
        return { pkg, score };
      }).sort((a, b) => b.score - a.score);

      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Recommended ${scored[0].pkg.code} (${scored[0].pkg.title}) · ${scored[0].pkg.duration}`,
        data: {
          recommended: scored[0].pkg,
          allPackages: FREELANCE_PACKAGES,
          contactEmail: DINESH_PROFILE.email,
          responseSla: DINESH_PROFILE.responseSla,
        },
      };
    }

    case "calculate_uav_propulsion": {
      const res = calculateUavPropulsion({
        auwKg: Number(args.auwKg ?? 3.2),
        rotorCount: Number(args.rotorCount ?? 4),
        maxThrustPerRotorKg: Number(args.maxThrustPerRotorKg ?? 2.1),
        batteryCellsS: Number(args.batteryCellsS ?? 6),
        batteryCapacityMah: Number(args.batteryCapacityMah ?? 10000),
        hoverEfficiencyGPerW: args.hoverEfficiencyGPerW ? Number(args.hoverEfficiencyGPerW) : undefined,
      });
      return {
        id,
        name,
        args,
        status: res.thrustToWeightRatio >= 2.0 ? "success" : "warning",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `TWR ${res.thrustToWeightRatio}:1 · Hover ${res.hoverThrottlePct}% · Endurance ~${res.estimatedHoverMinutes} min`,
        data: { ...res },
        bayVehicle: "multirotor",
      };
    }

    case "convert_ned_enu_quaternion": {
      const res = convertNedToEnu(
        Number(args.rollDeg ?? 0),
        Number(args.pitchDeg ?? 0),
        Number(args.yawDeg ?? 90)
      );
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `NED(${res.inputEulerDeg.roll}, ${res.inputEulerDeg.pitch}, ${res.inputEulerDeg.yaw})° -> ENU(${res.enuEulerDeg.roll}, ${res.enuEulerDeg.pitch}, ${res.enuEulerDeg.yaw})°`,
        data: { ...res },
      };
    }

    case "calculate_urdf_inertia": {
      const shape = (args.shape as "box" | "cylinder" | "sphere") || "box";
      const res = calculateUrdfInertia({
        shape,
        massKg: Number(args.massKg ?? 2.5),
        xM: args.xM ? Number(args.xM) : undefined,
        yM: args.yM ? Number(args.yM) : undefined,
        zM: args.zM ? Number(args.zM) : undefined,
        radiusM: args.radiusM ? Number(args.radiusM) : undefined,
        lengthM: args.lengthM ? Number(args.lengthM) : undefined,
      });
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `URDF ${shape} (${res.massKg} kg): ixx=${res.ixx}, iyy=${res.iyy}, izz=${res.izz}`,
        data: { ...res },
        codeSnippet: { title: "URDF <inertial> XML", language: "xml", code: res.urdfXml },
      };
    }

    case "estimate_sensor_bandwidth": {
      const mode = (args.mode as "camera" | "lidar") || "camera";
      const res = estimateSensorBandwidth({
        mode,
        width: args.width ? Number(args.width) : undefined,
        height: args.height ? Number(args.height) : undefined,
        fps: args.fps ? Number(args.fps) : undefined,
        pointsPerSec: args.pointsPerSec ? Number(args.pointsPerSec) : undefined,
      });
      return {
        id,
        name,
        args,
        status: res.megabitsPerSec > 850 ? "warning" : "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `${mode.toUpperCase()} stream: ${res.megabitsPerSec} Mbps (${res.gbPerHour} GB/hr MCAP)`,
        data: { ...res },
      };
    }

    case "generate_dds_zenoh_qos": {
      const middleware = (args.middleware as "zenoh" | "cyclonedds" | "fastdds") || "zenoh";
      const res = generateDdsZenohConfig({
        middleware,
        domainId: args.domainId ? Number(args.domainId) : 0,
        interfaceName: args.interfaceName ? String(args.interfaceName) : "eth0",
        multicastDisabled: Boolean(args.multicastDisabled),
      });
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Generated ${res.middleware} config (${res.envVars.join(", ")})`,
        data: { ...res },
        codeSnippet: {
          title: `${res.middleware} Configuration`,
          language: middleware === "zenoh" ? "json5" : "xml",
          code: res.configSnippet,
        },
      };
    }

    case "generate_ros2_scaffold": {
      const target = (args.target as "px4-offboard" | "ardupilot-mavros" | "dockerfile" | "uas-yaml") || "px4-offboard";
      const rosDistro = (args.rosDistro as "humble" | "jazzy" | "lyrical") || "humble";
      const vehicleType = (args.vehicleType as "multirotor" | "fixed_wing" | "vtol") || "multirotor";
      const res = generateRos2Scaffold({ target, rosDistro, vehicleType });
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Generated ${res.title}`,
        data: { ...res },
        codeSnippet: { title: res.title, language: res.language, code: res.code },
        bayVehicle: vehicleType,
      };
    }

    case "check_ros_compatibility": {
      const distro = String(args.distro || "").toLowerCase();
      const matches = distro
        ? roboticsCatalog.rosMatrix.filter(
            (r) =>
              r.name.toLowerCase().includes(distro) ||
              r.shortName.toLowerCase().includes(distro) ||
              r.ubuntuTarget.toLowerCase().includes(distro)
          )
        : roboticsCatalog.rosMatrix;
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Checked ${matches.length} ROS / ROS 2 compatibility matrix entries`,
        data: { distros: matches.length ? matches : roboticsCatalog.rosMatrix },
      };
    }

    case "query_ocr_documents": {
      const query = String(args.query || "");
      const ocrChunks = ctx?.ocrChunks ?? [];
      if (ocrChunks.length === 0) {
        return {
          id,
          name,
          args,
          status: "warning",
          durationMs: Number((performance.now() - started).toFixed(1)),
          summary: "No OCR documents indexed yet — drop a PDF, datasheet, schematic, or screenshot to index it.",
          data: { hits: [], docCount: 0 },
        };
      }
      const hits = hybridSearchCorpus({
        query,
        chunks: [],
        ocrChunks,
        queryEmbedding: ctx?.queryEmbedding,
        topK: Number(args.topK || 6),
      });
      return {
        id,
        name,
        args,
        status: hits.length ? "success" : "warning",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Matched ${hits.length} OCR document chunks across ${new Set(ocrChunks.map((c) => c.filename)).size} uploaded file(s)`,
        data: { hits },
      };
    }

    case "control_jarvis_telemetry": {
      const vehicle = (args.vehicle as BayVehicleMode) || "multirotor";
      return {
        id,
        name,
        args,
        status: "success",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Switched 3D Telemetry Bay to ${vehicle.toUpperCase()} airframe`,
        data: { vehicle, reason: args.reason || "Operator request" },
        bayVehicle: vehicle,
      };
    }

    default:
      return {
        id,
        name,
        args,
        status: "warning",
        durationMs: Number((performance.now() - started).toFixed(1)),
        summary: `Unknown tool: ${name}`,
        data: {},
      };
  }
}

/**
 * Deterministic real-time tool router used by Zero-Wait mode AND to pre-ground
 * WebGPU / small models with exact telemetry and citations.
 */
export function selectToolsForPrompt(
  query: string,
  mode: SarisaMode,
  ocrChunks: OcrDocumentChunk[]
): Array<{ name: string; args: Record<string, unknown> }> {
  const q = query.toLowerCase();
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];

  if (ocrChunks.length > 0 && /(ocr|pdf|doc|file|image|scan|schematic|pinout|table|sheet|upload|read|page|this)/i.test(q)) {
    calls.push({ name: "query_ocr_documents", args: { query, topK: 5 } });
  }

  if (/(dinesh|your project|my project|working project|arka|x-terminator|elastic|sindoor|skye|autonom|resume|experience|portfolio)/i.test(q)) {
    calls.push({ name: "lookup_dinesh_projects", args: { filter: q.includes("arka") ? "arka" : q.includes("skye") ? "skye" : "all" } });
  }

  if (mode === "freelance-architect" || /(freelance|hire|package|pkg-|audit|sprint|pricing|quote|proposal|client)/i.test(q)) {
    calls.push({ name: "scope_freelance_engagement", args: { requirement: query } });
  }

  // Numerical extraction for UAV TWR/Propulsion
  if (/(twr|thrust|hover|endurance|battery|lipo|propulsion|flight time|mah|cells|payload)/i.test(q)) {
    const kgMatch = q.match(/(\d+(?:\.\d+)?)\s*kg/);
    const mahMatch = q.match(/(\d{3,5})\s*mah/);
    const cellsMatch = q.match(/(\d+)\s*s\b/);
    const rotorMatch = q.match(/(\d+)\s*(?:rotor|motor|prop)/);
    calls.push({
      name: "calculate_uav_propulsion",
      args: {
        auwKg: kgMatch ? Number(kgMatch[1]) : 3.2,
        rotorCount: rotorMatch ? Number(rotorMatch[1]) : q.includes("hex") ? 6 : 4,
        maxThrustPerRotorKg: 2.1,
        batteryCellsS: cellsMatch ? Number(cellsMatch[1]) : 6,
        batteryCapacityMah: mahMatch ? Number(mahMatch[1]) : 10000,
      },
    });
  }

  if (/(ned|enu|quaternion|euler|frd|flu|rep-103|heading|yaw)/i.test(q)) {
    const nums = (q.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    calls.push({
      name: "convert_ned_enu_quaternion",
      args: {
        rollDeg: nums[0] ?? 0,
        pitchDeg: nums[1] ?? 0,
        yawDeg: nums[2] ?? 90,
      },
    });
  }

  if (/(inertia|urdf|tensor|ixx|iyy|izz)/i.test(q)) {
    const kgMatch = q.match(/(\d+(?:\.\d+)?)\s*kg/);
    const shape = q.includes("cyl") ? "cylinder" : q.includes("sph") ? "sphere" : "box";
    calls.push({ name: "calculate_urdf_inertia", args: { shape, massKg: kgMatch ? Number(kgMatch[1]) : 2.5 } });
  }

  if (/(bandwidth|mbps|mcap|rosbag|camera|lidar|bitrate|gstreamer)/i.test(q)) {
    calls.push({ name: "estimate_sensor_bandwidth", args: { mode: q.includes("lidar") ? "lidar" : "camera" } });
  }

  if (/(zenoh|cyclone|fastdds|qos|multicast|dds)/i.test(q)) {
    const mw = q.includes("cyclone") ? "cyclonedds" : q.includes("fast") ? "fastdds" : "zenoh";
    calls.push({ name: "generate_dds_zenoh_qos", args: { middleware: mw, multicastDisabled: true } });
  }

  if (/(dockerfile|offboard|mavros|node|code|python|yaml|launch|script|build|robogpt)/i.test(q)) {
    const target = q.includes("docker")
      ? "dockerfile"
      : q.includes("ardupilot") || q.includes("mavros")
      ? "ardupilot-mavros"
      : q.includes("yaml") || q.includes("param")
      ? "uas-yaml"
      : "px4-offboard";
    const rosDistro = q.includes("jazzy") ? "jazzy" : q.includes("lyrical") ? "lyrical" : "humble";
    const vehicleType = q.includes("vtol") ? "vtol" : q.includes("fixed") ? "fixed_wing" : "multirotor";
    calls.push({ name: "generate_ros2_scaffold", args: { target, rosDistro, vehicleType } });
  }

  if (/(ubuntu|eol|compatible|compatibility|humble|jazzy|lyrical|noetic)/i.test(q)) {
    calls.push({ name: "check_ros_compatibility", args: { distro: q.includes("jazzy") ? "jazzy" : q.includes("lyrical") ? "lyrical" : "" } });
  }

  if (/(vtol|fixed-wing|fixed wing|interceptor|x-terminator|amr|rover|ground robot|3d bay|switch bay)/i.test(q)) {
    const vehicle: BayVehicleMode = q.includes("vtol")
      ? "vtol"
      : q.includes("fixed")
      ? "fixed_wing"
      : q.includes("intercept") || q.includes("x-terminator")
      ? "interceptor"
      : q.includes("amr") || q.includes("rover") || q.includes("ground")
      ? "amr"
      : "multirotor";
    calls.push({ name: "control_jarvis_telemetry", args: { vehicle, reason: "Context match" } });
  }

  // Always run hybrid robotics RAG if no specific tool or alongside tools for rich knowledge grounding
  const domain =
    mode === "sarisa-uav"
      ? "air"
      : q.includes("underwater") || q.includes("rov") || q.includes("auv")
      ? "water"
      : q.includes("humanoid") || q.includes("manipulat")
      ? "humanoids"
      : q.includes("space") || q.includes("rover")
      ? "space"
      : q.includes("amr") || q.includes("nav2") || q.includes("ground")
      ? "ground"
      : "all";

  if (!calls.some((c) => c.name === "search_robotics_knowledge")) {
    calls.unshift({ name: "search_robotics_knowledge", args: { query, domain, topK: 5 } });
  }

  return calls.slice(0, 4);
}
