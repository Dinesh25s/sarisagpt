import roboticsCatalog from "@/data/robotics-catalog.json";
import {
  DINESH_PROFILE,
  DINESH_PROJECTS,
  FREELANCE_PACKAGES,
  SARISA_UAS_STACKS,
} from "@/data/dinesh-portfolio";

export interface KnowledgeChunk {
  id: string;
  title: string;
  category:
    | "dinesh_project"
    | "freelance_package"
    | "sarisa_uas"
    | "robotics_stack"
    | "domain_primer"
    | "architecture"
    | "case_study"
    | "lab_recipe"
    | "ros_distro"
    | "ocr_document";
  domain: string;
  sourceLabel: string;
  url?: string;
  tags: string[];
  text: string;
}

let cachedCorpus: KnowledgeChunk[] | null = null;

export function getStaticKnowledgeCorpus(): KnowledgeChunk[] {
  if (cachedCorpus) return cachedCorpus;

  const chunks: KnowledgeChunk[] = [];

  // 1. Dinesh Profile & Skills
  chunks.push({
    id: "profile-sarisa-sai-dinesh",
    title: `${DINESH_PROFILE.name} — ${DINESH_PROFILE.role}`,
    category: "dinesh_project",
    domain: "aerial_robotics",
    sourceLabel: "Founder Dossier",
    url: DINESH_PROFILE.siteUrl,
    tags: ["dinesh", "sarisa", "arka", "skye air", "freelance", "resume", "px4", "ardupilot", "ros2"],
    text: [
      `Name: ${DINESH_PROFILE.name}. Role: ${DINESH_PROFILE.role}.`,
      `Current: ${DINESH_PROFILE.currentCompany}. Previous: ${DINESH_PROFILE.previousCompany}.`,
      `Education: ${DINESH_PROFILE.education}. Achievement: ${DINESH_PROFILE.achievement}.`,
      `Location: ${DINESH_PROFILE.location}. Contact: ${DINESH_PROFILE.email}, ${DINESH_PROFILE.phones.join(" / ")}.`,
      ...Object.entries(DINESH_PROFILE.coreSkills).map(([k, v]) => `${k}: ${v.join(", ")}`),
    ].join("\n"),
  });

  // 2. Dinesh Projects & Working Projects
  for (const p of DINESH_PROJECTS) {
    chunks.push({
      id: `proj-${p.id}`,
      title: `${p.code}: ${p.title}`,
      category: "dinesh_project",
      domain: "aerial_robotics",
      sourceLabel: `${p.category} · ${p.organization}`,
      url: p.link,
      tags: [p.category.toLowerCase(), p.organization.toLowerCase(), ...p.stack.map((s) => s.toLowerCase())],
      text: `${p.title} (${p.period}, ${p.status}). ${p.tagline}. ${p.summary}\nArchitecture:\n- ${p.architecture.join("\n- ")}\nOutcomes: ${p.outcomes}\nStack: ${p.stack.join(", ")}`,
    });
  }

  // 3. Freelance Packages
  for (const pkg of FREELANCE_PACKAGES) {
    chunks.push({
      id: `freelance-${pkg.id}`,
      title: `${pkg.code}: ${pkg.title}`,
      category: "freelance_package",
      domain: "aerial_robotics",
      sourceLabel: "SARISA Freelance Offerings",
      url: pkg.ctaUrl,
      tags: ["freelance", "audit", "sprint", "pricing", "nda", "px4", "ardupilot", pkg.id],
      text: `${pkg.title} (${pkg.duration}, ${pkg.pricingModel}). Best for: ${pkg.bestFor}. ${pkg.summary}\nDeliverables: ${pkg.deliverables.join("; ")}\nClient inputs: ${pkg.clientInputs.join("; ")}\nBoundary: ${pkg.scopeBoundary}`,
    });
  }

  // 4. SARISA 5-Stack Commercial UAS Suite
  for (const s of SARISA_UAS_STACKS) {
    chunks.push({
      id: `uas-${s.id}`,
      title: `${s.name} (${s.category})`,
      category: "sarisa_uas",
      domain: "air",
      sourceLabel: "SARISA Commercial UAS Stack",
      url: s.docsUrl,
      tags: ["sarisa", "uas", s.category.toLowerCase(), ...s.rosDistros.map((d) => d.toLowerCase())],
      text: `${s.name} — ${s.vehicleClass}. Middleware: ${s.middleware}. Frame Chain: ${s.frameChain}. ${s.summary}\nModules: ${s.modules.map((m) => `${m.name} (${m.role})`).join("; ")}\nParams: ${s.keyParams.map((k) => `${k.key}=${k.value}`).join(", ")}\nQuickstart: ${s.quickstartCmd}`,
    });
  }

  // 5. All 191 RoboAtlas Stacks (Ground, Air, Water, Space, Humanoids, Core)
  for (const r of roboticsCatalog.resources) {
    chunks.push({
      id: `stack-${r.slug}`,
      title: r.title,
      category: "robotics_stack",
      domain: r.domain,
      sourceLabel: `RoboAtlas (${r.domain.toUpperCase()} · ${r.license})`,
      url: r.url || r.docs,
      tags: [
        r.domain,
        r.type,
        r.level,
        ...r.frameworks.map((f) => f.toLowerCase()),
        ...r.ros.map((d) => d.toLowerCase()),
        ...r.simulators.map((s) => s.toLowerCase()),
      ],
      text: `${r.title} (${r.type}, ${r.level}, ${r.license}, ★${r.stars}). ${r.summary} ${r.whatItDoes}\nROS: ${r.ros.join(", ") || "N/A"} | Simulators: ${r.simulators.join(", ") || "N/A"} | Languages: ${r.languages.join(", ") || "N/A"}\nFeatures: ${r.features.join("; ")}\nInstall: ${r.install}`,
    });
  }

  // 6. Physical Domains & Failure Modes
  for (const d of roboticsCatalog.domains) {
    chunks.push({
      id: `domain-${d.slug}`,
      title: `${d.name} (${d.code})`,
      category: "domain_primer",
      domain: d.slug,
      sourceLabel: "Robotics Domain Blueprint",
      tags: [d.slug, "domain", "failure modes", "frames", "control rates"],
      text: `${d.name}: ${d.tagline}. Frame convention: ${d.frameConvention}. Control rates: ${d.controlRates}. ${d.overview}\nFailure modes:\n${d.failureModes.map((f) => `- ${f.title}: ${f.symptom} Root cause: ${f.rootCause} Mitigation: ${f.mitigation}`).join("\n")}`,
    });
  }

  // 7. Reference Architectures
  for (const a of roboticsCatalog.architectures) {
    chunks.push({
      id: `arch-${a.slug}`,
      title: `${a.code}: ${a.title}`,
      category: "architecture",
      domain: a.domain,
      sourceLabel: "Reference Architecture",
      tags: [a.domain, "architecture", a.rosDistro.toLowerCase()],
      text: `${a.title} (${a.rosDistro}). ${a.summary}\nFrame chain: ${a.frameChain}. Compute: ${a.computeProfile}.\nLayers: ${a.layers.map((l) => `${l.layer}: ${l.role} (${l.interfaces})`).join(" | ")}`,
    });
  }

  // 8. Engineering Case Studies & Fixes
  for (const c of roboticsCatalog.caseStudies) {
    chunks.push({
      id: `case-${c.slug}`,
      title: `${c.code}: ${c.title}`,
      category: "case_study",
      domain: c.domain,
      sourceLabel: "Engineering Case Study",
      tags: [c.domain, "troubleshooting", "case study"],
      text: `${c.title}. Symptom: ${c.symptom}\nRoot Cause: ${c.rootCause}\nResolution: ${c.resolutionSteps.join(" -> ")}\nVerified Metrics: ${c.metrics}`,
    });
  }

  // 9. Lab Build Recipes
  for (const rec of roboticsCatalog.labRecipes) {
    const formattedSteps = Array.isArray(rec.steps)
      ? rec.steps
          .map((s) =>
            typeof s === "string"
              ? s
              : `${s.n ? `${s.n}. ` : ""}${s.title || ""}${s.detail ? `: ${s.detail}` : ""}`.trim(),
          )
          .join(" -> ")
      : "";
    chunks.push({
      id: `lab-${rec.id}`,
      title: `Lab Recipe: ${rec.title}`,
      category: "lab_recipe",
      domain: rec.domain,
      sourceLabel: `RoboAtlas Lab (${rec.difficulty})`,
      tags: [rec.domain, "hardware", "wiring", "bom", ...rec.stackIds],
      text: `${rec.title} (${rec.difficulty}). Goal: ${rec.goal}. ${rec.summary}\nWiring: ${rec.wiring.join("; ")}\nSteps: ${formattedSteps}\nStacks: ${rec.stackIds.join(", ")}`,
    });
  }

  // 10. ROS Compatibility Matrix
  for (const ros of roboticsCatalog.rosMatrix) {
    chunks.push({
      id: `ros-${ros.id}`,
      title: `${ros.name} (${ros.status})`,
      category: "ros_distro",
      domain: "core-stack",
      sourceLabel: "ROS Compatibility Matrix",
      tags: ["ros", "ros2", ros.shortName.toLowerCase(), ros.ubuntuTarget.toLowerCase()],
      text: `${ros.name} targets ${ros.ubuntuTarget}. Release: ${ros.releaseDate}, EOL: ${ros.eolDate}, Status: ${ros.status}. Notes: ${ros.notes}`,
    });
  }

  cachedCorpus = chunks;
  return chunks;
}

export { roboticsCatalog };
