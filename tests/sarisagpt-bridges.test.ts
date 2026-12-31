import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as physicsPost } from "@/app/api/physics/route";
import { POST as mathPost } from "@/app/api/math/route";
import { POST as roboticsPost } from "@/app/api/robotics/route";
import { POST as codePost } from "@/app/api/code/route";
import { POST as chatPost } from "@/app/api/chat/route";

function jsonReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Next.js API Bridges, Snake-Case Contracts & Streaming Regressions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("maps /api/physics camelCase fields to FastAPI snake_case and works offline", async () => {
    const dimOffline = await (await physicsPost(jsonReq("http://localhost/api/physics", {
      action: "dimensions",
      lhsUnit: "N*m",
      rhsUnit: "kg*m^2/s^2",
    }))).json();
    expect(dimOffline.consistent).toBe(true);

    const seenBodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubEnv("SARISA_API_URL", "http://python.local:8000");
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      seenBodies.push({
        url: String(input),
        body: JSON.parse(String(init?.body || "{}")) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ consistent: true }), { status: 200 });
    }));

    const proxied = await physicsPost(jsonReq("http://localhost/api/physics", {
      action: "dimensions",
      lhsUnit: "N",
      rhsUnit: "kg*m/s^2",
    }));
    expect(proxied.status).toBe(200);
    expect(seenBodies[0].url).toBe("http://python.local:8000/v1/physics/dimensions");
    expect(seenBodies[0].body).toEqual({ lhs_unit: "N", rhs_unit: "kg*m/s^2" });
  });

  it("supports linear_system and qp in /api/math both standalone and proxied", async () => {
    const lin = await (await mathPost(jsonReq("http://localhost/api/math", {
      action: "linear_system",
      aMatrix: [[3, 1], [1, 2]],
      bVector: [9, 8],
    }))).json();
    expect(lin.verified).toBe(true);
    expect(lin.solution[0]).toBeCloseTo(2, 4);
    expect(lin.solution[1]).toBeCloseTo(3, 4);

    const qp = await (await mathPost(jsonReq("http://localhost/api/math", {
      action: "qp",
      qMatrix: [[2, 0], [0, 2]],
      cVector: [-4, -6],
      bounds: [[0, 1.5], [0, 2.0]],
    }))).json();
    expect(qp.converged).toBe(true);
    expect(qp.optimalX[0]).toBeCloseTo(1.5, 3);
    expect(qp.optimalX[1]).toBeCloseTo(2.0, 3);
  });

  it("supports inertia, ik_2dof, pid_step, and mpc_2d in /api/robotics", async () => {
    const inertia = await (await roboticsPost(jsonReq("http://localhost/api/robotics", {
      action: "inertia",
      shape: "cylinder",
      massKg: 2.0,
      radiusM: 0.05,
      lengthM: 0.6,
      axis: "x",
    }))).json();
    expect(inertia.validation.valid).toBe(true);
    expect(inertia.ixx).toBeLessThan(inertia.izz);

    const ik = await (await roboticsPost(jsonReq("http://localhost/api/robotics", {
      action: "ik_2dof",
      l1M: 1.0,
      l2M: 0.8,
      targetXM: 1.1,
      targetYM: 0.7,
    }))).json();
    expect(ik.reachable).toBe(true);
    expect(ik.positionErrorM).toBeLessThan(1e-3);

    const pid = await (await roboticsPost(jsonReq("http://localhost/api/robotics", {
      action: "pid_step",
      kp: 14,
      ki: 3.5,
      kd: 6,
    }))).json();
    expect(pid.stable).toBe(true);

    const mpc = await (await roboticsPost(jsonReq("http://localhost/api/robotics", {
      action: "mpc_2d",
      initialPos: 2.0,
      horizon: 14,
      uMax: 3.0,
    }))).json();
    expect(mpc.converged).toBe(true);
    expect(mpc.maxAbsControl).toBeLessThanOrEqual(3.001);
  });

  it("blocks unapproved /api/code git actions with HTTP 403", async () => {
    const rBranch = await codePost(jsonReq("http://localhost/api/code", {
      action: "git_branch",
      branchName: "feat/unapproved",
      humanApproved: false,
    }));
    expect(rBranch.status).toBe(403);

    const rCommit = await codePost(jsonReq("http://localhost/api/code", {
      action: "git_commit",
      commitMessage: "unapproved",
      paths: ["README.md"],
      humanApproved: false,
    }));
    expect(rCommit.status).toBe(403);
  });

  it("streams live OpenAI-compatible upstream SSE token chunks without post-completion splitting", async () => {
    const enc = new TextEncoder();
    vi.stubEnv("OPENROUTER_API_KEY", "or-test-key");
    vi.stubGlobal("fetch", vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || "{}")) as { stream?: boolean };
      expect(payload.stream).toBe(true);
      const sseBody = new ReadableStream({
        start(ctrl) {
          ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Joseph "}}]}\n\n'));
          ctrl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"EKF verified"}}]}\n\n'));
          ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
          ctrl.close();
        },
      });
      return new Response(sseBody, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }));

    const res = await chatPost(jsonReq("http://localhost/api/chat", {
      messages: [{ role: "user", content: "Check EKF stability" }],
      routingMode: "fast",
      stream: true,
    }));
    const rawSse = await res.text();
    expect(rawSse).toContain('event: token\ndata: {"delta":"Joseph "}');
    expect(rawSse).toContain('event: token\ndata: {"delta":"EKF verified"}');
    expect(rawSse).toContain('"reply":"Joseph EKF verified"');
  });
});
