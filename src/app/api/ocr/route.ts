import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      filename?: string;
      provider?: string;
      apiKey?: string;
      model?: string;
    };

    if (!body.imageDataUrl) {
      return NextResponse.json({ error: "Missing imageDataUrl" }, { status: 400 });
    }

    const userKey = body.apiKey?.trim();
    let baseUrl = "https://router.huggingface.co/v1";
    let key = userKey || process.env.HF_TOKEN?.trim() || "";
    let model = body.model?.trim() || "Qwen/Qwen2.5-VL-72B-Instruct";

    if (body.provider === "openrouter" || (!key && (userKey || process.env.OPENROUTER_API_KEY))) {
      baseUrl = "https://openrouter.ai/api/v1";
      key = userKey || process.env.OPENROUTER_API_KEY?.trim() || "";
      model = body.model?.trim() || "qwen/qwen-2.5-vl-72b-instruct";
    } else if (body.provider === "groq" || (!key && (userKey || process.env.GROQ_API_KEY))) {
      baseUrl = "https://api.groq.com/openai/v1";
      key = userKey || process.env.GROQ_API_KEY?.trim() || "";
      model = body.model?.trim() || "meta-llama/llama-4-maverick-17b-128e-instruct";
    }

    if (!key) {
      return NextResponse.json(
        { error: "No cloud VLM API key configured; client will use local Tesseract.js OCR." },
        { status: 503 }
      );
    }

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Perform high-precision robotics OCR and schematic extraction on "${body.filename || "uploaded image"}". Extract ALL text, pinouts, tables, parameter names, dimensions, equations, and error traces verbatim in clean Markdown.`,
              },
              {
                type: "image_url",
                image_url: { url: body.imageDataUrl },
              },
            ],
          },
        ],
        max_tokens: 1800,
        temperature: 0.1,
      }),
    });

    if (!resp.ok) {
      return NextResponse.json({ error: `Vision OCR HTTP ${resp.status}` }, { status: 502 });
    }

    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim() || "";
    return NextResponse.json({ text, model });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "OCR error" },
      { status: 500 }
    );
  }
}
