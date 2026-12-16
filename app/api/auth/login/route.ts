import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { readJsonLimited, RequestBodyTooLargeError } from "@/lib/security/readJsonLimited";
import {
  checkPasscode,
  createToken,
  COOKIE_NAME,
  MAX_AGE,
} from "@/lib/security/auth";
import { rateLimit } from "@/lib/security/rateLimit";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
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
    body = await readJsonLimited(req, 4 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const passcode = (body as { passcode?: unknown })?.passcode;

  if (
    typeof passcode !== "string" ||
    passcode.length > 200 ||
    !checkPasscode(passcode)
  ) {
    console.warn("[JARVIS] failed login attempt");
    return NextResponse.json({ error: "Wrong passcode" }, { status: 401 });
  }

  const email = process.env.JARVIS_SUPABASE_EMAIL;
  const password = process.env.JARVIS_SUPABASE_PASSWORD;

  if (!email || !password) {
    return NextResponse.json(
      { error: "Supabase login is not configured" },
      { status: 503 }
    );
  }

  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      console.error("[JARVIS] Supabase authentication failed");
      return NextResponse.json(
        { error: "Supabase authentication failed" },
        { status: 503 }
      );
    }

    const res = NextResponse.json({ ok: true }, { headers: {"Cache-Control": "private, no-store"} });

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
    return NextResponse.json(
      { error: "Server login setup failed" },
      { status: 500 }
    );
  }
}
