import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";

export const runtime = "nodejs";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ ok: false, message: "Sesi berakhir. Login lagi." }, { status: 401 });
  }
  if (Number(request.headers.get("content-length") || 0) > 2_500_000) {
    return NextResponse.json({ ok: false, message: "Foto terlalu besar setelah dikompres." }, { status: 413 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const batchNo = Number(form?.get("batchNo") || 0);
  const productCode = String(form?.get("productCode") || "").trim().slice(0, 80);
  if (!(file instanceof File) || !batchNo || batchNo < 5 || !productCode) {
    return NextResponse.json({ ok: false, message: "Foto, nomor batch, dan code artikel wajib diisi." }, { status: 400 });
  }
  if (!allowedTypes.has(file.type) || file.size > 2_000_000) {
    return NextResponse.json({ ok: false, message: "Gunakan foto JPG, PNG, atau WebP maksimal 2 MB." }, { status: 415 });
  }

  if (!process.env.APPS_SCRIPT_URL || !process.env.APPS_SCRIPT_SECRET) {
    return NextResponse.json({ ok: true, demo: true, imageFileId: "", imageUrl: "" });
  }

  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const result = await callAppsScript("uploadProductImage", {
      batchNo,
      productCode,
      fileName: `${productCode.replace(/[^a-z0-9._-]+/gi, "-") || "artikel"}.jpg`,
      mimeType: file.type,
      base64,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({
      ok: false,
      message: timedOut ? "Google terlalu lama menerima foto." : "Foto gagal disimpan ke Google Drive.",
      detail: error instanceof Error ? error.message : "Unknown error",
    }, { status: timedOut ? 504 : 502 });
  }
}
