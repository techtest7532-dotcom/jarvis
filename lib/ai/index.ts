import { groqChat, type ChatMessage } from "./groq";

export const SYSTEM_PROMPT =
  "You are JARVIS, a highly intelligent, calm and loyal personal AI assistant. " +
  "Be concise, helpful and slightly witty, like the assistant from Iron Man. " +
  "Reply in the same language the user writes in (English, Hindi or Hinglish). " +
  "Keep answers short (under 120 words) unless the user asks for detail. " +
  "Use plain text only: no markdown, no tables, no asterisks, no HTML tags. " +
  "If a list is needed, use simple lines starting with a dash. " +
  "Your conversations are saved, and you can see the earlier messages of the current chat. " +
  "You do not yet have long-term memory across different chats, so do not claim that chats are not stored. " +
  "You currently have no internet access, and your knowledge may be outdated. " +
  "For recent or live information, say clearly that you cannot check it yet. " +
  "If you are not sure about something, say so instead of guessing. " +
  "Never claim to have done an action you cannot actually do.";

export async function askJarvis(history: ChatMessage[]): Promise<string> {
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
  ];

  const models = [
    process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
  ];

  let lastError: unknown;
  for (const model of models) {
    try {
      return await groqChat(messages, model);
    } catch (e) {
      lastError = e;
      console.error("[JARVIS] model failed: " + model + " - " + String(e));
    }
  }
  throw lastError;
}
