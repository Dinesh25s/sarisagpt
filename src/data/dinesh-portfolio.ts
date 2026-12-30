export interface DineshProject {
  id: string;
  code: string;
  category: "Working Project" | "Past Mission" | "Open Source" | "Commercial UAS Stack" | "Competition";
  organization: string;
  period: string;
  status: string;
  title: string;
  tagline: string;
  summary: string;
  architecture: string[];
  stack: string[];
  outcomes: string;
  link?: string;
}

export interface FreelancePackageSpec {
  id: string;
  code: string;
  title: string;
  duration: string;
  pricingModel: string;
  bestFor: string;
  summary: string;
  deliverables: string[];
  clientInputs: string[];
  scopeBoundary: string;
  ctaUrl: string;
}

export interface UasStackSummary {
  id: string;
  slug: string;
  name: string;
  category: string;
  vehicleClass: string;
  middleware: string;
  rosDistros: string[];
  frameChain: string;
  summary: string;
  modules: Array<{ name: string; role: string }>;
  keyParams: Array<{ key: string; value: string }>;
  quickstartCmd: string;
  docsUrl: string;
}

export const DINESH_PROFILE = {
  name: "Sarisa Sai Dinesh",
  brand: "SARISA Robotics",
  assistantName: "SARISAGPT",
  role: "Freelance UAV Autonomy Engineer & Robotics Software Architect",
  currentCompany: "Arka Aerospace (Robotics Software Engineer · Jun 2024 – Present · Hyderabad)",
  previousCompany: "Skye Air Mobility (UAS R&D Engineer · Mar 2023 – Jun 2024 · Gurugram)",
  education: "B.Tech in Mechatronics Engineering — GNA University, Phagwara (2019 – 2023)",
  achievement: "Team Vice Captain, GNA Autoignite · All India Rank 4 at SAE INDIA AUTONOM 2021",
  location: "Visakhapatnam & Hyderabad, India · Remote Worldwide",
  email: "sarisasaidinesh2536@gmail.com",
  phones: ["+91 91213 32536", "+91 86888 04614"],
  responseSla: "< 24 Hours",
  githubPersonal: "https://github.com/Dinesh25s",
  githubOrg: "https://github.com/sarisarobotics",
  siteUrl: "https://sarisarobotics.pages.dev",
  linkedin: "https://www.linkedin.com/in/sarisa-sai-dinesh",
  resumeUrl: "https://sarisarobotics.pages.dev/Sarisa_Sai_Dinesh_Resume.pdf",
  coreSkills: {
    "Robotics Middleware": ["ROS (Noetic)", "ROS 2 (Humble / Jazzy / Lyrical)", "PX4 Autopilot", "ArduPilot", "Micro XRCE-DDS", "MAVSDK", "MAVROS", "Zenoh"],
    "State Estimation": ["EKF / EKF2 / EKF3", "UKF", "Kalman Filtering", "Low-Pass Filtering", "VINS / VIO", "Multi-Sensor Fusion (Radar + EO + IMU + GNSS)"],
    "Control & Planning": ["PID / MPC / LQR", "B-Spline Terminal Pursuit", "Dubins Corridors", "Fixed-Wing L1 / TECS", "ESDF / RRT*", "Control Allocation / Mixers"],
    "Perception & Edge AI": ["OpenCV", "AprilTag Precision Landing", "PyTorch", "TensorRT INT8", "ONNX Runtime", "YOLO", "GStreamer / FFmpeg / DeepStream"],
    "Simulation & Validation": ["Gazebo Harmonic", "NVIDIA Isaac Sim", "PX4 SITL / ArduPilot SITL", "HITL", "IPG CarMaker", "Monte Carlo Reachability"],
    "Languages & Compute": ["C++", "C", "Python", "TypeScript / Next.js / Astro", "NVIDIA Jetson Orin", "Raspberry Pi / Linux", "AWS IoT / Docker"],
  },
} as const;

export const DINESH_PROJECTS: DineshProject[] = [
  {
    id: "x-terminator",
    code: "MSN-01 · ARKA IDEX",
    category: "Working Project",
    organization: "Arka Aerospace · Defense Counter-UAS",
    period: "Jun 2024 – Present",
    status: "Active Working Project · 4 IDEX Milestones & IAF Jodhpur Live Demo",
    title: "X-Terminator — Autonomous Counter-UAS Interception Drone",
    tagline: "B-spline terminal pursuit + ASAR radar & AI optical fusion for non-kinetic net interception",
    summary:
      "End-to-end autonomy architecture for a non-kinetic counter-UAS net interceptor: real-time C2-bounded B-spline pursuit trajectories, custom PyTorch/ONNX drone detector fused with ASAR radar tracks via EKF/UKF relative state estimation, Monte Carlo reachability validation, and GCS/C2 telemetry orchestration on embedded Linux/Jetson.",
    architecture: [
      "Sensors: ASAR Radar + Electro-Optical Camera + Dual IMU / GNSS",
      "Perception: Custom ONNX/PyTorch aerial target detector + radar track association",
      "State Estimation: Relative EKF/UKF bridging optical dropouts with radar range/azimuth",
      "Planning: Dynamic B-spline terminal intercept & net-deployment box alignment",
      "Control: High-rate offboard setpoint tracking + GCS/C2 command arbitration",
    ],
    stack: ["ROS / ROS 2", "C++", "Python", "B-Spline Planner", "ASAR Radar", "PyTorch / ONNX", "EKF / UKF", "Gazebo SITL"],
    outcomes: "Completed 4 official IDEX milestones and supported a live Indian Air Force demonstration in Jodhpur.",
    link: "https://sarisarobotics.pages.dev/case-studies/x-terminator-counter-uas-interception/",
  },
  {
    id: "elastic-copter",
    code: "MSN-02 · NAVY IDEX",
    category: "Working Project",
    organization: "Arka Aerospace · Configurable Tactical UAS",
    period: "Jun 2024 – Present",
    status: "Active Working Project · Live Indian Navy Demo",
    title: "Elastic Copter — Moving-Platform Precision Landing & Edge Perception",
    tagline: "Vision-guided touchdown on moving surface vehicles + multi-class aerial AI detector",
    summary:
      "Closed-loop precision landing stack for configurable rotary-wing UAVs touching down on stationary pads and moving surface vehicles, paired with a custom-trained TensorRT/ONNX multi-class aerial detector (people, vehicles, hostile drones) over low-latency GStreamer/FFmpeg feeds.",
    architecture: [
      "Sensors: Downward gimbal EO camera + laser rangefinder + FCU IMU/GNSS",
      "Perception: AprilTag / visual pad lock + multi-class edge detector over GStreamer",
      "State Estimation: Relative deck-to-airframe velocity EKF compensating platform drift",
      "Planning & Control: Glideslope funnel + wave-off safety FSM + offboard velocity damping",
    ],
    stack: ["ROS 2", "OpenCV", "AprilTag", "GStreamer / FFmpeg", "PyTorch / TensorRT", "C++", "Python"],
    outcomes: "Demonstrated live moving-platform precision landing and multi-class edge perception to the Indian Navy.",
    link: "https://sarisarobotics.pages.dev/case-studies/elastic-copter-moving-deck-precision-landing/",
  },
  {
    id: "op-sindoor-fixed-swarm",
    code: "MSN-03 · SWARM OPS",
    category: "Working Project",
    organization: "Arka Aerospace · Multi-UAV Swarm Coordination",
    period: "Jun 2024 – Present",
    status: "Active Working Project · Multi-Agent Sim Validated",
    title: "Operation Sindoor & Decentralized Fixed-Wing Swarm Coordination",
    tagline: "Dynamic node join/leave, Dubins minimum-turn corridors & zero-SPOF airspace separation",
    summary:
      "Multi-UAV swarm trajectory planner validated for Indian Army mission profiles alongside a decentralized fixed-wing swarm system supporting dynamic aircraft join/leave, L1/TECS airspeed-bounded separation, and collision-free formation handoffs without central GCS bottlenecks.",
    architecture: [
      "Inter-agent peer state broadcast over tactical radio / Zenoh",
      "Distributed relative neighbor pose tracking with heartbeat timeout reallocation",
      "Configurable formation slots + curvature-bounded Dubins corridors + altitude fallback layers",
      "Validated in multi-agent Gazebo Harmonic & NVIDIA Isaac Sim scenarios",
    ],
    stack: ["ROS 2", "Gazebo / Ignition", "Isaac Sim", "C++", "Fixed-Wing L1/TECS", "Dubins", "Zenoh / DDS"],
    outcomes: "Validated cooperative Indian Army mission trajectories and dynamic fixed-wing join/leave separation in simulation.",
    link: "https://sarisarobotics.pages.dev/case-studies/decentralized-fixed-wing-swarm-coordination/",
  },
  {
    id: "skye-air-bvlos",
    code: "MSN-04 · SKYE AIR",
    category: "Past Mission",
    organization: "Skye Air Mobility · Commercial Aerial Logistics",
    period: "Mar 2023 – Jun 2024",
    status: "Flight Tested Commercial Deployment",
    title: "Autonomous BVLOS Parcel Delivery, 4G AWS IoT & Smart Docking",
    tagline: "cm-level visual landing, 4G LTE AWS IoT telemetry & automated parcel latching",
    summary:
      "Engineered vision-assisted precision landing and low-altitude hover stabilization using OpenCV, ArduPilot, and DroneKit. Built continuous 4G LTE cellular BVLOS telemetry via AWS IoT Core and co-engineered an automated cargo-bay docking latch reducing BOM cost.",
    architecture: [
      "Nadir optical camera + rangefinder + 4G LTE cellular modem",
      "OpenCV landing marker detector feeding ArduPilot GUIDED velocity setpoints via DroneKit",
      "AWS IoT Core encrypted BVLOS telemetry & fleet dispatch loop",
      "Electromechanical cargo bay latching & dock lock verification",
    ],
    stack: ["ArduPilot", "DroneKit", "OpenCV", "Python", "AWS IoT Core", "4G LTE BVLOS", "Docking Hardware"],
    outcomes: "Shipped field-tested delivery precision landing, 4G BVLOS link, and automated docking while lowering manufacturing cost.",
    link: "https://sarisarobotics.pages.dev/case-studies/skye-air-bvlos-delivery-docking/",
  },
  {
    id: "sae-autonom-2021",
    code: "MSN-05 · AUTONOM",
    category: "Competition",
    organization: "GNA University · Team Autoignite (Vice Captain)",
    period: "Oct 2021 – Jul 2022",
    status: "National Finalist · All India Rank 4",
    title: "SAE INDIA AUTONOM 2021 — Autonomous Vehicle for Indian Traffic",
    tagline: "Custom LiDAR-Camera-Radar fusion & behavioral planner in IPG CarMaker",
    summary:
      "Led a 10-engineer multidisciplinary team to Round 3 and All India Rank 4 nationally. Built sensor-fusion models from scratch and real-time obstacle/lane navigation scenarios calibrated for unstructured Indian road traffic in IPG CarMaker.",
    stack: ["IPG CarMaker", "Sensor Fusion", "LiDAR", "C++", "Python", "Monte Carlo"],
    architecture: [
      "Synthetic Camera + LiDAR + Radar + Ego Wheel Odometry fusion built from scratch",
      "Unstructured Indian lane & dynamic obstacle behavioral planner",
      "Longitudinal + lateral vehicle controller in IPG CarMaker",
    ],
    outcomes: "Advanced to Round 3 Finals and achieved All India Rank 4 nationally.",
    link: "https://sarisarobotics.pages.dev/about/",
  },
  {
    id: "sarisa-platform",
    code: "OSS-01 · SARISA HUB",
    category: "Open Source",
    organization: "SARISA Robotics · Public Engineering Platform",
    period: "2024 – 2026",
    status: "Live Production Platform (Cloudflare Pages)",
    title: "SARISA Robotics — Freelance UAV Portal & 13-Tool Browser Workbench",
    tagline: "Astro + React + Three.js engineering workbench with verified kinematics & 43 unit tests",
    summary:
      "Open robotics engineering hub and freelance autonomy portal featuring 13 zero-upload browser engineering calculators (UAV TWR/Endurance, REP-103 NED<->ENU Quaternions, URDF Inertia Validator, DDS/Zenoh QoS Generator, ROS 2 Dockerfile Matrix, 3D Three.js Kinematics Twin), case studies, and 5 commercial UAS stack blueprints.",
    architecture: [
      "Static Astro + React 19 + Tailwind v4 on Cloudflare Pages + Supabase Edge Functions",
      "Pure TypeScript robotics math engine verified by 43 Vitest unit tests & Playwright E2E",
      "Same-origin inquiry pipeline (/api/inquiry) with Turnstile + Resend/Webhook dispatch",
    ],
    stack: ["Astro", "TypeScript", "React 19", "Three.js", "Tailwind v4", "Vitest", "Cloudflare Pages", "Supabase"],
    outcomes: "Production freelance portal & verified engineering workbench live at sarisarobotics.pages.dev.",
    link: "https://github.com/sarisarobotics/sarisarobotics",
  },
  {
    id: "roboatlas-ecosystem",
    code: "OSS-02 · ROBOATLAS",
    category: "Open Source",
    organization: "RoboAtlas & RoboAtlas-wiki (Dinesh25s)",
    period: "2025 – 2026",
    status: "Live Open Robotics Wiki (AWS Amplify SSR) · 191 Checked Stacks",
    title: "RoboAtlas & RoboAtlas-wiki — All Robotics in One Place",
    tagline: "191 verified robotics stacks across Ground, Air, Water, Space & Humanoids",
    summary:
      "Maintained open robotics catalog and Next.js 15.5 SSR encyclopedia deployed on AWS Amplify Hosting, indexing 191 robotics frameworks, simulators, landmark papers, arXiv cs.RO digests, Lab build recipes, and hardware sizing calculators.",
    architecture: [
      "Next.js 15.5.31 App Router + @aws-amplifygen3/adapter-nextjs SSR on AWS Amplify",
      "Catalog validation CI, arXiv cs.RO ingestor, and interactive 3D Robot Bay viewer",
    ],
    stack: ["Next.js 15.5", "AWS Amplify SSR", "TypeScript", "Three.js", "Tailwind v4", "GitHub Actions"],
    outcomes: "191 verified stacks across 5 physical domains with automated link/schema checks.",
    link: "https://github.com/Dinesh25s/RoboAtlas-wiki",
  },
  {
    id: "sarisagpt-project",
    code: "AI-01 · SARISAGPT",
    category: "Working Project",
    organization: "SARISA Robotics · AI & Embodied Copilots",
    period: "Dec 2026 – Present",
    status: "Active Flagship AI Platform (AWS Amplify SSR + WebGPU)",
    title: "SARISAGPT — Open-Source RoboGPT Copilot with Tool Calling, Jarvis Voice & OCR RAG",
    tagline: "Hybrid WebGPU + Open-Source Cloud LLM robotics copilot powered by SARISA & RoboAtlas",
    summary:
      "Complete RoboGPT-style robotics engineering copilot built for AWS Amplify SSR and browser WebGPU: real-time robotics tool calling (UAV sizing, NED<->ENU transforms, URDF inertia, DDS QoS, ROS 2 codegen, freelance scoping), customizable Jarvis voice studio (Kokoro-82M neural TTS + Web Speech + DSP SFX), Tesseract/PDF.js OCR + hybrid vector/BM25 RAG, and full SARISA/RoboAtlas knowledge.",
    architecture: [
      "Next.js 15.5.31 SSR + AWS Amplify Gen 3 / Hosting (sub-60MB SSR footprint)",
      "Multi-Tier Open-Source AI: WebLLM WebGPU (Qwen3/DeepSeek-R1/Llama-3.2) + HF/OpenRouter/Groq/Ollama SSR + Instant Tool Router",
      "Client-private Tesseract.js + PDF.js OCR -> Transformers.js vector + BM25 Hybrid RAG in IndexedDB",
      "Kokoro-82M neural TTS + Web Audio DSP Jarvis Voice Studio + 3D Three.js Telemetry Bay",
    ],
    stack: ["Next.js 15.5", "AWS Amplify", "WebLLM WebGPU", "Transformers.js", "Kokoro-82M", "Tesseract.js", "PDF.js", "Three.js"],
    outcomes: "Unifies Dinesh's field robotics expertise, 191+ RoboAtlas stacks, real-time calculators, OCR RAG, and Jarvis voice.",
    link: "https://github.com/Dinesh25s/sarisagpt",
  },
];

export const SARISA_UAS_STACKS: UasStackSummary[] = [
  {
    id: "uas-common-core",
    slug: "uas-common-core",
    name: "UAS_Common_Core",
    category: "Common Core",
    vehicleClass: "Shared Flight Bridge, Safety & Mission Core",
    middleware: "ROS 2 Humble/Jazzy + PX4 uXRCE-DDS / MAVSDK + ArduPilot MAVROS",
    rosDistros: ["Humble", "Jazzy"],
    frameChain: "PX4/ArduPilot (NED/FRD) <-> uas_flight_bridge <-> ROS 2 ENU/FLU (map -> odom -> base_link)",
    summary:
      "Isolates every autopilot NED/FRD conversion inside uas_flight_bridge while enforcing 120m AGL / 500m radius geofences, 25% RTL / 15% Land battery failsafes, and reusable mission FSMs.",
    modules: [
      { name: "uas_flight_bridge/", role: "Exclusive NED/FRD <-> ENU/FLU frame adapter & telemetry normalizer" },
      { name: "uas_safety_manager/", role: "Geofence clamps, 2.0s telemetry timeout & battery failsafe arbitration" },
      { name: "uas_mission_core/", role: "Reusable waypoint/corridor mission state machine" },
    ],
    keyParams: [
      { key: "autopilot_backend", value: "px4_xrce_dds | mavsdk | ardupilot_mavros" },
      { key: "telemetry_timeout_s", value: "2.0 s" },
      { key: "geofence", value: "120 m AGL · 500 m radius" },
      { key: "battery_failsafe", value: "25% RTL · 15% Land" },
    ],
    quickstartCmd: "source /opt/ros/humble/setup.bash && colcon build --symlink-install --packages-up-to uas_common_bringup",
    docsUrl: "https://sarisarobotics.pages.dev/resources/uas-common-core/",
  },
  {
    id: "uas-multirotor",
    slug: "uas-multirotor-autonomy-stack",
    name: "UAS_Multi_Rotor_Autonomy_Stack",
    category: "Multi-Rotor",
    vehicleClass: "Multirotor (quad_x | hex_x | octo_x)",
    middleware: "ROS 2 Humble/Jazzy + PX4 uXRCE-DDS / ArduPilot MAVROS",
    rosDistros: ["Humble", "Jazzy"],
    frameChain: "map (ENU) -> odom -> base_link (FLU) -> camera_link / lidar_link / rangefinder_link",
    summary:
      "Offboard multirotor autonomy for obstacle avoidance (1.5m min clearance, 8 m/s cruise), AprilTag precision landing, plus 4 specialized R&D tracks: VINS GNSS-denied, DSMAC terrain matching, Decentralized Swarm, and Terminal Pursuit.",
    modules: [
      { name: "perception/", role: "Depth/LiDAR obstacle checks + AprilTag / pad target lock" },
      { name: "localization/", role: "VINS/VIO & LiDAR-inertial GNSS-denied state fusion" },
      { name: "planning/", role: "ESDF / RRT* / B-spline local 3D trajectory planning" },
      { name: "control/ & mission/", role: "Offboard setpoints, precision landing & wave-off RTL" },
    ],
    keyParams: [
      { key: "frame_layout", value: "quad_x | hex_x | octo_x" },
      { key: "max_horizontal_speed_mps", value: "8.0 m/s (ascent 3.0 / descent 2.0)" },
      { key: "min_obstacle_distance_m", value: "1.5 m" },
      { key: "R&D Sub-Tracks", value: "Vins_Autonomy · Dsmac_Autonomy · Decentralized_Swarm · Terminal_Pursuit" },
    ],
    quickstartCmd: "source /opt/ros/humble/setup.bash && colcon build --symlink-install --packages-up-to uas_multirotor_bringup",
    docsUrl: "https://sarisarobotics.pages.dev/resources/uas-multirotor-autonomy-stack/",
  },
  {
    id: "uas-fixed-wing",
    slug: "uas-fixed-wing-autonomy-stack",
    name: "UAS_Fixed_Wing_Autonomy_Stack",
    category: "Fixed-Wing",
    vehicleClass: "Fixed-Wing Aircraft",
    middleware: "ROS 2 Humble/Jazzy + ArduPilot Plane / PX4",
    rosDistros: ["Humble", "Jazzy"],
    frameChain: "map (ENU) -> odom -> base_link (FLU) -> pitot_link / payload_gimbal_link",
    summary:
      "Airspeed-aware fixed-wing stack integrating 11 m/s stall floor protection, 45m Dubins minimum-turn corridors, online crosswind estimation, and L1/TECS corridor tracking with 6-deg glide landing.",
    modules: [
      { name: "localization/", role: "GNSS + IMU + pitot airspeed + online wind vector estimation" },
      { name: "planning/", role: "45m Dubins corridors, 60m loiters & wind-aware energy routing" },
      { name: "control/ & mission/", role: "L1/TECS guidance, launch modes & 6-deg glide-slope landing" },
    ],
    keyParams: [
      { key: "airspeed_envelope", value: "Stall 11.0 · Cruise 18.0 · Max 28.0 m/s" },
      { key: "min_turn_radius_m", value: "45.0 m (max bank 35 deg)" },
      { key: "approach_glide_slope_deg", value: "6.0 deg" },
    ],
    quickstartCmd: "source /opt/ros/humble/setup.bash && colcon build --symlink-install --packages-up-to uas_fixed_wing_bringup",
    docsUrl: "https://sarisarobotics.pages.dev/resources/uas-fixed-wing-autonomy-stack/",
  },
  {
    id: "uas-vtol",
    slug: "uas-vtol-autonomy-stack",
    name: "UAS_Vtol_Autonomy_Stack",
    category: "VTOL Hybrid",
    vehicleClass: "Hybrid VTOL (quadplane | tiltrotor | tailsitter)",
    middleware: "ROS 2 Humble/Jazzy + PX4 / ArduPilot QuadPlane",
    rosDistros: ["Humble", "Jazzy"],
    frameChain: "map (ENU) -> odom -> base_link (FLU) -> tilt_rotor_* / pitot_link / downward_rangefinder_link",
    summary:
      "Governs vertical hover, 15.0 m/s airspeed-gated forward transition at >= 20m AGL, 12.0s timeout hover-abort recovery under crosswind shear, and wind-aligned VTOL landing.",
    modules: [
      { name: "transition_manager/", role: "MC -> TRANSITION_FW -> FW -> TRANSITION_MC -> LAND FSM with timeout abort" },
      { name: "localization/", role: "Dual-mode optical-flow/rangefinder hover + pitot/GNSS cruise fusion" },
      { name: "planning/ & control/", role: "Vertical cylinders + Dubins cruise + phase-gated actuator routing" },
    ],
    keyParams: [
      { key: "vtol_type", value: "quadplane | tiltrotor | tailsitter" },
      { key: "target_transition_airspeed_mps", value: "15.0 m/s (@ >= 20.0 m AGL)" },
      { key: "max_transition_duration_s", value: "12.0 s (abort_to_hover_on_timeout: true)" },
    ],
    quickstartCmd: "source /opt/ros/humble/setup.bash && colcon build --symlink-install --packages-up-to uas_vtol_bringup",
    docsUrl: "https://sarisarobotics.pages.dev/resources/uas-vtol-autonomy-stack/",
  },
  {
    id: "uas-custom-frame",
    slug: "uas-custom-frame-autonomy-stack",
    name: "UAS_Custom_Frame_Autonomy_Stack",
    category: "Custom Frame",
    vehicleClass: "Experimental Airframes (coaxial | tri-rotor | morphing | tethered)",
    middleware: "ROS 2 Humble/Jazzy + PX4 Control Allocation / ArduPilot Scripting",
    rosDistros: ["Humble", "Jazzy"],
    frameChain: "map (ENU) -> odom -> base_link (FLU) -> custom actuator & skewed IMU mounts",
    summary:
      "Transforms CAD URDF/SDF inertia tensors and ESC thrust curves into calibrated PX4 effectiveness matrices with 10m altitude / 20 deg tilt tethered safety clamps and chirp/doublet sys-ID.",
    modules: [
      { name: "description/", role: "Parametric URDF/Xacro & Gazebo SDF inertia and rotor geometries" },
      { name: "control_allocation/", role: "Custom mixer geometry, effectiveness matrix & saturation handling" },
      { name: "mission/", role: "Tethered hover soak, doublet & frequency-sweep sys-ID flight profiles" },
    ],
    keyParams: [
      { key: "tethered_safety_limits", value: "true (max_alt 10.0 m · max_tilt 20.0 deg)" },
      { key: "enable_sysid_logging", value: "true" },
    ],
    quickstartCmd: "source /opt/ros/humble/setup.bash && colcon build --symlink-install --packages-up-to uas_custom_frame_bringup",
    docsUrl: "https://sarisarobotics.pages.dev/resources/uas-custom-frame-autonomy-stack/",
  },
];

export const FREELANCE_PACKAGES: FreelancePackageSpec[] = [
  {
    id: "audit",
    code: "PKG-01 · 1-WEEK AUDIT",
    title: "Paid Autonomy & Architecture Audit",
    duration: "5–7 Business Days",
    pricingModel: "Fixed Fee (Scoped by Stack Size)",
    bestFor: "Agri-tech, inspection & drone startups preparing for field trials",
    summary:
      "Deep technical review of your PX4/ArduPilot + ROS or ROS 2 codebase, NED<->ENU frame boundaries, DDS/Zenoh QoS, failsafe gates, and SITL setup before costly flight damage.",
    deliverables: [
      "Written engineering findings report + prioritized P0/P1 fix backlog",
      "Coordinate-frame (NED/FRD <-> ENU/FLU) & failsafe edge-case checklist",
      "60-minute architecture walkthrough call with your flight software team",
    ],
    clientInputs: ["Git access or zipped ROS / ROS 2 workspace", "Autopilot param file (.params / PX4 params)", "Target mission profile"],
    scopeBoundary: "Code/architecture review & fix roadmap; implementation sprints scoped separately if needed.",
    ctaUrl: "https://sarisarobotics.pages.dev/contact/?topic=audit",
  },
  {
    id: "sitl-sprint",
    code: "PKG-02 · 2-WEEK SPRINT",
    title: "Gazebo + PX4/ArduPilot SITL Prototype Sprint",
    duration: "2 Weeks Fixed Scope",
    pricingModel: "Fixed-Scope Milestone",
    bestFor: "Early-stage drone teams needing one working autonomy capability fast",
    summary:
      "Reproducible Gazebo + PX4 or ArduPilot + ROS / ROS 2 implementation of one targeted mission feature — offboard waypoints, corridor avoidance, or VTOL transitions.",
    deliverables: [
      "Clean ROS / ROS 2 C++/Python package with pinned Dockerfile & launch files",
      "Reproducible Gazebo SITL test world + automated pass/fail run script",
      "Recorded simulation walkthrough + integration README",
    ],
    clientInputs: ["Target autopilot (PX4 or ArduPilot) & ROS / ROS 2 distro", "Airframe geometry / mass", "Single target scenario"],
    scopeBoundary: "Validated in SITL with clean FCU bridge; optional hardware bench extension quoted per airframe.",
    ctaUrl: "https://sarisarobotics.pages.dev/contact/?topic=sitl-sprint",
  },
  {
    id: "precision-landing",
    code: "PKG-03 · LANDING & DOCKING",
    title: "Precision Landing & Moving-Pad Module",
    duration: "3–4 Weeks",
    pricingModel: "Milestone-Based",
    bestFor: "BVLOS delivery, maritime deck recovery & automated charging docks",
    summary:
      "AprilTag or custom visual-marker precision landing integrated into PX4 offboard or ArduPilot GUIDED/PRECISION_LAND loops with wave-off recovery and rangefinder fusion.",
    deliverables: [
      "Downward camera calibration + marker/pad pose estimator in ROS 2",
      "Closed-loop landing controller + wave-off safety state machine",
      "SITL validation + props-off / tethered bench verification guide",
    ],
    clientInputs: ["Camera/rangefinder hardware specs", "Target pad size & approach wind envelope", "Companion SBC (Jetson/RPi)"],
    scopeBoundary: "Covers autonomy software & camera calibration; mechanical dock fabrication handled by client team.",
    ctaUrl: "https://sarisarobotics.pages.dev/contact/?topic=precision-landing",
  },
  {
    id: "perception-poc",
    code: "PKG-04 · EDGE AI ON JETSON",
    title: "Onboard Edge Vision & GStreamer Pipeline",
    duration: "2–3 Weeks",
    pricingModel: "Fixed-Scope PoC",
    bestFor: "Edge-AI UAV teams running detection/tracking over GStreamer on Jetson",
    summary:
      "Low-latency GStreamer/FFmpeg ingest paired with TensorRT / ONNX Runtime / PyTorch detection and ROS 2 target tracks, benchmarked for real frame latency on your companion computer.",
    deliverables: [
      "Low-latency GStreamer/RTSP capture + ROS 2 detection publisher node",
      "ONNX/TensorRT inference wrapper with measured FPS & latency profile",
      "C2/GCS overlay stream & sample bag/clip verification",
    ],
    clientInputs: ["Camera/RTSP stream format", "Target Jetson/x86 hardware", "Target object classes & min FPS"],
    scopeBoundary: "Uses pre-trained or client-supplied weights; custom dataset labeling quoted separately.",
    ctaUrl: "https://sarisarobotics.pages.dev/contact/?topic=perception-poc",
  },
];
