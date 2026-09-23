import { NextResponse } from "next/server";
import { createSession, credentialsValid } from "@/lib/auth";

type Attempt = { failures: number; firstAt: number; blockedUntil: number };
const attempts = new Map<string, Attempt>();
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

function clientKey(request: Request) {
  return (request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown").split(",")[0].trim().slice(0, 80);
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") || 0) > 4096) {
    return NextResponse.json({ ok: false, message: "Request tidak valid." }, { status: 413 });
  }
  const key = clientKey(request);
  const now = Date.now();
  const previous = attempts.get(key);
  if (previous?.blockedUntil && previous.blockedUntil > now) {
    const retry = Math.ceil((previous.blockedUntil - now) / 1000);
    return NextResponse.json({ ok: false, message: "Terlalu banyak percobaan. Tunggu 15 menit." }, { status: 429, headers: { "Retry-After": String(retry) } });
  }
  const body = await request.json().catch(() => ({}));
  const username = String(body.username || "").slice(0, 120);
  const password = String(body.password || "").slice(0, 300);

  if (!credentialsValid(username, password)) {
    const current = !previous || now - previous.firstAt > WINDOW_MS ? { failures: 1, firstAt: now, blockedUntil: 0 } : { ...previous, failures: previous.failures + 1 };
    if (current.failures >= MAX_FAILURES) current.blockedUntil = now + BLOCK_MS;
    attempts.set(key, current);
    return NextResponse.json({ ok: false, message: "Username atau password salah." }, { status: 401 });
  }

  attempts.delete(key);
  await createSession();
  return NextResponse.json({ ok: true });
}
