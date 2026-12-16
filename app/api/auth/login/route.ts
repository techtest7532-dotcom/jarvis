import { NextResponse } from "next/server";
import {
  checkPasscode,
  createToken,
  COOKIE_NAME,
  MAX_AGE,
} from "@/lib/security/auth";
import { rateLimit } from "@/lib/security/rateLimit";

export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!rateLimit("login:" + ip, 5, 60_000)) {
    return NextResponse.json(
      { error: "Too many attempts. Ek minute ruko." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const passcode = (body as { passcode?: unknown })?.passcode;
  if (
    typeof passcode !== "string" ||
    passcode.length > 200 ||
    !checkPasscode(passcode)
  ) {
    console.warn("[JARVIS] failed login from " + ip);
    return NextResponse.json({ error: "Wrong passcode" }, { status: 401 });
  }

  try {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE_NAME, createToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: MAX_AGE,
    });
    return res;
  } catch (e) {
    console.error("[JARVIS] login setup failed: " + String(e));
    return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  }
}
