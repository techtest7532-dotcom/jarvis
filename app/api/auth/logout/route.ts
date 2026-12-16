import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { COOKIE_NAME } from "@/lib/security/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  let logoutError = false;

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      logoutError = true;
      console.error("[JARVIS] Supabase logout failed");
    }
  } catch {
    logoutError = true;
    console.error("[JARVIS] Logout setup failed");
  }

  const response = NextResponse.json(
    { ok: !logoutError },
    {
      status: logoutError ? 500 : 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return response;
}
