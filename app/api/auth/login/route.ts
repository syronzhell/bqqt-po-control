import { NextResponse } from "next/server";
import { createSession, credentialsValid } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username || "");
  const password = String(body.password || "");

  if (!credentialsValid(username, password)) {
    return NextResponse.json({ ok: false, message: "Username atau password salah." }, { status: 401 });
  }

  await createSession();
  return NextResponse.json({ ok: true });
}
