export const CATEGORIES = [
  "preference",
  "personal",
  "project",
  "instruction",
  "general",
] as const;

export type MemoryCategory = (typeof CATEGORIES)[number];

export const MAX_MEMORIES = 200;

const SENSITIVE =
  /(password|passcode|passwd|\botp\b|\bcvv\b|\bpin\b|aadhaar|aadhar|card number|credit card|debit card|api[\s_-]?key|secret|token|private key|gsk_|sk-[a-z0-9])/i;
const LONG_NUMBER = /\d[\d\s-]{8,}\d/;

export function cleanContent(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.trim().replace(/\s+/g, " ");
  if (text.length < 1 || text.length > 500) return null;
  return text;
}

export function looksSensitive(text: string): boolean {
  return SENSITIVE.test(text) || LONG_NUMBER.test(text);
}

export function isCategory(input: unknown): input is MemoryCategory {
  return (
    typeof input === "string" &&
    (CATEGORIES as readonly string[]).includes(input)
  );
}

export function isUuid(input: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    input
  );
}
