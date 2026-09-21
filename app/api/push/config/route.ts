import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";

export async function GET() {
  if (!(await isAuthenticated())) return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  try {
    return NextResponse.json(await callAppsScript("getPushConfig"));
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Konfigurasi notifikasi gagal dibaca." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try {
    return NextResponse.json(await callAppsScript("savePushConfig", {
      publicKey: String(body.publicKey || ""),
      privateKey: String(body.privateKey || ""),
      webhookUrl: new URL("/api/push/send", request.url).href,
    }));
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Notifikasi gagal disiapkan." }, { status: 400 });
  }
}
