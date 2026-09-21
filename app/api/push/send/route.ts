import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import webpush from "web-push";
import { callAppsScript } from "@/lib/apps-script";

export const runtime = "nodejs";

type StoredSubscription = { id: string; subscription: webpush.PushSubscription };

function secretMatches(received: string) {
  const expected = process.env.APPS_SCRIPT_SECRET || "";
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return Boolean(expected) && left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (!secretMatches(String(body.secret || ""))) return NextResponse.json({ ok: false, message: "Akses ditolak." }, { status: 401 });
  try {
    const state = await callAppsScript("pushDeliveryState");
    if (!state.publicKey || !state.privateKey || !state.subscriptions?.length) return NextResponse.json({ ok: true, sent: 0, message: "Belum ada perangkat notifikasi aktif." });
    webpush.setVapidDetails(new URL(request.url).origin, state.publicKey, state.privateKey);
    const event = body.event || {};
    const isTest = event.type === "TEST";
    const payload = JSON.stringify({
      title: isTest ? "BQQT PO — Notifikasi aktif" : "BQQT PO — Order baru",
      body: isTest ? "Perangkat ini siap menerima notifikasi order." : `Order baru masuk ke Batch ${Number(event.batch || 4)}. Tap untuk memeriksa.`,
      url: isTest ? "/" : "/?open=orders",
      tag: `bqqt-order-${event.orderId || Date.now()}`,
      badge: isTest ? 0 : 1,
    });
    const expired: string[] = [];
    let sent = 0;
    await Promise.all((state.subscriptions as StoredSubscription[]).map(async (item) => {
      try { await webpush.sendNotification(item.subscription, payload, { TTL: 86400, urgency: "high" }); sent += 1; }
      catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) expired.push(item.id);
      }
    }));
    if (expired.length) await callAppsScript("disablePushSubscriptions", { ids: expired });
    return NextResponse.json({ ok: true, sent, expired: expired.length });
  } catch (error) {
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Push gagal dikirim." }, { status: 500 });
  }
}
