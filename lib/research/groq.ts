export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function groqChat(
  messages: ChatMessage[],
  maxTokens = 1800
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Groq configuration unavailable");

  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

  let res: Response;

  try {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        max_completion_tokens: Math.min(Math.max(maxTokens, 256), 6000),
        ...(model.startsWith("openai/gpt-oss-")
          ? { reasoning_effort: "low", include_reasoning: false }
          : {}),
      }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
  } catch {
    throw new Error("Groq request timed out or network failed");
  }

  if (!res.ok) {
    if (res.status === 429) {
      throw new Error("GROQ_QUOTA_LIMIT");
    }
    if (res.status >= 500) {
      throw new Error("Groq service unavailable");
    }
    throw new Error(`Groq request rejected (${res.status})`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  const content = choice?.message?.content;

  if (typeof content !== "string" || !content.trim()) {
    const finishReason = choice?.finish_reason || "unknown";
    console.error("[JARVIS] Groq empty completion:", {
      model,
      finishReason,
      completionTokens: data.usage?.completion_tokens ?? "unknown",
    });
    throw new Error(
      `Groq returned an empty response (finish_reason=${finishReason})`
    );
  }

  return content;
}
