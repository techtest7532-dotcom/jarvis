import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    time: new Date().toISOString(),
    aiConfigured: Boolean(process.env.GROQ_API_KEY),
  });
}
