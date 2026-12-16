import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/security/auth";

export async function GET(req: Request) {
  return NextResponse.json({ authed: isAuthed(req) });
}
