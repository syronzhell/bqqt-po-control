import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { demoSnapshot } from "@/lib/demo-data";
import { callAppsScript } from "@/lib/apps-script";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  }
  if (Number(request.headers.get("content-length") || 0) > 256_000) {
    return NextResponse.json({ ok: false, message: "Data yang dikirim terlalu besar." }, { status: 413 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "snapshot").slice(0, 80);
  const endpoint = process.env.APPS_SCRIPT_URL;
  const sharedSecret = process.env.APPS_SCRIPT_SECRET;

  if (!endpoint || !sharedSecret) {
    if (action === "snapshot") {
      return NextResponse.json(demoSnapshot, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({
      ok: true,
      demo: true,
      message: "Aksi disimulasikan. Hubungkan Apps Script untuk menulis ke Google Sheet.",
      payload: body.payload || {},
    });
  }

  try {
    const data = await callAppsScript(action, body.payload || {});
    return NextResponse.json(data, {
      status: data.ok === false ? 400 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({
      ok: false,
      message: timedOut ? "Google terlalu lama merespons." : "Dashboard gagal terhubung ke Apps Script.",
      detail: error instanceof Error ? error.message : "Unknown error",
    }, { status: timedOut ? 504 : 502 });
  }
}
