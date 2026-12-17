export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type GroqRequestOptions = {
  browserSearch?: boolean;
};

export async function groqChat(
  messages: ChatMessage[],
  model: string,
  options: GroqRequestOptions = {}
): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing");

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: options.browserSearch ? 1 : 0.7,
    max_completion_tokens: 2048,
  };

  if (model.startsWith("openai/gpt-oss")) {
    body.reasoning_effort = "low";
  }

  if (options.browserSearch) {
    body.tools = [{ type: "browser_search" }];
    body.tool_choice = "required";
    body.citation_options = "enabled";
  }

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    let detail = "";
    try {
      const parsed = JSON.parse(errorBody);
      detail = parsed?.error?.message || parsed?.message || "";
    } catch {
      detail = errorBody;
    }
    throw new Error(
      "Groq request failed (" + res.status + "): " +
      String(detail).slice(0, 300)
    );
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}
