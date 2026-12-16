import { createHmac, timingSafeEqual } from "crypto";

export const COOKIE_NAME = "jarvis_session";
export const MAX_AGE = 60 * 60 * 24 * 30;

function sign(value: string): string {
  const secret = process.env.JARVIS_SESSION_SECRET;
  if (!secret) throw new Error("JARVIS_SESSION_SECRET missing");
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function createToken(): string {
  const exp = String(Date.now() + MAX_AGE * 1000);
  return exp + "." + sign(exp);
}

export function verifyToken(token: string | undefined): boolean {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig) return false;
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(sign(exp));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    return Number(exp) > Date.now();
  } catch {
    return false;
  }
}

function getCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export function isAuthed(req: Request): boolean {
  return verifyToken(getCookie(req, COOKIE_NAME));
}

export function checkPasscode(input: string): boolean {
  const pass = process.env.JARVIS_PASSCODE;
  if (!pass || pass.length < 6) return false;
  const a = createHmac("sha256", "cmp").update(input).digest();
  const b = createHmac("sha256", "cmp").update(pass).digest();
  return timingSafeEqual(a, b);
}
