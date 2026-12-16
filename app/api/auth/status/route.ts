import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/security/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(req: Request) {
  if (!isAuthed(req)) {
    return NextResponse.json({ authed: false }, { headers: {"Cache-Control": "private, no-store"} });
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();

    return NextResponse.json({
      authed: !error && Boolean(data.user),
    }, { headers: {"Cache-Control": "private, no-store"} });
  } catch {
    return NextResponse.json({ authed: false }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
