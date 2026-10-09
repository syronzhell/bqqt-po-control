import { NextResponse } from "next/server";
import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { isAuthenticated } from "@/lib/auth";
import { callAppsScript } from "@/lib/apps-script";
import type { FinanceTransaction, Order, Snapshot } from "@/lib/types";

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

function reportTimestamp() {
  return new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = safeText(text).split(/\s+/).filter(Boolean).flatMap((word) => {
    if (font.widthOfTextAtSize(word, size) <= width) return [word];
    const pieces: string[] = [];
    let piece = "";
    for (const char of word) {
      const next = piece + char;
      if (piece && font.widthOfTextAtSize(next, size) > width) { pieces.push(piece); piece = char; }
      else piece = next;
    }
    if (piece) pieces.push(piece);
    return pieces;
  });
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
    if (y - height < 42) { addPage(); return true; }
    return false;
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

type ProductionRecap = { code: string; article: string; kind: string; color: string; M: number; L: number; XL: number; XXL: number; XXXL: number; OTHER: number; total: number };

function orderBatchKey(order: Order) {
  return String(order.batchGroup || order.batch || "").trim();
}

function normalizeSize(value: string) {
  const size = safeText(value).trim().toUpperCase();
  if (size === "M" || size === "L" || size === "XL" || size === "XXL" || size === "XXXL") return size;
  return "OTHER";
}

function articleLabel(value: string) {
  return safeText(value || "Artikel tanpa nama")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim() || "Artikel tanpa nama";
}

const ARTICLE_KINDS = [
  { pattern: /^(?:tee|t\s*-?\s*shirt|shirt)$/i, label: "Tee" },
  { pattern: /^(?:longsleeve|long\s+sleeve)$/i, label: "Longsleeve" },
  { pattern: /^hoodie$/i, label: "Hoodie" },
  { pattern: /^(?:crewneck|sweatshirt)$/i, label: "Crewneck" },
  { pattern: /^(?:jacket|jaket)$/i, label: "Jacket" },
  { pattern: /^(?:hat|cap|snapback)$/i, label: "Hat" },
  { pattern: /^(?:totebag|tote\s+bag)$/i, label: "Totebag" },
  { pattern: /^(?:shorts|pants)$/i, label: "Bottom" },
] as const;

function canonicalArticleKind(value: string) {
  const clean = safeText(value).trim();
  return ARTICLE_KINDS.find((kind) => kind.pattern.test(clean))?.label || "";
}

function articleParts(value: string) {
  const original = articleLabel(value);
  const codeMatch = original.match(/\bBQQT[\s_-]*0*(\d+)\b/i);
  const code = codeMatch ? `BQQT ${codeMatch[1].padStart(3, "0")}` : "-";
  const withoutPrice = original
    .replace(/\(\s*(?:pre\s*-\s*order|ready\s*stock)\s*\)/gi, " ")
    .replace(/\bRp\.?\s*[\d.,]+/gi, " ")
    .replace(/\$\s*[\d.,]+|[\d.,]+\s*\$/g, " ")
    .replace(codeMatch?.[0] || /^$/, " ");
  const segments = withoutPrice
    .split(/\s+-\s+/)
    .map((segment) => segment.replace(/^[/\s]+|[/\s]+$/g, "").trim())
    .filter(Boolean);
  const kindIndex = segments.findIndex((segment) => Boolean(canonicalArticleKind(segment)));
  const kind = kindIndex >= 0 ? canonicalArticleKind(segments[kindIndex]) : "-";
  const identitySegments = segments.filter((_, index) => index !== kindIndex);
  const color = identitySegments.length >= 2 ? identitySegments.at(-1) || "-" : "-";
  const articleSegments = color === "-" ? identitySegments : identitySegments.slice(0, -1);
  const article = articleSegments.join(" - ") || (code !== "-" ? "Artikel tanpa nama" : original);
  return { code, article, kind, color };
}

function articleIdentity(value: string) {
  const parts = articleParts(value);
  return `${parts.code} ${parts.article} ${parts.kind} ${parts.color}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "artikel-tanpa-nama";
}

function recapForOrders(orders: Order[], stockType: "PO" | "READY_STOCK") {
  const grouped = new Map<string, ProductionRecap>();
  for (const order of orders) {
    for (const item of order.items || []) {
      const itemStockType = String(item.stockType || "PO").toUpperCase() === "READY_STOCK" ? "READY_STOCK" : "PO";
      if (itemStockType !== stockType) continue;
      const rawArticle = articleLabel(String(item.article || "Artikel tanpa nama"));
      const parts = articleParts(rawArticle);
      const identity = articleIdentity(rawArticle);
      const recap = grouped.get(identity) || { ...parts, M: 0, L: 0, XL: 0, XXL: 0, XXXL: 0, OTHER: 0, total: 0 };
      const qty = Math.max(0, Number(item.qty || 0));
      recap[normalizeSize(item.size) as keyof Pick<ProductionRecap, "M" | "L" | "XL" | "XXL" | "XXXL" | "OTHER">] += qty;
      recap.total += qty;
      grouped.set(identity, recap);
    }
  }
  return Array.from(grouped.values()).sort((a, b) => b.total - a.total || a.article.localeCompare(b.article));
}

function drawProductionTable(out: Awaited<ReturnType<typeof writer>>, recap: ProductionRecap[], totalLabel = "TOTAL PRODUKSI") {
  const columns = [
    { label: "CODE", key: "code", width: 52, align: "left" },
    { label: "ARTIKEL", key: "article", width: 112, align: "left" },
    { label: "JENIS", key: "kind", width: 58, align: "left" },
    { label: "WARNA", key: "color", width: 65, align: "left" },
    { label: "M", key: "M", width: 24, align: "center" },
    { label: "L", key: "L", width: 24, align: "center" },
    { label: "XL", key: "XL", width: 27, align: "center" },
    { label: "XXL", key: "XXL", width: 30, align: "center" },
    { label: "XXXL", key: "XXXL", width: 33, align: "center" },
    { label: "OTHER", key: "OTHER", width: 42, align: "center" },
    { label: "TOTAL", key: "total", width: 42, align: "center" },
  ] as const;
  const left = MARGIN;
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const border = rgb(0.77, 0.77, 0.73);
  const drawHeader = () => {
    const height = 24;
    out.page.drawRectangle({ x: left, y: out.y - height, width: tableWidth, height, color: rgb(0.91, 1, 0), borderColor: rgb(0.08, 0.08, 0.08), borderWidth: 0.8 });
    let x = left;
    for (const column of columns) {
      if (x > left) out.page.drawLine({ start: { x, y: out.y }, end: { x, y: out.y - height }, thickness: 0.5, color: border });
      const textWidth = out.bold.widthOfTextAtSize(column.label, 7);
      const textX = column.align === "left" ? x + 7 : x + (column.width - textWidth) / 2;
      out.page.drawText(column.label, { x: textX, y: out.y - 15, size: 7, font: out.bold, color: rgb(0.05, 0.05, 0.05) });
      x += column.width;
    }
    out.y -= height;
  };
  const ensureRow = (height: number) => { if (out.ensure(height + 4)) drawHeader(); };
  drawHeader();
  recap.forEach((item, index) => {
    const textColumns = columns.slice(0, 4);
    const textLines = textColumns.map((column) => wrap(String(item[column.key]), column.key === "code" ? out.bold : out.regular, 7.2, column.width - 12).slice(0, 3));
    const height = Math.max(24, Math.max(...textLines.map((lines) => lines.length)) * 10 + 10);
    ensureRow(height);
    out.page.drawRectangle({ x: left, y: out.y - height, width: tableWidth, height, color: index % 2 ? rgb(0.975, 0.975, 0.965) : rgb(1, 1, 1), borderColor: border, borderWidth: 0.5 });
    let x = left;
    for (const [columnIndex, column] of columns.entries()) {
      if (x > left) out.page.drawLine({ start: { x, y: out.y }, end: { x, y: out.y - height }, thickness: 0.4, color: border });
      if (columnIndex < 4) {
        const font = column.key === "code" ? out.bold : out.regular;
        textLines[columnIndex].forEach((line, lineIndex) => out.page.drawText(line, { x: x + 6, y: out.y - 15 - lineIndex * 10, size: 7.2, font, color: rgb(0.08, 0.08, 0.08) }));
      } else {
        const value = String(item[column.key]);
        const font = column.key === "total" ? out.bold : out.regular;
        const width = font.widthOfTextAtSize(value, 7.5);
        out.page.drawText(value, { x: x + (column.width - width) / 2, y: out.y - height / 2 - 2.5, size: 7.5, font, color: rgb(0.08, 0.08, 0.08) });
      }
      x += column.width;
    }
    out.y -= height;
  });
  const totals = recap.reduce((sum, item) => ({ M: sum.M + item.M, L: sum.L + item.L, XL: sum.XL + item.XL, XXL: sum.XXL + item.XXL, XXXL: sum.XXXL + item.XXXL, OTHER: sum.OTHER + item.OTHER, total: sum.total + item.total }), { M: 0, L: 0, XL: 0, XXL: 0, XXXL: 0, OTHER: 0, total: 0 });
  ensureRow(26);
  out.page.drawRectangle({ x: left, y: out.y - 26, width: tableWidth, height: 26, color: rgb(0.08, 0.08, 0.08) });
  out.page.drawText(totalLabel, { x: left + 7, y: out.y - 17, size: 7.5, font: out.bold, color: rgb(1, 1, 1) });
  let x = left + columns.slice(0, 4).reduce((sum, column) => sum + column.width, 0);
  for (const column of columns.slice(4)) {
    const value = String(totals[column.key as keyof typeof totals]);
    const width = out.bold.widthOfTextAtSize(value, 7.5);
    out.page.drawText(value, { x: x + (column.width - width) / 2, y: out.y - 17, size: 7.5, font: out.bold, color: column.key === "total" ? rgb(0.91, 1, 0) : rgb(1, 1, 1) });
    x += column.width;
  }
  out.y -= 38;
}

async function orderReport(allOrders: Order[], batch: string) {
  const orders = batch === "ALL" ? allOrders : allOrders.filter((order) => orderBatchKey(order) === batch);
  const label = batch === "ALL" ? "SEMUA BATCH" : (orders[0]?.batchLabel || (batch === "3S" ? "Batch 3 Susulan" : `Batch ${batch}`));
  const poRecap = recapForOrders(orders, "PO");
  const readyRecap = recapForOrders(orders, "READY_STOCK");
  const poCount = poRecap.reduce((sum, item) => sum + item.total, 0);
  const readyCount = readyRecap.reduce((sum, item) => sum + item.total, 0);
  const out = await writer(`ORDER RECAP - ${label.toUpperCase()}`, `${orders.length} order | ${poCount} item PO | ${readyCount} ready stock | Dibuat ${reportTimestamp()}`);

  out.section("Rekap produksi PO");
  if (!poRecap.length) out.text("Belum ada item PO pada batch ini.", { gap: 10 });
  else drawProductionTable(out, poRecap);

  out.section("Rekap ready stock");
  if (!readyRecap.length) out.text("Belum ada item ready stock pada batch ini.", { gap: 10 });
  else drawProductionTable(out, readyRecap, "TOTAL READY STOCK");

  out.section("Detail order dan data koreksi");
  orders.forEach((order: Order, index: number) => {
    const flags = [order.source, order.hasOverride ? "KOREKSI CMS" : "", order.legacyLocked ? "SUMBER LAMA" : ""].filter(Boolean).join(" / ");
    out.ensure(52);
    out.text(`${index + 1}. ${order.name} | ${order.country || "-"} | Qty ${order.qty || 0}`, { bold: true, size: 10 });
    out.text(`${flags} | ${order.id}`, { size: 7.5, color: rgb(0.43, 0.43, 0.43), gap: 2 });
    out.text(`Kontak: ${order.email || "-"}${order.phone ? ` | ${order.phone}` : ""}`, { size: 8, indent: 8 });
    if (order.address) out.text(`Alamat: ${order.address}`, { size: 8, indent: 8 });
    order.items.forEach((item) => {
      const parts = articleParts(item.article);
      const itemLabel = [parts.code !== "-" ? parts.code : "", parts.article, parts.kind !== "-" ? parts.kind : "", parts.color !== "-" ? parts.color : ""].filter(Boolean).join(" | ");
      out.text(`- ${item.qty}x ${itemLabel} | Size ${item.size || "-"} | ${item.stockType === "READY_STOCK" ? "READY STOCK" : "PO"}`, { size: 8, indent: 8 });
    });
    if (order.shipmentNote) out.text(`Note shipment: ${order.shipmentNote}`, { size: 8, bold: true, indent: 8 });
    if (order.note) out.text(`Note order: ${order.note}`, { size: 8, indent: 8 });
    out.text(`File: Bukti TF ${order.proofUrl ? "ADA" : "-"} | Label ${order.labelUrl ? "ADA" : "-"}`, { size: 7.5, color: rgb(0.43, 0.43, 0.43), indent: 8 });
    out.rule();
  });
  return out.pdf.save();
}

type FinanceTotals = {
  idrIn: number;
  idrOut: number;
  usdGross: number;
  fee: number;
  usdOut: number;
  usdBalance: number;
  usdHeld: number;
  usdAvailable: number;
};

function drawFinanceCards(out: Awaited<ReturnType<typeof writer>>, totals: FinanceTotals, transactionCount: number) {
  const gap = 8;
  const cardWidth = (PAGE_WIDTH - MARGIN * 2 - gap * 2) / 3;
  const cardHeight = 58;
  const cards = [
    { label: "IDR MASUK", value: idr(totals.idrIn), tone: "acid" },
    { label: "IDR KELUAR", value: idr(totals.idrOut), tone: "paper" },
    { label: "SALDO KAS", value: idr(totals.idrIn - totals.idrOut), tone: "dark" },
    { label: "PAYPAL TOTAL", value: usd(totals.usdBalance), tone: "cyan" },
    { label: "PAYPAL DITAHAN", value: usd(totals.usdHeld), tone: "paper" },
    { label: "PAYPAL AVAILABLE", value: usd(totals.usdAvailable), tone: "dark" },
  ];
  out.ensure(cardHeight * 2 + gap + 8);
  const startY = out.y;
  cards.forEach((card, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const x = MARGIN + column * (cardWidth + gap);
    const top = startY - row * (cardHeight + gap);
    const background = card.tone === "acid" ? rgb(0.91, 1, 0) : card.tone === "cyan" ? rgb(0.08, 0.78, 0.9) : card.tone === "dark" ? rgb(0.07, 0.07, 0.07) : rgb(0.95, 0.95, 0.93);
    const foreground = card.tone === "dark" ? rgb(1, 1, 1) : rgb(0.05, 0.05, 0.05);
    out.page.drawRectangle({ x, y: top - cardHeight, width: cardWidth, height: cardHeight, color: background, borderColor: rgb(0.08, 0.08, 0.08), borderWidth: 0.65 });
    out.page.drawText(card.label, { x: x + 10, y: top - 17, size: 6.5, font: out.bold, color: foreground });
    const valueSize = card.value.length > 16 ? 11 : card.value.length > 12 ? 13 : 15;
    out.page.drawText(safeText(card.value), { x: x + 10, y: top - 40, size: valueSize, font: out.bold, color: foreground });
  });
  out.y = startY - cardHeight * 2 - gap - 8;
  out.text(`${transactionCount} transaksi pada periode terpilih`, { size: 7.5, color: rgb(0.42, 0.42, 0.4), gap: 5 });
}

function drawFinanceLedger(out: Awaited<ReturnType<typeof writer>>, transactions: FinanceTransaction[]) {
  const columns = [
    { label: "TANGGAL", width: 57 },
    { label: "BATCH", width: 36 },
    { label: "TRANSAKSI", width: 133 },
    { label: "KATEGORI", width: 77 },
    { label: "IDR MASUK", width: 64 },
    { label: "IDR KELUAR", width: 64 },
    { label: "USD G / F / K", width: 80 },
  ];
  const left = MARGIN;
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const border = rgb(0.76, 0.76, 0.72);

  function header() {
    const height = 24;
    out.page.drawRectangle({ x: left, y: out.y - height, width: tableWidth, height, color: rgb(0.08, 0.08, 0.08) });
    let x = left;
    columns.forEach((column) => {
      if (x > left) out.page.drawLine({ start: { x, y: out.y }, end: { x, y: out.y - height }, thickness: 0.45, color: rgb(0.35, 0.35, 0.35) });
      out.page.drawText(column.label, { x: x + 5, y: out.y - 15, size: 6.2, font: out.bold, color: rgb(1, 1, 1) });
      x += column.width;
    });
    out.y -= height;
  }

  function ensureRow(height: number) {
    if (out.ensure(height + 4)) header();
  }

  header();
  transactions.forEach((item, index) => {
    const labelLines = wrap(item.label || "-", out.bold, 7, columns[2].width - 10).slice(0, 3);
    const typeLines = wrap(item.type || "-", out.regular, 6.7, columns[3].width - 10).slice(0, 3);
    const rowHeight = Math.max(34, Math.max(labelLines.length, typeLines.length) * 9 + 12);
    ensureRow(rowHeight);
    out.page.drawRectangle({ x: left, y: out.y - rowHeight, width: tableWidth, height: rowHeight, color: index % 2 ? rgb(0.965, 0.965, 0.95) : rgb(1, 1, 1), borderColor: border, borderWidth: 0.4 });
    let x = left;
    columns.forEach((column, columnIndex) => {
      if (x > left) out.page.drawLine({ start: { x, y: out.y }, end: { x, y: out.y - rowHeight }, thickness: 0.35, color: border });
      if (columnIndex === 0) {
        out.page.drawText(safeText(dateKey(item.date) || item.date || "-"), { x: x + 5, y: out.y - 18, size: 6.6, font: out.regular, color: rgb(0.08, 0.08, 0.08) });
      } else if (columnIndex === 1) {
        const batch = Number(item.batch) === 0 ? "1-3" : String(item.batch || "-");
        out.page.drawText(batch, { x: x + 5, y: out.y - 18, size: 6.7, font: out.bold, color: rgb(0.08, 0.08, 0.08) });
      } else if (columnIndex === 2) {
        labelLines.forEach((line, lineIndex) => out.page.drawText(line, { x: x + 5, y: out.y - 14 - lineIndex * 9, size: 7, font: out.bold, color: rgb(0.08, 0.08, 0.08) }));
      } else if (columnIndex === 3) {
        typeLines.forEach((line, lineIndex) => out.page.drawText(line, { x: x + 5, y: out.y - 14 - lineIndex * 9, size: 6.7, font: out.regular, color: rgb(0.08, 0.08, 0.08) }));
      } else if (columnIndex === 4) {
        out.page.drawText(item.idrIn ? idr(item.idrIn).replace("Rp ", "") : "-", { x: x + 5, y: out.y - 18, size: 6.6, font: out.regular, color: rgb(0.08, 0.08, 0.08) });
      } else if (columnIndex === 5) {
        out.page.drawText(item.idrOut ? idr(item.idrOut).replace("Rp ", "") : "-", { x: x + 5, y: out.y - 18, size: 6.6, font: out.regular, color: rgb(0.08, 0.08, 0.08) });
      } else {
        const values = [`G ${usd(item.usdGross)}`, `F ${usd(item.fee)}`, `K ${usd(item.usdOut)}`];
        values.forEach((value, valueIndex) => out.page.drawText(value, { x: x + 5, y: out.y - 12 - valueIndex * 9, size: 6.2, font: valueIndex === 0 ? out.bold : out.regular, color: rgb(0.08, 0.08, 0.08) }));
      }
      x += column.width;
    });
    out.y -= rowHeight;
  });
  out.y -= 8;
}

function finishPdf(out: Awaited<ReturnType<typeof writer>>) {
  const pages = out.pdf.getPages();
  pages.forEach((page, index) => {
    page.drawLine({ start: { x: MARGIN, y: 30 }, end: { x: PAGE_WIDTH - MARGIN, y: 30 }, thickness: 0.45, color: rgb(0.82, 0.82, 0.79) });
    page.drawText("BQQT PO CONTROL - INTERNAL REPORT", { x: MARGIN, y: 17, size: 6.5, font: out.bold, color: rgb(0.42, 0.42, 0.4) });
    const label = `HALAMAN ${index + 1} / ${pages.length}`;
    const width = out.bold.widthOfTextAtSize(label, 6.5);
    page.drawText(label, { x: PAGE_WIDTH - MARGIN - width, y: 17, size: 6.5, font: out.bold, color: rgb(0.42, 0.42, 0.4) });
  });
}

async function financeReport(snapshot: Snapshot, batch: string, from: string, to: string) {
  const all = snapshot.financeAll?.transactions || snapshot.finance?.transactions || [];
  const transactions = all.filter((item) => {
    const batchMatch = batch === "ALL" || Number(item.batch) === Number(batch);
    const key = dateKey(item.date);
    return batchMatch && (!from || key >= from) && (!to || key <= to);
  });
  const baseTotals = transactions.reduce((sum, item) => ({
    idrIn: sum.idrIn + Number(item.idrIn || 0), idrOut: sum.idrOut + Number(item.idrOut || 0),
    usdGross: sum.usdGross + Number(item.usdGross || 0), fee: sum.fee + Number(item.fee || 0), usdOut: sum.usdOut + Number(item.usdOut || 0),
  }), { idrIn: 0, idrOut: 0, usdGross: 0, fee: 0, usdOut: 0 });
  const usdBalance = baseTotals.usdGross - baseTotals.fee - baseTotals.usdOut;
  const usdHeld = transactions.reduce((sum, item) => sum + (String(item.status || "").toUpperCase() === "DITAHAN" ? Number(item.usdGross || 0) - Number(item.fee || 0) : 0), 0);
  const totals: FinanceTotals = { ...baseTotals, usdBalance, usdHeld, usdAvailable: usdBalance - usdHeld };
  const period = `${from || "awal"} s/d ${to || "terbaru"}`;
  const batchLabel = batch === "ALL" ? "SEMUA BATCH" : Number(batch) === 0 ? "HISTORIS 1-3" : `BATCH ${batch}`;
  const out = await writer(`FINANCE RECAP - ${batchLabel}`, `Periode ${period} | ${transactions.length} transaksi | Dibuat ${reportTimestamp()}`);

  out.section("Ringkasan periode");
  drawFinanceCards(out, totals, transactions.length);
  out.text(`Detail USD: bruto ${usd(totals.usdGross)} | fee ${usd(totals.fee)} | keluar ${usd(totals.usdOut)}`, { size: 8, bold: true, gap: 5 });
  out.text(`Kurs dashboard: ${idr(Number(snapshot.financeSettings?.usdIdrRate || 17000))} / USD`, { size: 7.5, color: rgb(0.42, 0.42, 0.4), gap: 8 });

  out.section("Ledger untuk pengecekan dan koreksi");
  if (!transactions.length) out.text("Tidak ada transaksi pada periode ini.");
  else {
    out.text("USD: G = bruto, F = fee, K = keluar.", { size: 7, color: rgb(0.42, 0.42, 0.4), gap: 5 });
    drawFinanceLedger(out, transactions);
  }
  finishPdf(out);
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
    let orderSource = snapshot.orders || [];
    if (type === "orders") {
      const archive = await callAppsScript("ordersArchive") as { orders?: Order[] };
      if (archive.orders?.length) orderSource = archive.orders;
    }
    if (type === "finance") {
      const archive = await callAppsScript("financeArchive") as { financeAll?: Snapshot["financeAll"] };
      if (archive.financeAll) snapshot.financeAll = archive.financeAll;
    }
    const bytes = type === "finance" ? await financeReport(snapshot, batch, from, to) : await orderReport(orderSource, batch);
    const period = type === "finance" ? `-${from || "awal"}-${to || "terbaru"}` : `-batch-${batch}`;
    const filename = safeFilename(`BQQT-${type}-recap${period}.pdf`);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Report PDF gagal dibuat." }, { status: 400 });
  }
}
