import { NextResponse } from "next/server";
import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";
import type { FinanceTransaction, Order, RecapItem, Snapshot } from "@/lib/types";

export const runtime = "nodejs";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;

function safeText(value: unknown) {
  return String(value ?? "")
    .replace(/[–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/→/g, "->")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "");
}

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "report";
}

function idr(value: number) {
  return `Rp ${Math.round(Number(value || 0)).toLocaleString("id-ID")}`;
}

function usd(value: number) {
  return `$${Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dateKey(value: string) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const local = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (local) return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = safeText(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

async function writer(title: string, subtitle: string) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage;
  let y = 0;

  function addPage() {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 22, width: PAGE_WIDTH, height: 22, color: rgb(0.91, 1, 0) });
    page.drawText("BQQT PO CONTROL", { x: MARGIN, y: PAGE_HEIGHT - 16, size: 8, font: bold, color: rgb(0.05, 0.05, 0.05) });
    y = PAGE_HEIGHT - 54;
  }

  function ensure(height: number) {
    if (y - height < 42) addPage();
  }

  function text(value: string, options: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {}) {
    const size = options.size || 9;
    const activeFont = options.bold ? bold : regular;
    const indent = options.indent || 0;
    const lines = wrap(value, activeFont, size, PAGE_WIDTH - MARGIN * 2 - indent);
    const lineHeight = size + 3;
    ensure(lines.length * lineHeight + (options.gap || 0));
    for (const line of lines) {
      page.drawText(line, { x: MARGIN + indent, y, size, font: activeFont, color: options.color || rgb(0.08, 0.08, 0.08) });
      y -= lineHeight;
    }
    y -= options.gap || 0;
  }

  function rule() {
    ensure(12);
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 0.6, color: rgb(0.82, 0.82, 0.79) });
    y -= 12;
  }

  function section(value: string) {
    ensure(30);
    y -= 5;
    page.drawRectangle({ x: MARGIN, y: y - 4, width: PAGE_WIDTH - MARGIN * 2, height: 22, color: rgb(0.94, 0.94, 0.92) });
    page.drawText(safeText(value).toUpperCase(), { x: MARGIN + 8, y: y + 3, size: 9, font: bold, color: rgb(0.08, 0.08, 0.08) });
    y -= 31;
  }

  addPage();
  text(title, { size: 21, bold: true, gap: 3 });
  text(subtitle, { size: 9, color: rgb(0.38, 0.38, 0.38), gap: 8 });
  rule();
  return { pdf, regular, bold, text, rule, section, ensure, get page() { return page; }, get y() { return y; }, set y(value: number) { y = value; } };
}

async function orderReport(snapshot: Snapshot) {
  const orders = snapshot.orders || [];
  const itemCount = orders.reduce((sum, order) => sum + order.items.reduce((qty, item) => qty + Number(item.qty || 0), 0), 0);
  const readyCount = orders.reduce((sum, order) => sum + order.items.filter((item) => item.stockType === "READY_STOCK").reduce((qty, item) => qty + Number(item.qty || 0), 0), 0);
  const out = await writer(`ORDER RECAP - BATCH ${snapshot.activeBatch}`, `${orders.length} order | ${itemCount} item | ${readyCount} ready stock | Dibuat ${new Date().toLocaleString("id-ID")}`);

  out.section("Rekap produksi PO");
  if (!snapshot.recap?.length) out.text("Belum ada item PO pada batch ini.");
  for (const item of (snapshot.recap || []) as RecapItem[]) {
    out.text(`${item.article} | M ${item.M || 0} | L ${item.L || 0} | XL ${item.XL || 0} | XXL ${item.XXL || 0} | XXXL ${item.XXXL || 0} | Other ${item.OTHER || 0} | Total ${item.total}`, { size: 8.5 });
  }

  out.section("Detail order dan data koreksi");
  orders.forEach((order: Order, index: number) => {
    const flags = [order.source, order.hasOverride ? "KOREKSI CMS" : "", order.legacyLocked ? "SUMBER LAMA" : ""].filter(Boolean).join(" / ");
    out.ensure(52);
    out.text(`${index + 1}. ${order.name} | ${order.country || "-"} | Qty ${order.qty || 0}`, { bold: true, size: 10 });
    out.text(`${flags} | ${order.id}`, { size: 7.5, color: rgb(0.43, 0.43, 0.43), gap: 2 });
    out.text(`Kontak: ${order.email || "-"}${order.phone ? ` | ${order.phone}` : ""}`, { size: 8, indent: 8 });
    if (order.address) out.text(`Alamat: ${order.address}`, { size: 8, indent: 8 });
    order.items.forEach((item) => out.text(`- ${item.qty}x ${item.article} | Size ${item.size || "-"} | ${item.stockType === "READY_STOCK" ? "READY STOCK" : "PO"}`, { size: 8, indent: 8 }));
    if (order.shipmentNote) out.text(`Note shipment: ${order.shipmentNote}`, { size: 8, bold: true, indent: 8 });
    if (order.note) out.text(`Note order: ${order.note}`, { size: 8, indent: 8 });
    out.text(`File: Bukti TF ${order.proofUrl ? "ADA" : "-"} | Label ${order.labelUrl ? "ADA" : "-"}`, { size: 7.5, color: rgb(0.43, 0.43, 0.43), indent: 8 });
    out.rule();
  });
  return out.pdf.save();
}

async function financeReport(snapshot: Snapshot, batch: string, from: string, to: string) {
  const all = snapshot.financeAll?.transactions || snapshot.finance?.transactions || [];
  const transactions = all.filter((item) => {
    const batchMatch = batch === "ALL" || Number(item.batch) === Number(batch);
    const key = dateKey(item.date);
    return batchMatch && (!from || key >= from) && (!to || key <= to);
  });
  const totals = transactions.reduce((sum, item) => ({
    idrIn: sum.idrIn + Number(item.idrIn || 0), idrOut: sum.idrOut + Number(item.idrOut || 0),
    usdGross: sum.usdGross + Number(item.usdGross || 0), fee: sum.fee + Number(item.fee || 0), usdOut: sum.usdOut + Number(item.usdOut || 0),
  }), { idrIn: 0, idrOut: 0, usdGross: 0, fee: 0, usdOut: 0 });
  const period = `${from || "awal"} s/d ${to || "terbaru"}`;
  const batchLabel = batch === "ALL" ? "SEMUA BATCH" : Number(batch) === 0 ? "HISTORIS 1-3" : `BATCH ${batch}`;
  const out = await writer(`FINANCE RECAP - ${batchLabel}`, `Periode ${period} | ${transactions.length} transaksi | Dibuat ${new Date().toLocaleString("id-ID")}`);

  out.section("Ringkasan periode");
  out.text(`IDR masuk: ${idr(totals.idrIn)} | IDR keluar: ${idr(totals.idrOut)} | Saldo periode: ${idr(totals.idrIn - totals.idrOut)}`, { bold: true });
  out.text(`USD bruto: ${usd(totals.usdGross)} | Fee: ${usd(totals.fee)} | USD keluar: ${usd(totals.usdOut)} | Saldo periode: ${usd(totals.usdGross - totals.fee - totals.usdOut)}`, { bold: true });

  out.section("Ledger untuk pengecekan dan koreksi");
  if (!transactions.length) out.text("Tidak ada transaksi pada periode ini.");
  transactions.forEach((item: FinanceTransaction, index: number) => {
    const source = item.legacyLocked ? "IMPORT LAMA" : "CMS";
    out.ensure(48);
    out.text(`${index + 1}. ${item.date} | ${item.label} | ${item.type}`, { bold: true, size: 9.5 });
    out.text(`${source} | Batch ${Number(item.batch) === 0 ? "1-3" : item.batch} | ${item.currency} | ${item.paymentMethod || "Manual"} | ${item.status || "-"}`, { size: 7.5, color: rgb(0.43, 0.43, 0.43) });
    out.text(`IDR +${idr(item.idrIn)} / -${idr(item.idrOut)} | USD bruto ${usd(item.usdGross)} | fee ${usd(item.fee)} | keluar ${usd(item.usdOut)}`, { size: 8 });
    if (item.orderId) out.text(`Order: ${item.orderId}`, { size: 8, indent: 8 });
    if (item.note) out.text(`Catatan: ${item.note}`, { size: 8, indent: 8 });
    out.rule();
  });
  return out.pdf.save();
}

export async function GET(request: Request) {
  if (!(await isAuthenticated())) return NextResponse.json({ message: "Sesi berakhir. Login lagi." }, { status: 401 });
  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "finance" ? "finance" : "orders";
  const batch = url.searchParams.get("batch") || "ALL";
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) || (from && to && from > to)) {
    return NextResponse.json({ message: "Periode tanggal tidak valid." }, { status: 400 });
  }
  try {
    const snapshot = await callAppsScript("snapshot") as Snapshot;
    const bytes = type === "finance" ? await financeReport(snapshot, batch, from, to) : await orderReport(snapshot);
    const period = type === "finance" ? `-${from || "awal"}-${to || "terbaru"}` : `-batch-${snapshot.activeBatch}`;
    const filename = safeFilename(`BQQT-${type}-recap${period}.pdf`);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Report PDF gagal dibuat." }, { status: 400 });
  }
}
