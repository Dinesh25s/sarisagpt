import { NextRequest, NextResponse } from "next/server";
import { createProject, listProjects, pinProjectModel } from "@/lib/usage-ledger";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ projects: listProjects() });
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
      const updated = pinProjectModel(body.projectId, body.pinnedModel ?? null);
      if (!updated) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
      return NextResponse.json({ project: updated });
    }

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Project `name` is required." }, { status: 400 });
    }
    const project = createProject({
      name: body.name,
      domain: body.domain,
      description: body.description,
      pinnedModel: body.pinnedModel,
      defaultMode: body.defaultMode,
      tags: body.tags,
    });
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to manage project" },
      { status: 500 },
    );
  }
}
