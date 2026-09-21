import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { demoSnapshot } from "@/lib/demo-data";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "snapshot");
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
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, payload: body.payload || {}, secret: sharedSecret }),
      redirect: "follow",
      cache: "no-store",
    });
    const text = await response.text();
    const data = JSON.parse(text);
    return NextResponse.json(data, {
      status: data.ok === false ? 400 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      message: "Dashboard gagal terhubung ke Apps Script.",
      detail: error instanceof Error ? error.message : "Unknown error",
    }, { status: 502 });
  }
}
