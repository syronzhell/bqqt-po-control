import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";

type RemoteFile = { orderId: string; buyer: string; name: string; mimeType: string; base64: string };

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "file";
}

async function loadFiles(kind: "label" | "proof", orderIds: string[], batch: number) {
  const data = await callAppsScript("orderFiles", { kind, orderIds, batch });
  return (data.files || []) as RemoteFile[];
}

async function mergeLabels(files: RemoteFile[]) {
  const merged = await PDFDocument.create();
  for (const file of files) {
    if (!/pdf/i.test(file.mimeType) && !/\.pdf$/i.test(file.name)) continue;
    const source = await PDFDocument.load(Buffer.from(file.base64, "base64"));
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  if (!merged.getPageCount()) throw new Error("File label yang ditemukan bukan PDF.");
  return Buffer.from(await merged.save());
}

export async function GET(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ message: "Sesi berakhir. Login lagi." }, { status: 401 });
  const url = new URL(request.url);
  const orderId = url.searchParams.get("orderId") || "";
  const kind = url.searchParams.get("kind") === "label" ? "label" : "proof";
  const batch = Number(url.searchParams.get("batch") || 4);
  const download = url.searchParams.get("download") === "1";
  try {
    const files = await loadFiles(kind, [orderId], batch);
    const file = files[0];
    if (!file) throw new Error("File tidak ditemukan.");
    const bytes = Buffer.from(file.base64, "base64");
    const filename = safeName(`${kind}-${file.buyer || file.orderId}-${file.name}`);
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "File gagal dibuka." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ message: "Sesi berakhir. Login lagi." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const orderIds = Array.isArray(body.orderIds) ? body.orderIds.map(String).slice(0, 60) : [];
  const batch = Number(body.batch || 4);
  try {
    const files = await loadFiles("label", orderIds, batch);
    const pdf = await mergeLabels(files);
    return new NextResponse(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="BQQT-label-batch-${batch}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "PDF label gagal dibuat." }, { status: 400 });
  }
}
