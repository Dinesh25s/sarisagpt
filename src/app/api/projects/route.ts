import { NextRequest, NextResponse } from "next/server";
import { queryPythonBackend } from "@/lib/sarisa-core";
import { createProject, listProjects, pinProjectModel } from "@/lib/usage-ledger";

export const dynamic = "force-dynamic";

export async function GET() {
  const py = await queryPythonBackend<{ projects?: Array<Record<string, unknown>> }>("/v1/projects", { method: "GET" }, 4000);
  if (py.ok && Array.isArray(py.data.projects)) {
    const normalized = py.data.projects.map((p) => ({
      id: p.id,
      name: p.name,
      domain: p.domain,
      description: p.description,
      pinnedModel: (p.pinned_model as string | null | undefined) ?? null,
      defaultMode: (p.default_mode as string | undefined) ?? "auto",
      tags: (p.tags as string[] | undefined) ?? [],
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    }));
    return NextResponse.json({ engine: "python-db", projects: normalized });
  }
  return NextResponse.json({ engine: "nextjs-standalone", projects: listProjects() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "create" | "pin";
      projectId?: string;
      name?: string;
      domain?: string;
      description?: string;
      pinnedModel?: string | null;
      defaultMode?: string;
      tags?: string[];
    };

    if (body.action === "pin" && body.projectId) {
      const pyPin = await queryPythonBackend<{ project?: Record<string, unknown> }>(
        `/v1/projects/${encodeURIComponent(body.projectId)}/pin-model`,
        {
          method: "PATCH",
          body: JSON.stringify({ pinned_model: body.pinnedModel ?? null }),
        },
        4000,
      );
      if (pyPin.ok && pyPin.data.project) {
        const p = pyPin.data.project;
        return NextResponse.json({
          engine: "python-db",
          project: {
            id: p.id,
            name: p.name,
            domain: p.domain,
            description: p.description,
            pinnedModel: p.pinned_model ?? null,
            defaultMode: p.default_mode ?? "auto",
            tags: p.tags ?? [],
          },
        });
      }
      const updated = pinProjectModel(body.projectId, body.pinnedModel ?? null);
      if (!updated) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
      return NextResponse.json({ engine: "nextjs-standalone", project: updated });
    }

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Project `name` is required." }, { status: 400 });
    }

    const pyCreate = await queryPythonBackend<{ project?: Record<string, unknown> }>(
      "/v1/projects",
      {
        method: "POST",
        body: JSON.stringify({
          name: body.name,
          domain: body.domain || "robotics",
          description: body.description || "",
          pinned_model: body.pinnedModel ?? null,
          default_mode: body.defaultMode || "auto",
          tags: body.tags || [],
        }),
      },
      4000,
    );
    if (pyCreate.ok && pyCreate.data.project) {
      const p = pyCreate.data.project;
      return NextResponse.json(
        {
          engine: "python-db",
          project: {
            id: p.id,
            name: p.name,
            domain: p.domain,
            description: p.description,
            pinnedModel: p.pinned_model ?? null,
            defaultMode: p.default_mode ?? "auto",
            tags: p.tags ?? [],
          },
        },
        { status: 201 },
      );
    }

    const project = createProject({
      name: body.name,
      domain: body.domain,
      description: body.description,
      pinnedModel: body.pinnedModel,
      defaultMode: body.defaultMode,
      tags: body.tags,
    });
    return NextResponse.json({ engine: "nextjs-standalone", project }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to manage project" },
      { status: 500 },
    );
  }
}
