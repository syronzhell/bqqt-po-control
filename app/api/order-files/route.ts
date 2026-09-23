import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";

type RemoteFile = { orderId: string; buyer: string; name: string; mimeType: string; base64: string };
type LabelOrder = {
  id: string;
  batch: number;
  name: string;
  email?: string;
  phone?: string;
  country?: string;
  address?: string;
  shipmentNote?: string;
  shippingPaid?: boolean;
  items?: Array<{ article: string; size: string; qty: number; stockType?: string }>;
};
type OrderFileData = { files: RemoteFile[]; orders: LabelOrder[] };

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "file";
}

async function loadFiles(kind: "label" | "proof", orderIds: string[], batch: number): Promise<OrderFileData> {
  const data = await callAppsScript("orderFiles", { kind, orderIds, batch });
  return { files: (data.files || []) as RemoteFile[], orders: (data.orders || []) as LabelOrder[] };
}

function labelText(value: unknown) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapLabel(value: string, max: number) {
  const words = labelText(value).split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= max || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["-"];
}

async function generatedLabel(order: LabelOrder): Promise<RemoteFile> {
  const width = 226.77; // 80 mm
  const height = 340.16; // 120 mm
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([width, height]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 14;
  let y = height - 18;
  const text = (value: string, size = 8, strong = false, gap = 3) => {
    page.drawText(labelText(value), { x: margin, y, size, font: strong ? bold : regular, color: rgb(0.04, 0.04, 0.04), maxWidth: width - margin * 2 });
    y -= size + gap;
  };
  const line = (gap = 8) => {
    y -= 3;
    page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.8, color: rgb(0.12, 0.12, 0.12) });
    y -= gap;
  };

  page.drawRectangle({ x: 0, y: height - 34, width, height: 34, color: rgb(0.91, 1, 0) });
  text("BQQT SHIPPING", 13, true, 4);
  text(`BATCH ${order.batch} / ${order.id}`, 6.5, true, 9);
  line(8);
  text("SHIP TO", 6.5, true, 4);
  for (const row of wrapLabel(order.name || "Buyer", 34)) text(row, 13, true, 3);
  if (order.phone) text(order.phone, 8.5, true, 3);
  if (order.email) text(order.email, 7, false, 5);
  for (const row of wrapLabel(order.address || "ALAMAT BELUM DIISI", 42).slice(0, 5)) text(row, 8.5, false, 3);
  if (order.country) text(order.country.toUpperCase(), 9, true, 5);
  line(7);
  text(`ITEMS / ${(order.items || []).reduce((sum, item) => sum + Number(item.qty || 0), 0)} PCS`, 6.5, true, 4);
  for (const item of (order.items || []).slice(0, 6)) {
    for (const row of wrapLabel(`${item.qty}x ${item.article} / ${item.size || "-"}${item.stockType === "READY_STOCK" ? " / READY" : ""}`, 46).slice(0, 2)) text(row, 7.2, false, 2.5);
  }
  if ((order.items || []).length > 6) text(`+ ${(order.items || []).length - 6} item lainnya`, 7, true, 3);
  if (order.shipmentNote) {
    line(6);
    text("NOTE", 6.5, true, 3);
    for (const row of wrapLabel(order.shipmentNote, 46).slice(0, 3)) text(row, 7.2, true, 2.5);
  }
  page.drawText(order.shippingPaid ? "ONGKIR: SUDAH DIBAYAR" : "ONGKIR: BELUM DICENTANG", { x: margin, y: 10, size: 6.5, font: bold, color: order.shippingPaid ? rgb(0.05, 0.35, 0.12) : rgb(0.55, 0.2, 0.05) });

  return {
    orderId: order.id,
    buyer: order.name,
    name: `label-${safeName(order.name || order.id)}.pdf`,
    mimeType: "application/pdf",
    base64: Buffer.from(await pdf.save()).toString("base64"),
  };
}

async function completeLabels(data: OrderFileData, orderIds: string[]) {
  const fileByOrder = new Map(data.files.map((file) => [file.orderId, file]));
  const orderById = new Map(data.orders.map((order) => [order.id, order]));
  const output: RemoteFile[] = [];
  for (const id of orderIds) {
    const existing = fileByOrder.get(id);
    if (existing && (/pdf/i.test(existing.mimeType) || /\.pdf$/i.test(existing.name))) { output.push(existing); continue; }
    const order = orderById.get(id);
    if (order) output.push(await generatedLabel(order));
  }
  if (!output.length) throw new Error("Label tidak dapat dibuat. Periksa data buyer dan alamat.");
  return output;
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
    const data = await loadFiles(kind, [orderId], batch);
    const files = kind === "label" ? await completeLabels(data, [orderId]) : data.files;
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
    const data = await loadFiles("label", orderIds, batch);
    const files = await completeLabels(data, orderIds);
    const pdf = await mergeLabels(files);
    return new NextResponse(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="BQQT-label-terpilih.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "PDF label gagal dibuat." }, { status: 400 });
  }
}
