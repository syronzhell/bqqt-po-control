import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!body.subscription?.endpoint || !body.subscription?.keys?.p256dh || !body.subscription?.keys?.auth) {
    return NextResponse.json({ ok: false, message: "Subscription browser tidak lengkap." }, { status: 400 });
  }
  try {
    return NextResponse.json(await callAppsScript("savePushSubscription", {
      subscription: body.subscription,
      userAgent: String(body.userAgent || "").slice(0, 400),
    }));
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Perangkat gagal didaftarkan." }, { status: 400 });
  }
}
