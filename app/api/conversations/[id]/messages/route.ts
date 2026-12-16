import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/require-user";

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  try {
    const auth = await requireUser(req);
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from("messages")
      .select("id,role,content,created_at")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(200);

    if (error) throw error;
    return NextResponse.json({ messages: data }, { headers: {"Cache-Control": "private, no-store"} });
  } catch {
    return NextResponse.json({ error: "Could not load messages" }, { status: 500 });
  }
}
