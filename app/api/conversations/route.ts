import { NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/security/requireSameOrigin";
import { requireUser } from "@/lib/supabase/require-user";

export async function GET(req: Request) {
  try {
    const auth = await requireUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await auth.supabase
      .from("conversations")
      .select("id,title,created_at,updated_at")
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    return NextResponse.json({ conversations: data }, { headers: {"Cache-Control": "private, no-store"} });
  } catch {
    return NextResponse.json(
      { error: "Could not load conversations" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  if (!requireSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const auth = await requireUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await auth.supabase
      .from("conversations")
      .insert({ user_id: auth.user.id, title: "New Chat" })
      .select("id,title,created_at,updated_at")
      .single();

    if (error) throw error;

    return NextResponse.json({ conversation: data }, { status: 201, headers: {"Cache-Control": "private, no-store"} });
  } catch {
    return NextResponse.json(
      { error: "Could not create conversation" },
      { status: 500 }
    );
  }
}
