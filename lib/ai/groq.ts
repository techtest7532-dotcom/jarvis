export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function groqChat(
  messages: ChatMessage[],
  model: string
): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is missing");

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.7,
    max_completion_tokens: 2048,
  };
  if (model.startsWith("openai/gpt-oss")) {
    body.reasoning_effort = "low";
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
    const text = await res.text();
    throw new Error("Groq " + res.status + ": " + text.slice(0, 300));
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}
