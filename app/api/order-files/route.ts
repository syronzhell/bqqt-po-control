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
  const ink = rgb(0, 0, 0);
  const paper = rgb(1, 1, 1);
  const margin = 9;
  const tableWidth = width - margin * 2;
  const labelWidth = 48;
  let y = height - 11;

  const drawLines = (lines: string[], x: number, top: number, size: number, strong = false, leading = size + 1.7, maxWidth?: number) => {
    lines.forEach((line, index) => page.drawText(labelText(line), { x, y: top - size - index * leading, size, font: strong ? bold : regular, color: ink, maxWidth }));
  };
  const fit = (value: string, maxChars: number, limit: number) => wrapLabel(value, maxChars).slice(0, limit);
  const drawInfoRow = (label: string, value: string, rowHeight: number, options: { size?: number; strong?: boolean; maxChars?: number; lines?: number } = {}) => {
    const top = y;
    page.drawRectangle({ x: margin, y: top - rowHeight, width: tableWidth, height: rowHeight, borderColor: ink, borderWidth: 0.75 });
    page.drawLine({ start: { x: margin + labelWidth, y: top }, end: { x: margin + labelWidth, y: top - rowHeight }, thickness: 0.75, color: ink });
    drawLines([label], margin + 4, top - 3, 5.3, true, 7, labelWidth - 8);
    drawLines(fit(value || "-", options.maxChars || 33, options.lines || 1), margin + labelWidth + 4, top - 2, options.size || 7.5, options.strong, (options.size || 7.5) + 1.6, tableWidth - labelWidth - 8);
    y -= rowHeight;
  };

  // Pure monochrome header for direct thermal printing.
  page.drawText("BQQT SHIPPING", { x: margin, y: y - 7, size: 7.4, font: bold, color: ink });
  const reference = labelText(`BATCH ${order.batch} / ${order.id}`).slice(0, 39);
  const referenceWidth = regular.widthOfTextAtSize(reference, 4.7);
  page.drawText(reference, { x: Math.max(margin + 76, width - margin - referenceWidth), y: y - 6.5, size: 4.7, font: regular, color: ink });
  y -= 13;

  drawInfoRow("NAME", order.name || "BUYER", 21, { size: 11.5, strong: true, maxChars: 25 });
  drawInfoRow("NUMBER", order.phone || "-", 17, { size: 8.5, strong: true, maxChars: 29 });
  drawInfoRow("EMAIL", order.email || "-", 17, { size: 6.6, maxChars: 39 });
  const address = [order.address || "ALAMAT BELUM DIISI", order.country || ""].filter(Boolean).join(", ");
  drawInfoRow("ADDRESS", address, 43, { size: 7.2, maxChars: 39, lines: 4 });

  y -= 13;
  const itemCount = (order.items || []).reduce((sum, item) => sum + Number(item.qty || 0), 0);
  page.drawText(`ORDER ITEMS / ${itemCount} PCS`, { x: margin, y, size: 6.2, font: bold, color: ink });
  y -= 8;

  const articleWidth = 137;
  const sizeWidth = 43;
  const qtyWidth = tableWidth - articleWidth - sizeWidth;
  const headerHeight = 14;
  page.drawRectangle({ x: margin, y: y - headerHeight, width: tableWidth, height: headerHeight, color: ink, borderColor: ink, borderWidth: 0.75 });
  page.drawText("ARTICLE", { x: margin + 4, y: y - 9.5, size: 5.3, font: bold, color: paper });
  page.drawText("SIZE", { x: margin + articleWidth + 13, y: y - 9.5, size: 5.3, font: bold, color: paper });
  page.drawText("QTY", { x: margin + articleWidth + sizeWidth + 5, y: y - 9.5, size: 5.3, font: bold, color: paper });
  y -= headerHeight;

  const visibleItems = (order.items || []).slice(0, 5);
  for (const item of visibleItems) {
    const articleLines = fit(`${item.article}${item.stockType === "READY_STOCK" ? " [READY]" : ""}`, 31, 2);
    const rowHeight = Math.max(22, articleLines.length * 8 + 7);
    page.drawRectangle({ x: margin, y: y - rowHeight, width: tableWidth, height: rowHeight, borderColor: ink, borderWidth: 0.75 });
    page.drawLine({ start: { x: margin + articleWidth, y }, end: { x: margin + articleWidth, y: y - rowHeight }, thickness: 0.75, color: ink });
    page.drawLine({ start: { x: margin + articleWidth + sizeWidth, y }, end: { x: margin + articleWidth + sizeWidth, y: y - rowHeight }, thickness: 0.75, color: ink });
    drawLines(articleLines, margin + 4, y - 3, 6.5, false, 8, articleWidth - 8);
    const size = labelText(item.size || "-").slice(0, 12);
    const sizeTextWidth = bold.widthOfTextAtSize(size, 6.7);
    page.drawText(size, { x: margin + articleWidth + Math.max(3, (sizeWidth - sizeTextWidth) / 2), y: y - rowHeight / 2 - 2.4, size: 6.7, font: bold, color: ink, maxWidth: sizeWidth - 6 });
    const quantity = String(Number(item.qty || 0));
    const quantityWidth = bold.widthOfTextAtSize(quantity, 7.2);
    page.drawText(quantity, { x: margin + articleWidth + sizeWidth + (qtyWidth - quantityWidth) / 2, y: y - rowHeight / 2 - 2.5, size: 7.2, font: bold, color: ink });
    y -= rowHeight;
  }
  if (!visibleItems.length) {
    page.drawRectangle({ x: margin, y: y - 22, width: tableWidth, height: 22, borderColor: ink, borderWidth: 0.75 });
    page.drawText("ITEM BELUM DIISI", { x: margin + 4, y: y - 14, size: 6.5, font: bold, color: ink });
    y -= 22;
  }
  if ((order.items || []).length > visibleItems.length) {
    page.drawText(`+ ${(order.items || []).length - visibleItems.length} ITEM LAINNYA`, { x: margin + 4, y: y - 10, size: 5.8, font: bold, color: ink });
    y -= 14;
  }

  if (order.shipmentNote && y > 42) {
    y -= 8;
    const noteLines = fit(order.shipmentNote, 46, 2);
    page.drawRectangle({ x: margin, y: y - 27, width: tableWidth, height: 27, borderColor: ink, borderWidth: 0.75 });
    page.drawText("NOTE", { x: margin + 4, y: y - 9, size: 5.3, font: bold, color: ink });
    drawLines(noteLines, margin + 31, y - 2.5, 6.4, true, 7.8, tableWidth - 36);
  }

  const shippingStatus = order.shippingPaid ? "ONGKIR: SUDAH DIBAYAR" : "ONGKIR: BELUM DICENTANG";
  page.drawLine({ start: { x: margin, y: 22 }, end: { x: width - margin, y: 22 }, thickness: 0.75, color: ink });
  page.drawText(shippingStatus, { x: margin, y: 11.5, size: 6.4, font: bold, color: ink });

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
