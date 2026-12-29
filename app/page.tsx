"use client";
import "./nothing.css";
import { ReadyStock } from "@/components/ReadyStock";
import { Insights } from "@/components/Insights";
import { Invoice } from "@/components/Invoice";
import { eligible } from "@/lib/invoice";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import type { ActivityItem, Batch, FinanceSummary, FinanceTransaction, Order, OrderItem, Product, RecapItem, Snapshot, View } from "@/lib/types";

type ProductDraft = {
  code: string;
  name: string;
  kind: string;
  color: string;
  priceIdr: string;
  priceUsd: string;
  sizes: string;
  photo: File | null;
  photoPreview: string;
};
type FinanceImportPreview = { sourceName: string; totalRows: number; historyRows: number; batch4Rows: number; firstDate: string; lastDate: string; totals: { idrIn: number; idrOut: number; usdGross: number; fee: number; usdOut: number } };
type OrdersArchiveResponse = { ok: boolean; orders: Order[]; historyStats: { orders: number; items: number } };
type FinanceArchiveResponse = { ok: boolean; financeAll: FinanceSummary };
type PaypalAuditRow = FinanceTransaction & { audit: "OK" | "TRANSFER" | "IDR SIDE" | "ISI STATUS" | "CEK NETO"; needsAttention: boolean };
type FinanceReport = {
  revenueIdr: number;
  revenueUsdNet: number;
  totalRevenueIdr: number;
  productionCostIdr: number;
  operatingCostIdr: number;
  refundIdr: number;
  netProfitIdr: number;
  convertedUsd: number;
  totalCapital: number;
  debtIn: number;
  debtPaid: number;
  remainingDebt: number;
  paypalRows: PaypalAuditRow[];
  paypalAuditCount: number;
};


const nav: { id: View; label: string; icon: Parameters<typeof Icon>[0]["name"] }[] = [
  { id: "overview", label: "Overview", icon: "grid" },
  { id: "batches", label: "Batch PO", icon: "layers" },
  { id: "orders", label: "Order & Shipment", icon: "orders" },
  { id: "finance", label: "Keuangan", icon: "money" },
];

async function cms(action: string, payload: Record<string, unknown> = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), action === "snapshot" ? 30000 : 45000);
  try {
    const response = await fetch("/api/cms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.detail ? `${data.message} ${data.detail}` : data.message || "Aksi gagal.");
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new Error("Google terlalu lama merespons. Coba lagi.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function emptyProductDraft(): ProductDraft {
  return { code: "", name: "", kind: "Tee", color: "", priceIdr: "160000", priceUsd: "16", sizes: "M, L, XL, XXL", photo: null, photoPreview: "" };
}

async function optimizedProductPhoto(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("File foto harus berupa gambar.");
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Foto tidak bisa dibaca. Gunakan JPG, PNG, atau WebP."));
      element.src = sourceUrl;
    });
    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Browser gagal menyiapkan foto.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Foto gagal dikompres.")), "image/jpeg", .84));
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

async function uploadProductPhoto(file: File, batchNo: number, productCode: string) {
  const photo = await optimizedProductPhoto(file);
  const body = new FormData();
  body.set("file", photo, `${productCode || "artikel"}.jpg`);
  body.set("batchNo", String(batchNo));
  body.set("productCode", productCode);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch("/api/product-images", { method: "POST", body, signal: controller.signal });
    const result = await response.json();
    if (!response.ok || result.ok === false) throw new Error(result.detail ? `${result.message} ${result.detail}` : result.message || "Upload foto gagal.");
    return result as { imageFileId?: string; imageUrl?: string };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new Error("Upload foto terlalu lama. Coba lagi.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function newMutationId() {
  const random = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return `NEW-${Date.now()}-${random}`;
}

function base64UrlBytes(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function generateVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  if (!publicJwk.x || !publicJwk.y || !privateJwk.d) throw new Error("Browser gagal membuat kunci notifikasi.");
  const x = base64UrlBytes(publicJwk.x); const y = base64UrlBytes(publicJwk.y);
  const publicBytes = new Uint8Array(65); publicBytes[0] = 4; publicBytes.set(x, 1); publicBytes.set(y, 33);
  return { publicKey: bytesBase64Url(publicBytes), privateKey: privateJwk.d };
}

const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

function summarizeFinance(transactions: FinanceTransaction[], batch: number | string): FinanceSummary {
  const totals = transactions.reduce((sum, item) => ({ idrIncome: sum.idrIncome + Number(item.idrIn || 0), idrExpense: sum.idrExpense + Number(item.idrOut || 0), usdGross: sum.usdGross + Number(item.usdGross || 0), paypalFee: sum.paypalFee + Number(item.fee || 0), usdOut: sum.usdOut + Number(item.usdOut || 0), usdHeld: sum.usdHeld + (item.status === "DITAHAN" ? Number(item.usdGross || 0) - Number(item.fee || 0) : 0) }), { idrIncome: 0, idrExpense: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdHeld: 0 });
  const usdBalance = totals.usdGross - totals.paypalFee - totals.usdOut;
  return { batch, ...totals, idrBalance: totals.idrIncome - totals.idrExpense, usdNet: totals.usdGross - totals.paypalFee, usdBalance, usdAvailable: usdBalance - totals.usdHeld, transactions };
}

function normalizedCategory(value: string) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function financeDateKey(value: string) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const local = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (local) return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function categoryGroup(value: string) {
  const category = normalizedCategory(value);
  if (["pendapatan", "pendapatan kaos", "ongkir masuk"].includes(category)) return "revenue";
  if (category === "biaya produksi") return "production";
  if (["operasional", "biaya pengiriman"].includes(category)) return "operating";
  if (category === "refund") return "refund";
  if (category === "modal") return "capital";
  if (category === "hutang masuk") return "debt-in";
  if (["bayar hutang", "hutang keluar"].includes(category)) return "debt-paid";
  if (category === "transfer / konversi") return "conversion";
  return "other";
}

function paypalAudit(item: FinanceTransaction): PaypalAuditRow["audit"] {
  const gross = Number(item.usdGross || 0);
  const fee = Number(item.fee || 0);
  if (Number(item.usdOut || 0) > 0) return "TRANSFER";
  if (gross <= 0) return "IDR SIDE";
  if (fee < 0 || fee > gross) return "CEK NETO";
  if (!["AVAILABLE", "DITAHAN"].includes(String(item.status || "").toUpperCase())) return "ISI STATUS";
  return "OK";
}

function buildFinanceReport(transactions: FinanceTransaction[], usdIdrRate: number): FinanceReport {
  const rate = Number(usdIdrRate || 17000);
  const report: FinanceReport = { revenueIdr: 0, revenueUsdNet: 0, totalRevenueIdr: 0, productionCostIdr: 0, operatingCostIdr: 0, refundIdr: 0, netProfitIdr: 0, convertedUsd: 0, totalCapital: 0, debtIn: 0, debtPaid: 0, remainingDebt: 0, paypalRows: [], paypalAuditCount: 0 };
  for (const item of transactions) {
    const group = categoryGroup(item.type);
    const idrIn = Number(item.idrIn || 0);
    const idrOut = Number(item.idrOut || 0);
    const usdNet = Number(item.usdGross || 0) - Number(item.fee || 0);
    const usdOut = Number(item.usdOut || 0);
    if (group === "revenue") { report.revenueIdr += idrIn; report.revenueUsdNet += usdNet; }
    if (group === "production") report.productionCostIdr += idrOut + usdOut * rate;
    if (group === "operating") report.operatingCostIdr += idrOut + usdOut * rate;
    if (group === "refund") report.refundIdr += idrOut + usdOut * rate;
    if (group === "capital") report.totalCapital += idrIn;
    if (group === "debt-in") report.debtIn += idrIn;
    if (group === "debt-paid") report.debtPaid += idrOut;
    if (group === "conversion") report.convertedUsd += usdOut;
    if (String(item.paymentMethod || "").toLowerCase() === "paypal") {
      const audit = paypalAudit(item);
      const needsAttention = !["OK", "TRANSFER", "IDR SIDE"].includes(audit);
      report.paypalRows.push({ ...item, audit, needsAttention });
      if (needsAttention) report.paypalAuditCount += 1;
    }
  }
  report.totalRevenueIdr = report.revenueIdr + report.revenueUsdNet * rate;
  report.netProfitIdr = report.totalRevenueIdr - report.productionCostIdr - report.operatingCostIdr - report.refundIdr;
  report.remainingDebt = report.debtIn - report.debtPaid;
  return report;
}

export default function Home() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>("overview");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [generateOpen, setGenerateOpen] = useState(false);
  const [settingsReturnView, setSettingsReturnView] = useState<View>("overview");
  const [loadError, setLoadError] = useState("");
  const [ordersArchiveLoaded, setOrdersArchiveLoaded] = useState(false);
  const [ordersArchiveLoading, setOrdersArchiveLoading] = useState(false);
  const [ordersArchiveError, setOrdersArchiveError] = useState("");
  const [financeArchiveLoaded, setFinanceArchiveLoaded] = useState(false);
  const [financeArchiveLoading, setFinanceArchiveLoading] = useState(false);
  const [financeArchiveError, setFinanceArchiveError] = useState("");
  const [stockCreate,setStockCreate]=useState(false);
  useEffect(()=>{if(view!=="stock")setStockCreate(false)},[view]);
  const [insights, setInsights] = useState(false);
  const [nothing, setNothing] = useState(false);
  const [showAppearance, setShowAppearance] = useState(false);
  const [covered, setCovered] = useState(false);
  const [dense, setDense] = useState(false);
  useEffect(() => {
    try {
      const choice = localStorage.getItem("bqqt-interface");
      setNothing(choice === "nothing" || (!choice && process.env.NEXT_PUBLIC_BQQT_UI_DEMO === "1"));
      setDense(localStorage.getItem("bqqt-dense") === "1");
    } catch { /* Storage is optional. */ }
  }, []);
  function chooseUI(next: boolean) {
    setNothing(next);
    try { localStorage.setItem("bqqt-interface", next ? "nothing" : "classic"); } catch {}
  }
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [pendingCreate, setPendingCreate] = useState<{ type: "order" | "finance"; token: number } | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("bqqt-theme");
    const next = saved === "dark" || saved === "light" ? saved : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }, []);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setAuthenticated(Boolean(data.authenticated)))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (authenticated) void refresh();
  }, [authenticated]);

  useEffect(() => {
    if (view === "orders" && snapshot && !ordersArchiveLoaded && !ordersArchiveLoading && !ordersArchiveError) void loadOrdersArchive();
  }, [view, snapshot?.generatedAt, ordersArchiveLoaded, ordersArchiveLoading, ordersArchiveError]);

  useEffect(() => {
    if (view === "finance" && snapshot && !financeArchiveLoaded && !financeArchiveLoading && !financeArchiveError) void loadFinanceArchive();
  }, [view, snapshot?.generatedAt, financeArchiveLoaded, financeArchiveLoading, financeArchiveError]);

  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const params = new URLSearchParams(window.location.search);
    if (params.get("open") === "orders") {
      setView("orders");
      if ("clearAppBadge" in navigator) void (navigator as Navigator & { clearAppBadge: () => Promise<void> }).clearAppBadge().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const context = document.modelContext;
    if (!context?.registerTool || !authenticated) return;
    const lifecycle = new AbortController();
    void Promise.resolve(context.registerTool({
      name: "refresh_cms_snapshot",
      title: "Refresh BQQT PO data",
      description: "Refresh the visible batch, order, shipment, recap, and finance data from the connected Google Sheets.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: async () => {
        const data = await cms("snapshot") as Snapshot;
        applySnapshot(data);
        return { mode: data.mode, activeBatch: data.activeBatch, orders: data.orders.length };
      },
    }, { signal: lifecycle.signal })).catch(() => undefined);
    void Promise.resolve(context.registerTool({
      name: "start_po_batch_creation",
      title: "Start PO batch creation",
      description: "Open the visible batch generator without creating files yet.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: false },
      execute: () => {
        setGenerateOpen(true);
        return { staged: true, nextStep: "Review batch details and products, then press Generate batch." };
      },
    }, { signal: lifecycle.signal })).catch(() => undefined);
    return () => lifecycle.abort();
  }, [authenticated]);

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3400);
  }

  async function refresh(force = false) {
    setBusy(true);
    setLoadError("");
    try {
      const data = await cms("snapshot", { force }) as Snapshot;
      applySnapshot(data);
      if (force) flash(data.productSync?.message || "Data terbaru sudah disinkronkan.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sinkronisasi gagal.";
      setLoadError(message);
      flash(message);
    } finally {
      setBusy(false);
    }
  }

  function applySnapshot(data: Snapshot) {
    setSnapshot(data);
    setOrdersArchiveLoaded(data.deferred?.ordersAll !== true);
    setFinanceArchiveLoaded(data.deferred?.financeAll !== true);
    setOrdersArchiveError("");
    setFinanceArchiveError("");
  }

  async function loadOrdersArchive() {
    setOrdersArchiveLoading(true);
    setOrdersArchiveError("");
    try {
      const archive = await cms("ordersArchive") as OrdersArchiveResponse;
      setSnapshot((current) => current ? {
        ...current,
        ordersAll: archive.orders,
        deferred: { ordersAll: false, financeAll: current.deferred?.financeAll === true },
        batches: current.batches.map((batch) => String(batch.number) === "1–3" ? { ...batch, orders: archive.historyStats.orders, items: archive.historyStats.items } : batch),
      } : current);
      setOrdersArchiveLoaded(true);
    } catch (error) {
      setOrdersArchiveError(error instanceof Error ? error.message : "Arsip order gagal dimuat.");
    } finally { setOrdersArchiveLoading(false); }
  }

  async function loadFinanceArchive() {
    setFinanceArchiveLoading(true);
    setFinanceArchiveError("");
    try {
      const archive = await cms("financeArchive") as FinanceArchiveResponse;
      setSnapshot((current) => current ? {
        ...current,
        financeAll: archive.financeAll,
        deferred: { ordersAll: current.deferred?.ordersAll === true, financeAll: false },
      } : current);
      setFinanceArchiveLoaded(true);
    } catch (error) {
      setFinanceArchiveError(error instanceof Error ? error.message : "Data keuangan gagal dimuat.");
    } finally { setFinanceArchiveLoading(false); }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
    setSnapshot(null);
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("bqqt-theme", next);
  }

  function runCreate(type: "order" | "finance" | "batch") {
    setQuickCreateOpen(false);
    if (type === "batch") {
      setGenerateOpen(true);
      return;
    }
    setPendingCreate({ type, token: Date.now() });
    setView(type === "order" ? "orders" : "finance");
  }

  function primaryAction() {
    if(view==="stock")return setStockCreate(true);
    if (view === "orders") return runCreate("order");
    if (view === "finance") return runCreate("finance");
    if (view === "batches") return runCreate("batch");
    setQuickCreateOpen(true);
  }

  const primaryLabel = view==="stock" ? "Produk" : view === "orders" ? "Order" : view === "finance" ? "Transaksi" : view === "batches" ? "Batch" : "Tambah";

  function openSettings(returnView: View) {
    setSettingsReturnView(returnView);
    setView("settings");
  }

  if (!authChecked) return <Splash />;
  if (!authenticated) return <Login onSuccess={() => setAuthenticated(true)} />;

  const interfacePicker = (
    <section className="interface-picker" aria-label="Tampilan dashboard">
          <b>Tampilan</b>
          <div role="group" aria-label="Pilih antarmuka">
            <button type="button" aria-pressed={!nothing} onClick={()=>chooseUI(false)}>Classic</button>
            <button type="button" aria-pressed={nothing} onClick={()=>chooseUI(true)}>Nothing</button>
          </div>
          {nothing && <label><input type="checkbox" checked={dense} onChange={e=>{
            setDense(e.target.checked);
            try {localStorage.setItem("bqqt-dense",e.target.checked?"1":"0")}catch{}
          }}/> Baris rapat</label>}
        </section>
  );
  return (
    <>
    {covered && <div className="privacy-screen" role="dialog" aria-modal="true" aria-label="Privasi">
      <strong>BQQT</strong><span>Layar disembunyikan</span>
      <button type="button" autoFocus onClick={()=>setCovered(false)}>Tampilkan dashboard</button>
    </div>}
    <div className="app-shell" data-ui={nothing?"nothing":"classic"} data-dense={dense} inert={covered}>
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark">B</div>
          <div><strong>BQQT</strong><span>CONTROL / 0293</span></div>
        </div>
        <nav className="nav-list">
          <span className="nav-caption">WORKSPACE</span>
          {nav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><Icon name={item.icon} /><span>{item.label}</span></button>)}
          <button className={view==="stock"?"active":""} onClick={()=>setView("stock")}><Icon name="layers"/><span>Ready Stock</span></button>
          <span className="nav-caption nav-gap">SYSTEM</span>
          <button className={view === "activity" ? "active" : ""} onClick={() => setView("activity")}><Icon name="activity" /><span>Aktivitas</span></button>
          <button className={view === "settings" ? "active" : ""} onClick={() => openSettings("overview")}><Icon name="settings" /><span>Pengaturan</span></button>
        </nav>
        <div className="sidebar-footer">
          <div className="connection-line"><span className={`status-dot ${snapshot?.mode === "live" ? "live" : "demo"}`} /><div><strong>{snapshot?.mode === "live" ? "Master connected" : "Demo mode"}</strong><span>{snapshot?.mode === "live" ? "Legacy read only" : "Belum terhubung"}</span></div></div>
          <button className="logout-button" onClick={logout}><Icon name="logout" />Keluar</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><span className="crumb">PERSONAL BQQT / <b>PO CONTROL</b></span></div>
          <div className="top-actions"><button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"} title={theme === "dark" ? "Mode terang" : "Mode gelap"}><Icon name={theme === "dark" ? "sun" : "moon"}/></button><NotificationButton flash={flash}/><button className="button ghost" onClick={() => refresh(true)} disabled={busy}><Icon name="sync" />{busy ? "Syncing…" : "Sync"}</button>{view!=="stock" && <button className="button primary contextual-create" onClick={primaryAction}><Icon name="plus" />{primaryLabel}</button>}</div>
        </header>

        {notice && <div className="toast"><Icon name="check" />{notice}</div>}
        <div className="page-wrap">
          {nothing && view!=="settings" && <div className="os-toolbar">
            <span className="os-brand">BQQT</span>
            <span className="os-state">{snapshot?.mode==="live"?"LIVE":"DEMO"}</span>
            <button type="button" onClick={()=>setCovered(true)}>Privasi</button>
            <button type="button" onClick={()=>setShowAppearance(true)}>Tampilan</button>
          </div>}
          {!snapshot ? loadError ? <LoadFailure message={loadError} retry={() => refresh(true)}/> : <DashboardSkeleton /> : <>
            {view === "overview" && nothing && <div className="bi-tabs" role="group" aria-label="Mode ringkasan">
              <button aria-pressed={!insights} onClick={()=>setInsights(false)}>Focus</button>
              <button aria-pressed={insights} onClick={()=>setInsights(true)}>Insights</button>
              <span>Batch {snapshot.activeBatch}</span>
            </div>}
            {view === "overview" && nothing && insights && <Insights key={snapshot.activeBatch} data={snapshot}/>}
            {view === "overview" && !(nothing && insights) && <Overview data={snapshot} syncing={busy} onSync={() => refresh(true)} onNavigate={(target) => target === "generate" ? setGenerateOpen(true) : setView(target)} />}
            {view === "batches" && <Batches data={snapshot} setData={setSnapshot} flash={flash} />}
            {view === "orders" && <Orders data={snapshot} setData={setSnapshot} flash={flash} archiveLoading={ordersArchiveLoading} archiveError={ordersArchiveError} retryArchive={loadOrdersArchive} createToken={pendingCreate?.type === "order" ? pendingCreate.token : 0} onCreateHandled={() => setPendingCreate(null)} />}
            {view === "finance" && (financeArchiveLoaded ? <Finance data={snapshot} setData={setSnapshot} flash={flash} createToken={pendingCreate?.type === "finance" ? pendingCreate.token : 0} onCreateHandled={() => setPendingCreate(null)} /> : <DeferredPage title="Memuat keuangan…" error={financeArchiveError} loading={financeArchiveLoading} retry={loadFinanceArchive}/>)}
            {view==="stock" && <ReadyStock cloud={snapshot.mode==="live"} key={snapshot.mode} demo={snapshot.mode==="demo" && process.env.NEXT_PUBLIC_BQQT_UI_DEMO==="1"} create={stockCreate} openCreate={()=>setStockCreate(true)} closeCreate={()=>setStockCreate(false)}/>}
            {view === "activity" && <ActivityLog data={snapshot} />}
            {view === "menu" && <MobileMenu data={snapshot} theme={theme} syncing={busy} flash={flash} onNavigate={setView} onSettings={() => openSettings("menu")} onSync={() => refresh(true)} onToggleTheme={toggleTheme} onLogout={logout}/>} 
          </>}
        </div>
        {showAppearance && <div className="modal-backdrop file-modal-backdrop" onMouseDown={()=>setShowAppearance(false)}>
          <section className="appearance-modal" role="dialog" aria-modal="true" aria-label="Tampilan" onMouseDown={e=>e.stopPropagation()}>
            {interfacePicker}
            <button type="button" className="button primary" autoFocus onClick={()=>setShowAppearance(false)}>Selesai</button>
          </section>
        </div>}
        {snapshot && generateOpen && <div className="modal-backdrop file-modal-backdrop" onMouseDown={() => setGenerateOpen(false)}><section className="drawer batch-generator-modal" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head modal-only-head"><div><span className="kicker">INPUT POPUP</span><h2>Generate batch baru</h2></div><button type="button" className="icon-button" onClick={() => setGenerateOpen(false)}><Icon name="close"/></button></div><GenerateBatch data={snapshot} setData={setSnapshot} navigate={(target) => { setGenerateOpen(false); setView(target); }} flash={flash}/></section></div>}
        {snapshot && view === "settings" && <div className="modal-backdrop file-modal-backdrop" onMouseDown={() => setView(settingsReturnView)}><section className="drawer settings-modal" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head modal-only-head"><div><span className="kicker">INPUT POPUP</span><h2>Pengaturan</h2></div><button type="button" className="icon-button" onClick={() => setView(settingsReturnView)}><Icon name="close"/></button></div>{interfacePicker}<Settings data={snapshot} refresh={refresh} flash={flash}/></section></div>}
        {quickCreateOpen && <div className="modal-backdrop quick-create-backdrop" onMouseDown={() => setQuickCreateOpen(false)}><section className="drawer quick-create-sheet" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">AKSI CEPAT</span><h2>Tambah baru</h2></div><button type="button" className="icon-button" onClick={() => setQuickCreateOpen(false)}><Icon name="close"/></button></div><div className="quick-create-grid"><button onClick={() => runCreate("order")}><span className="shortcut-icon cyan"><Icon name="orders" size={24}/></span><b>Order</b><small>Input buyer manual</small></button><button onClick={() => runCreate("finance")}><span className="shortcut-icon green"><Icon name="money" size={24}/></span><b>Transaksi</b><small>Catat keuangan</small></button><button onClick={() => runCreate("batch")}><span className="shortcut-icon violet"><Icon name="layers" size={24}/></span><b>Batch</b><small>Buat batch PO</small></button></div></section></div>}
      </main>
      <nav className="mobile-bottom-nav mobile-only" aria-label="Navigasi utama">
        <button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}><Icon name="grid"/><span>Beranda</span></button>
        <button className={view === "orders" ? "active" : ""} onClick={() => setView("orders")}><Icon name="orders"/><span>Order</span></button>
        <button className="bottom-create" onClick={primaryAction} aria-label={`Tambah ${primaryLabel}`}><span><Icon name="plus" size={24}/></span><b>{primaryLabel}</b></button>
        <button className={view === "finance" ? "active" : ""} onClick={() => setView("finance")}><Icon name="money"/><span>Keuangan</span></button>
        <button className={view === "menu" || view === "stock" || view === "activity" || view === "settings" ? "active" : ""} onClick={() => setView("menu")}><Icon name="menu"/><span>Menu</span></button>
      </nav>
    </div>
    </>
  );
}

function MobileMenu({ data, theme, syncing, flash, onNavigate, onSettings, onSync, onToggleTheme, onLogout }: { data: Snapshot; theme: "light" | "dark"; syncing: boolean; flash: (message: string) => void; onNavigate: (view: View) => void; onSettings: () => void; onSync: () => void; onToggleTheme: () => void; onLogout: () => void }) {
  const active = data.batches.find((batch) => Number(batch.number) === data.activeBatch) || data.batches.at(-1);
  return <section className="mobile-menu-page">
    <header className="mobile-menu-intro"><div className="brand-mark">B</div><div><span>CONTROL CENTER</span><h1>Menu BQQT PO</h1><p>Batch {data.activeBatch} aktif</p></div></header>
    <div className="mobile-menu-status"><span className={`status-dot ${data.mode === "live" ? "live" : "demo"}`}/><div><b>{data.mode === "live" ? "Master connected" : "Demo mode"}</b><small>{data.mode === "live" ? "Data operasional terhubung" : "Belum terhubung ke Master"}</small></div></div>
    <div className="mobile-menu-grid">
      <button onClick={() => onNavigate("batches")}><span className="shortcut-icon violet"><Icon name="layers"/></span><b>Batch PO</b><small>Semua batch</small></button>
      <button onClick={()=>onNavigate("stock")}><span className="shortcut-icon blue"><Icon name="layers"/></span><b>Ready Stock</b><small>{data.mode==="live"?"Google Sheets":"Stok lokal"}</small></button>
      <button onClick={() => onNavigate("activity")}><span className="shortcut-icon blue"><Icon name="activity"/></span><b>Aktivitas</b><small>Log sistem</small></button>
      <button onClick={onSettings}><span className="shortcut-icon orange"><Icon name="settings"/></span><b>Pengaturan</b><small>Koneksi Google</small></button>
      <button onClick={onSync} disabled={syncing}><span className="shortcut-icon mint"><Icon name="sync"/></span><b>{syncing ? "Syncing…" : "Sinkronkan"}</b><small>Ambil data baru</small></button>
      <button onClick={onToggleTheme}><span className="shortcut-icon yellow"><Icon name={theme === "dark" ? "sun" : "moon"}/></span><b>{theme === "dark" ? "Mode terang" : "Mode gelap"}</b><small>Tampilan aplikasi</small></button>
      <NotificationButton flash={flash}/>
      <a className={!active?.formUrl ? "disabled" : ""} href={active?.formUrl || "#"} target="_blank" rel="noreferrer"><span className="shortcut-icon cyan"><Icon name="form"/></span><b>Buyer Form</b><small>Batch {data.activeBatch}</small></a>
      <button className="mobile-menu-logout" onClick={onLogout}><span className="shortcut-icon pink"><Icon name="logout"/></span><b>Keluar</b><small>Tutup sesi admin</small></button>
    </div>
  </section>;
}

function Splash() {
  return <div className="splash"><div className="brand-mark large">B</div><span>LOADING CONTROL ROOM</span></div>;
}

function DeferredPage({ title, error, loading, retry }: { title: string; error: string; loading: boolean; retry: () => void }) {
  if (error) return <LoadFailure message={error} retry={retry}/>;
  return <section className="panel deferred-loading"><span className="loading-ring"/><b>{title}</b><small>Data besar dimuat hanya saat menu ini dibuka.</small>{!loading && <button className="button outline" onClick={retry}>Coba lagi</button>}</section>;
}

function NotificationButton({ flash }: { flash: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    Promise.all([
      navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription()),
      fetch("/api/push/config", { cache: "no-store" }).then((response) => response.json()).catch(() => ({})),
    ]).then(([subscription, config]) => {
      setSubscribed(Boolean(subscription));
      setEnabled(Boolean(subscription) && config.triggerConfigured === true);
    }).catch(() => undefined);
  }, []);
  async function enable() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return flash("Browser ini belum mendukung notifikasi aplikasi.");
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const isiPhone = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isiPhone && !standalone) return flash("Di iPhone: Safari → Share → Add to Home Screen, lalu buka ikon BQQT PO.");
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      let configResponse = await fetch("/api/push/config", { cache: "no-store" });
      let config = await configResponse.json();
      if (!config.configured) {
        const keys = await generateVapidKeys();
        configResponse = await fetch("/api/push/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(keys) });
        config = await configResponse.json();
      }
      if (!configResponse.ok || !config.publicKey) throw new Error(config.message || "Konfigurasi notifikasi gagal.");
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") throw new Error("Izin notifikasi belum diberikan.");
      const current = await registration.pushManager.getSubscription();
      const subscription = current || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlBytes(config.publicKey) });
      const response = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: subscription.toJSON(), userAgent: navigator.userAgent }) });
      const result = await response.json();
      if (!response.ok || result.ok === false) throw new Error(result.message || "Perangkat gagal didaftarkan.");
      setSubscribed(true);
      await cms("testPush").catch(() => undefined);
      if (config.triggerConfigured === true) {
        setEnabled(true);
        flash("Notifikasi aktif. Tes notifikasi sedang dikirim.");
      } else {
        setEnabled(false);
        flash("Perangkat sudah siap. Di Apps Script jalankan BQQT_AUTHORIZE_NOTIFICATIONS satu kali.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Notifikasi gagal diaktifkan.";
      flash(/ScriptApp|getProjectTriggers|specified permissions/i.test(message) ? "Izin Google belum aktif. Di Apps Script jalankan BQQT_AUTHORIZE_NOTIFICATIONS satu kali." : message);
    }
    finally { setBusy(false); }
  }
  const label = busy ? "Menyiapkan…" : enabled ? "Notifikasi aktif" : subscribed ? "Selesaikan notif" : "Aktifkan notifikasi";
  return <button className={`button notification-button ${enabled ? "notification-on" : "ghost"}`} onClick={enable} disabled={busy || enabled} title={enabled ? "Notifikasi order aktif" : subscribed ? "Selesaikan otorisasi notifikasi" : "Aktifkan notifikasi order"}><span className="notification-symbol"><Icon name="bell"/></span><span>{label}</span></button>;
}

function InstallHint() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const isiPhone = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setVisible(isiPhone && !standalone && sessionStorage.getItem("bqqt-install-hint") !== "hidden");
  }, []);
  if (!visible) return null;
  return <div className="install-hint"><div className="brand-mark">B</div><div><b>Pasang sebagai aplikasi iPhone</b><span>Safari → Share → Add to Home Screen. Setelah itu buka ikon BQQT PO dan aktifkan notifikasi.</span></div><button className="icon-button" onClick={() => { sessionStorage.setItem("bqqt-install-hint", "hidden"); setVisible(false); }} aria-label="Tutup panduan install"><Icon name="close"/></button></div>;
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const fields = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: fields.get("username"), password: fields.get("password") }) });
    const data = await response.json();
    if (response.ok) onSuccess(); else setError(data.message || "Login gagal.");
    setBusy(false);
  }
  return <main className="login-page"><section className="login-panel"><div className="login-brand"><div className="brand-mark large">B</div><div><span>PERSONAL BQQT</span><strong>PO CONTROL</strong></div></div><div className="login-copy"><p>ADMIN WORKSPACE / 0293</p><h1>Batch masuk.<br/>Data tetap rapi.</h1></div><div className="login-stripes" aria-hidden="true"><i/><i/><i/><i/></div></section><section className="login-form-wrap"><form className="login-form" onSubmit={submit}><div><span className="kicker">SECURE AREA</span><h2>Masuk dashboard</h2></div><label>Username<input name="username" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label>{error && <div className="error-box">{error}</div>}<button className="button primary wide" disabled={busy}>{busy ? "Memeriksa…" : "Masuk"}</button></form></section></main>;
}

function PageTitle({ kicker, title, actions }: { kicker: string; title: string; copy: string; actions?: React.ReactNode }) {
  return <div className="page-title"><div><span className="kicker">{kicker}</span><h1>{title}</h1></div>{actions && <div className="title-actions">{actions}</div>}</div>;
}

function Metric({ label, value, note, tone = "dark" }: { label: string; value: string; note: string; tone?: "dark" | "acid" | "cyan" }) {
  return <div className={`metric-card ${tone}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function Overview({ data, onNavigate, onSync, syncing }: { data: Snapshot; onNavigate: (view: View) => void; onSync: () => void; syncing: boolean }) {
  const active = data.batches.find((batch) => Number(batch.number) === data.activeBatch) || data.batches.at(-1);
  const orderCount = Number(active?.orders || data.orders.length);
  const itemCount = Number(active?.items || data.recap.reduce((sum, item) => sum + item.total, 0));
  const recentOrders = data.orders.slice(0, 4);
  return <>
    <section className="command-hero">
      <div className="command-identity"><span className="command-avatar">B</span><div><small>CONTROL ROOM</small><h1>{active?.name || `PO Batch ${data.activeBatch}`}</h1><p><span className="live-dot"/>Batch {data.activeBatch} aktif</p></div><a className="command-form-link" href={active?.formUrl || "#"} target="_blank" rel="noreferrer" aria-label="Buka Buyer Form"><Icon name="form"/><span>Form</span></a></div>
      <div className="command-metrics"><div><span>ORDER</span><b>{orderCount}</b><small>Buyer masuk</small></div><div><span>ITEM</span><b>{itemCount}</b><small>PO tercatat</small></div><div><span>SALDO IDR</span><b>{idr.format(data.finance.idrBalance)}</b><small>Kas berjalan</small></div></div>
    </section>

    <section className="panel shortcut-panel">
      <div className="shortcut-head"><div><span className="eyebrow">QUICK ACCESS</span><h2>Menu kontrol</h2></div><button onClick={() => onNavigate("batches")}>Lihat batch <span>→</span></button></div>
      <div className="shortcut-grid">
        <DashboardShortcut icon="orders" label="Order" note="Shipment" tone="cyan" badge={orderCount || undefined} onClick={() => onNavigate("orders")}/>
        <DashboardShortcut icon="layers" label="Batch PO" note="Semua batch" tone="violet" onClick={() => onNavigate("batches")}/>
        <DashboardShortcut icon="money" label="Keuangan" note="Ledger" tone="green" onClick={() => onNavigate("finance")}/>
        <DashboardShortcut icon="plus" label="Generate" note="Batch baru" tone="pink" onClick={() => onNavigate("generate")}/>
        <DashboardShortcut icon="download" label="Recap PDF" note={`Batch ${data.activeBatch}`} tone="yellow" href={`/api/reports?type=orders&batch=${data.activeBatch}`}/>
        <DashboardShortcut icon="activity" label="Aktivitas" note="Log sistem" tone="blue" onClick={() => onNavigate("activity")}/>
        <DashboardShortcut icon="sync" label={syncing ? "Syncing…" : "Sinkronkan"} note="Data terbaru" tone="mint" onClick={onSync}/>
        <DashboardShortcut icon="settings" label="Pengaturan" note="Koneksi" tone="orange" onClick={() => onNavigate("settings")}/>
      </div>
    </section>

    <section className="overview-lower-grid">
      <article className="panel recent-orders-card"><div className="compact-card-head"><div><span className="eyebrow">LATEST</span><h2>Order terbaru</h2></div><button onClick={() => onNavigate("orders")}>Semua order</button></div><div className="recent-order-list">{recentOrders.map((order) => <button key={order.id} onClick={() => onNavigate("orders")}><span className="recent-avatar">{(order.name || "?").slice(0, 1).toUpperCase()}</span><span><b>{order.name}</b><small>{order.items.slice(0, 2).map((item) => `${item.qty}× ${item.article}`).join(" · ") || "Belum ada artikel"}</small></span><strong>{order.qty} item</strong></button>)}{!recentOrders.length && <div className="compact-empty">Belum ada order di batch ini.</div>}</div></article>
      <article className="panel money-snapshot"><div className="compact-card-head"><div><span className="eyebrow">BALANCE</span><h2>Posisi dana</h2></div><button onClick={() => onNavigate("finance")}>Detail</button></div><div className="money-snapshot-grid"><div><span>PayPal available</span><b>{usd.format(data.finance.usdAvailable)}</b></div><div><span>PayPal hold</span><b>{usd.format(data.finance.usdHeld)}</b></div><div><span>Artikel produksi</span><b>{data.recap.length}</b></div><div><span>Status sistem</span><b className="system-online"><i/>Online</b></div></div></article>
    </section>
  </>;
}

function DashboardShortcut({ icon, label, note, tone, badge, onClick, href }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; note: string; tone: string; badge?: number; onClick?: () => void; href?: string }) {
  const content = <><span className={`shortcut-icon ${tone}`}><Icon name={icon} size={25}/>{badge !== undefined && <i>{badge > 99 ? "99+" : badge}</i>}</span><b>{label}</b><small>{note}</small></>;
  return href ? <a className="shortcut-item" href={href}>{content}</a> : <button className="shortcut-item" onClick={onClick}>{content}</button>;
}

function Batches({ data, setData, flash }: { data: Snapshot; setData: (data: Snapshot) => void; flash: (message: string) => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  async function changeStatus(batch: Batch, status: "ACTIVE" | "CLOSED") {
    const number = Number(batch.number); if (!number) return;
    setBusy(number);
    try {
      const result = await cms("setBatchStatus", { batchNo: number, status });
      const batches = data.batches.map((item) => ({ ...item, status: Number(item.number) === number ? status : status === "ACTIVE" && item.status === "ACTIVE" ? "CLOSED" : item.status }));
      setData({ ...data, activeBatch: status === "ACTIVE" ? number : data.activeBatch, batches });
      flash(result.message || `Batch ${number} sekarang ${status}.`);
    } catch (error) { flash(error instanceof Error ? error.message : "Status gagal diubah."); }
    finally { setBusy(null); }
  }
  return <><PageTitle kicker="BATCH DIRECTORY" title="Semua PO." copy=""/><div className="batch-list">{data.batches.map((batch, index) => <article className="batch-card" key={batch.id}><div className="batch-color" style={{ background: batch.color }}/><div className="batch-main"><span className={`status-pill ${batch.status.toLowerCase()}`}>{batch.status}</span>{batch.sourceMode === "LEGACY_READ_ONLY" && <span className="read-only-pill">READ ONLY</span>}<h2>{batch.name}</h2></div><div className="batch-stat"><span>ORDER</span><b>{batch.orders}</b></div><div className="batch-stat"><span>ITEM</span><b>{batch.items}</b></div><div className="batch-links"><a className={!batch.formUrl ? "disabled" : ""} href={batch.formUrl || "#"} target="_blank" rel="noreferrer"><Icon name="form"/>Buyer Form</a>{batch.sourceMode === "MASTER" && <a className={!batch.editFormUrl ? "disabled" : ""} href={batch.editFormUrl || "#"} target="_blank" rel="noreferrer"><Icon name="edit"/>Edit Form</a>}<a className={!batch.sheetUrl ? "disabled" : ""} href={batch.sheetUrl || "#"} target="_blank" rel="noreferrer"><Icon name="sheet"/>Sheet</a>{batch.sourceMode === "MASTER" && typeof batch.number === "number" && batch.status === "DRAFT" && <button disabled={busy === batch.number} onClick={() => changeStatus(batch,"ACTIVE")}>Aktifkan</button>}{batch.sourceMode === "MASTER" && typeof batch.number === "number" && batch.status === "ACTIVE" && <button disabled={busy === batch.number} onClick={() => changeStatus(batch,"CLOSED")}>Tutup</button>}</div><span className="batch-index">{String(index + 1).padStart(2,"0")}</span></article>)}</div></>;
}

function ActivityLog({ data }: { data: Snapshot }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const activity = data.activity || [];
  const filtered = activity.filter((item) => {
    const typeMatch = filter === "ALL" || item.type === filter || (filter === "SYSTEM" && item.type === "IMPORT");
    const text = `${item.title} ${item.detail} ${item.referenceId || ""} ${item.source || ""}`.toLowerCase();
    return typeMatch && text.includes(query.toLowerCase());
  });
  function activityTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  }
  return <>
    <PageTitle kicker="SYSTEM LOG" title="Aktivitas sistem." copy=""/>
    <section className="panel activity-panel">
      <div className="table-toolbar"><div className="search-box"><Icon name="search"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari aktivitas…"/></div><div className="segmented activity-filter">{[["ALL","Semua"],["ORDER","Order"],["FINANCE","Keuangan"],["BATCH","Batch"],["SYSTEM","Sistem"]].map(([value,label]) => <button key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{label}</button>)}</div></div>
      <div className="activity-list">{filtered.map((item: ActivityItem) => <article className="activity-row" key={item.id}><span className={`activity-mark ${item.type.toLowerCase()}`}><Icon name={item.type === "ORDER" ? "orders" : item.type === "FINANCE" ? "money" : item.type === "BATCH" ? "layers" : "activity"}/></span><div className="activity-copy"><b>{item.title}</b>{item.detail && <span>{item.detail}</span>}<small>{item.referenceId || item.source || "CMS"}</small></div><div className="activity-meta">{item.batch !== undefined && item.batch !== "" && <span>Batch {item.batch}</span>}<time>{activityTime(item.timestamp)}</time></div></article>)}</div>
      {!filtered.length && <div className="empty-state">Belum ada aktivitas.</div>}
    </section>
  </>;
}

function orderBatchLabel(order: Order) { return order.batchLabel || `Batch ${order.batch}`; }
function orderBatchGroup(order: Order) { return order.batchGroup || String(order.batch); }
function canPrintLabel(order: Order) { return Boolean(order.labelUrl || (order.name?.trim() && order.address?.trim())); }
function orderBatchRank(order: Order) { return orderBatchGroup(order) === "3S" ? 3.5 : Number(order.batch) || 0; }
function orderBatchColor(group: string) {
  return ({ "1": "#ffff00", "2": "#ff9900", "3": "#fce5cd", "3S": "#00ffff" } as Record<string, string>)[group] || "#eaff00";
}

function recapFromOrders(orders: Order[]): RecapItem[] {
  const map = new Map<string, RecapItem>();
  for (const order of orders) for (const item of order.items || []) {
    if (item.stockType === "READY_STOCK") continue;
    const article = item.article || "Tanpa artikel";
    const recap = map.get(article) || { article, M: 0, L: 0, XL: 0, XXL: 0, XXXL: 0, OTHER: 0, total: 0 };
    const rawSize = String(item.size || "").trim().toUpperCase().replace(/\s+/g, "");
    const size: "M" | "L" | "XL" | "XXL" | "XXXL" | "OTHER" = (["M", "L", "XL", "XXL", "XXXL"] as const).includes(rawSize as "M" | "L" | "XL" | "XXL" | "XXXL") ? rawSize as "M" | "L" | "XL" | "XXL" | "XXXL" : "OTHER";
    const qty = Math.max(1, Number(item.qty || 1));
    recap[size] = Number(recap[size] || 0) + qty;
    recap.total += qty;
    map.set(article, recap);
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total || a.article.localeCompare(b.article));
}

function Orders({ data, setData, flash, archiveLoading, archiveError, retryArchive, createToken, onCreateHandled }: { data: Snapshot; setData: (data: Snapshot) => void; flash: (message: string) => void; archiveLoading: boolean; archiveError: string; retryArchive: () => void; createToken: number; onCreateHandled: () => void }) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("ALL");
  const [selected, setSelected] = useState<Order | null>(null);
  const [preview, setPreview] = useState<{ order: Order; kind: "proof" | "label" } | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [shippingPaidBusy, setShippingPaidBusy] = useState("");
  const allOrders = data.ordersAll?.length ? data.ordersAll : data.orders;
  const filtered = useMemo(() => allOrders.filter((order) => (source === "ALL" || (source === "FORM" ? order.source === "FORM" : order.source !== "FORM")) && `${order.name} ${order.email} ${order.article} ${order.country} ${order.note || ""} ${order.shipmentNote || ""} ${orderBatchLabel(order)} ${order.items.map((item) => item.stockType || "PO").join(" ")}`.toLowerCase().includes(query.toLowerCase())), [allOrders, query, source]);
  const groups = useMemo(() => {
    const grouped = new Map<string, { key: string; label: string; rank: number; color: string; orders: Order[] }>();
    for (const order of filtered) {
      const key = orderBatchGroup(order);
      if (!grouped.has(key)) grouped.set(key, { key, label: orderBatchLabel(order), rank: orderBatchRank(order), color: orderBatchColor(key), orders: [] });
      grouped.get(key)!.orders.push(order);
    }
    return Array.from(grouped.values()).sort((a, b) => b.rank - a.rank);
  }, [filtered]);
  const labelOrders = data.orders.filter(canPrintLabel);
  const filteredLabelIds = filtered.filter(canPrintLabel).map((order) => order.id);
  const allFilteredChecked = filteredLabelIds.length > 0 && filteredLabelIds.every((id) => checked.includes(id));
  async function save(order: Order) {
    try {
      const normalized = { ...order, article: order.items.map((item) => item.article).join(", "), size: order.items.map((item) => item.size).join(", "), qty: order.items.reduce((sum, item) => sum + Number(item.qty || 0), 0) };
      const result = await cms("updateOrder", { order: normalized });
      const saved = { ...normalized, id: result.orderId || normalized.id, batchLabel: normalized.batchLabel || `Batch ${normalized.batch}`, batchGroup: normalized.batchGroup || String(normalized.batch) };
      const activeExists = data.orders.some((item) => item.id === order.id);
      const orders = activeExists ? data.orders.map((item) => item.id === order.id ? saved : item) : order.legacyLocked ? data.orders : [saved, ...data.orders];
      const existingAll = data.ordersAll || data.orders;
      const allExists = existingAll.some((item) => item.id === order.id);
      const ordersAll = allExists ? existingAll.map((item) => item.id === order.id ? saved : item) : [saved, ...existingAll];
      setData({ ...data, orders, ordersAll });
      setSelected(null); flash(data.mode === "demo" ? "Tersimpan di preview. Hubungkan Google untuk data asli." : result.message || "Order tersimpan di Master.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Order gagal disimpan.";
      flash(message.includes("terlalu lama") ? `${message} Popup tetap terbuka; tekan Simpan lagi dengan aman, order tidak akan dobel.` : message);
    }
  }
  async function remove(order: Order) {
    try {
      const result = await cms("deleteOrder", { orderId: order.id, sourceKey: order.sourceKey || order.id, name: order.name, batch: order.batch, source: order.source });
      const orders = data.orders.filter((item) => item.id !== order.id);
      const ordersAll = (data.ordersAll || []).filter((item) => item.id !== order.id);
      const removedQty = order.items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0);
      const group = orderBatchGroup(order);
      const batches = data.batches.map((batch) => {
        const batchMatches = group === "3S" ? String(batch.number) === "3S" : Number(batch.number) === Number(order.batch);
        return batchMatches ? { ...batch, orders: Math.max(0, Number(batch.orders || 0) - 1), items: Math.max(0, Number(batch.items || 0) - removedQty) } : batch;
      });
      setData({ ...data, orders, ordersAll, batches, recap: order.batch === data.activeBatch ? recapFromOrders(orders) : data.recap });
      setChecked((current) => current.filter((id) => id !== order.id));
      setSelected(null);
      flash(result.message || `Order ${order.name} berhasil dihapus.`);
    } catch (error) {
      flash(error instanceof Error ? error.message : "Order gagal dihapus.");
    }
  }
  function createManual() {
    const first = data.products[0];
    setSelected({ id: newMutationId(), batch: data.activeBatch, batchLabel: `Batch ${data.activeBatch}`, batchGroup: String(data.activeBatch), source: "MANUAL", name: "", email: "", phone: "", address: "", country: "", article: first?.article || "", size: first?.sizes[0] || "M", qty: 1, shipping: "pending", note: "", shipmentNote: "", legacyLocked: false, items: [{ article: first?.article || "", size: first?.sizes[0] || "M", qty: 1, stockType: "PO" }] });
  }
  useEffect(() => {
    if (!createToken) return;
    createManual();
    onCreateHandled();
  }, [createToken]);
  function toggleAllFiltered() {
    if (allFilteredChecked) setChecked(checked.filter((id) => !filteredLabelIds.includes(id)));
    else setChecked(Array.from(new Set([...checked, ...filteredLabelIds])));
  }
  function toggleOne(id: string) { setChecked(checked.includes(id) ? checked.filter((item) => item !== id) : [...checked, id]); }
  function toggleGroup(ids: string[]) {
    setChecked(ids.every((id) => checked.includes(id)) ? checked.filter((id) => !ids.includes(id)) : Array.from(new Set([...checked, ...ids])));
  }
  async function toggleShippingPaid(order: Order) {
    const paid = !order.shippingPaid;
    setShippingPaidBusy(order.id);
    try {
      const result = await cms("setShippingPaid", { orderId: order.id, batch: order.batch, paid });
      const update = (item: Order) => item.id === order.id ? { ...item, shippingPaid: Boolean(result.shippingPaid), shippingPaidAt: String(result.shippingPaidAt || "") } : item;
      setData({ ...data, orders: data.orders.map(update), ordersAll: (data.ordersAll || []).map(update) });
      flash(result.message || (paid ? "Ongkir ditandai sudah dibayar." : "Checklist ongkir dibatalkan."));
    } catch (error) { flash(error instanceof Error ? error.message : "Checklist ongkir gagal disimpan."); }
    finally { setShippingPaidBusy(""); }
  }
  async function downloadLabels(orderIds: string[]) {
    if (!orderIds.length) return flash("Pilih minimal satu order yang alamatnya sudah lengkap.");
    setDownloading(true);
    try {
      const response = await fetch("/api/order-files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderIds, batch: data.activeBatch }) });
      if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.message || "PDF label gagal dibuat."); }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `BQQT-label-order.pdf`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      flash(`${orderIds.length} label digabung menjadi satu PDF.`);
    } catch (error) { flash(error instanceof Error ? error.message : "Download label gagal."); }
    finally { setDownloading(false); }
  }
  return <>
    <PageTitle kicker="ORDER & SHIPMENT" title={`Order · ${allOrders.length}`} copy="" actions={<><a className="button outline" href={`/api/reports?type=orders&batch=${data.activeBatch}`}><Icon name="download"/>Recap Batch {data.activeBatch}</a><button className="button outline" disabled={!checked.length || downloading} onClick={() => downloadLabels(checked)}><Icon name="download"/>{downloading ? "Menyiapkan…" : `Download terpilih (${checked.length})`}</button><button className="button outline" disabled={!labelOrders.length || downloading} onClick={() => downloadLabels(labelOrders.map((order) => order.id))}><Icon name="download"/>Label Batch {data.activeBatch}</button><button className="button primary" onClick={createManual}><Icon name="plus"/>Input manual</button></>}/>
    {(archiveLoading || archiveError) && <div className={`archive-status ${archiveError ? "error" : ""}`}>{archiveLoading ? <><span className="loading-ring"/>Memuat arsip Batch 1–3…</> : <><span>!</span>{archiveError}<button onClick={retryArchive}>Coba lagi</button></>}</div>}
    <section className="panel order-filter-panel"><div className="table-toolbar"><div className="search-box"><Icon name="search"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, artikel, batch, note…"/></div><div className="segmented"><button className={source === "ALL" ? "active" : ""} onClick={() => setSource("ALL")}>Semua</button><button className={source === "FORM" ? "active" : ""} onClick={() => setSource("FORM")}>Form</button><button className={source === "MANUAL" ? "active" : ""} onClick={() => setSource("MANUAL")}>Manual</button></div><label className="select-visible"><input type="checkbox" checked={allFilteredChecked} onChange={toggleAllFiltered}/>Pilih label terlihat</label></div></section>
    <div className="order-batch-stack">{groups.map((group) => <OrderBatchTable key={group.key} group={group} checked={checked} paidBusy={shippingPaidBusy} onToggle={toggleOne} onToggleGroup={toggleGroup} onShippingPaid={toggleShippingPaid} onPreview={(order, kind) => setPreview({ order, kind })} onEdit={setSelected}/>)}</div>
    {filtered.length === 0 && <div className="panel empty-state">Tidak ada order yang cocok.</div>}
    {selected && <OrderEditor order={selected} products={data.products} onClose={() => setSelected(null)} onSave={save} onDelete={remove}/>} 
    {preview && <FilePreviewModal order={preview.order} kind={preview.kind} onClose={() => setPreview(null)}/>} 
  </>;
}

function OrderBatchTable({ group, checked, paidBusy, onToggle, onToggleGroup, onShippingPaid, onPreview, onEdit }: { group: { key: string; label: string; rank: number; color: string; orders: Order[] }; checked: string[]; paidBusy: string; onToggle: (id: string) => void; onToggleGroup: (ids: string[]) => void; onShippingPaid: (order: Order) => void; onPreview: (order: Order, kind: "proof" | "label") => void; onEdit: (order: Order) => void }) {
  const labelIds = group.orders.filter(canPrintLabel).map((order) => order.id);
  const itemCount = group.orders.reduce((sum, order) => sum + Number(order.qty || 0), 0);
  const groupChecked = labelIds.length > 0 && labelIds.every((id) => checked.includes(id));
  return <section className="panel table-panel order-batch-panel">
    <div className="order-batch-head">
      <div><span className="batch-tag" style={{ background: group.color }}>{group.label}</span><b>{group.orders.length} order</b><span>{itemCount} item</span></div>
      <div className="order-batch-actions">
        <a className="button outline small" href={`/api/reports?type=orders&batch=${encodeURIComponent(group.key)}`}><Icon name="download"/>Recap PDF</a>
        {labelIds.length > 0 && <label><input type="checkbox" checked={groupChecked} onChange={() => onToggleGroup(labelIds)}/>Pilih label batch</label>}
      </div>
    </div>
    <div className="table-scroll"><table><thead><tr><th className="check-column"></th><th>Buyer</th><th>Sumber</th><th>Negara</th><th>Artikel</th><th>Size</th><th>Qty</th><th>Note Shipment</th><th>Ongkir</th><th>Bukti TF</th><th>Label</th><th></th></tr></thead><tbody>{group.orders.map((order) => <tr key={order.id}><td className="check-column"><input type="checkbox" disabled={!canPrintLabel(order)} checked={checked.includes(order.id)} onChange={() => onToggle(order.id)} aria-label={`Pilih label ${order.name}`}/></td><td><b>{order.name}</b><span>{order.email}</span></td><td><span className="row-batch-tag" style={{ borderColor: group.color }}>{orderBatchLabel(order)}</span><span className={`source-pill ${order.source === "FORM" ? "auto" : "manual"}`}>{order.source}</span>{order.hasOverride ? <span className="locked-text">KOREKSI CMS</span> : order.legacyLocked && <span className="locked-text">SUMBER LAMA</span>}</td><td>{order.country}</td><td className="article-cell">{order.items.map((item, index) => <span className="item-line" key={`${item.article}-${item.size}-${index}`}>{item.qty}× {item.article}{item.stockType === "READY_STOCK" && <small className="item-type-pill">READY</small>}</span>)}</td><td>{order.items.map((item, index) => <b className="item-line" key={`${item.article}-${item.size}-${index}`}>{item.size || "—"}</b>)}</td><td>{order.qty}</td><td className="shipment-note-cell">{order.shipmentNote ? <span>{order.shipmentNote}</span> : "—"}</td><td><label className={`shipping-paid-check ${order.shippingPaid ? "paid" : ""}`}><input type="checkbox" checked={Boolean(order.shippingPaid)} disabled={paidBusy === order.id} onChange={() => onShippingPaid(order)}/><span>{paidBusy === order.id ? "Simpan…" : order.shippingPaid ? "Lunas" : "Belum"}</span></label></td><td>{order.proofUrl ? <button className="proof-link" onClick={() => onPreview(order, "proof")}><Icon name="external"/>Cek</button> : "—"}</td><td>{canPrintLabel(order) ? <button className="table-link button-link" onClick={() => onPreview(order, "label")}>{order.labelUrl ? "Cek label" : "Buat label"}</button> : <span className="label-missing">Lengkapi alamat</span>}</td><td><button className="icon-button" onClick={() => onEdit(order)} aria-label={`${order.legacyLocked ? "Koreksi" : "Edit"} ${order.name}`}><Icon name="edit"/></button></td></tr>)}</tbody></table></div>
  </section>;
}

function FilePreviewModal({ order, kind, onClose }: { order: Order; kind: "proof" | "label"; onClose: () => void }) {
  const query = `orderId=${encodeURIComponent(order.id)}&batch=${order.batch}&kind=${kind}`;
  const title = kind === "proof" ? "Bukti transfer" : "Label pengiriman";
  const endpoint = `/api/order-files?${query}`;
  const [previewUrl, setPreviewUrl] = useState("");
  const [mimeType, setMimeType] = useState("");
  const [previewState, setPreviewState] = useState<"loading" | "ready" | "error">("loading");
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    setPreviewUrl("");
    setMimeType("");
    setPreviewError("");
    setPreviewState("loading");
    fetch(endpoint, { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || `${title} gagal dimuat.`);
        }
        const blob = await response.blob();
        if (!blob.size || /application\/json/i.test(blob.type)) throw new Error(`${title} kosong atau tidak valid.`);
        objectUrl = URL.createObjectURL(blob);
        setMimeType(blob.type || response.headers.get("Content-Type") || "application/octet-stream");
        setPreviewUrl(objectUrl);
        setPreviewState("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setPreviewError(error instanceof Error ? error.message : `${title} gagal dimuat.`);
        setPreviewState("error");
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint, title]);

  return <div className="modal-backdrop file-modal-backdrop" onMouseDown={onClose}><section className="file-modal" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">FILE PREVIEW / {orderBatchLabel(order).toUpperCase()}</span><h2>{title} — {order.name}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div><div className={`file-preview-frame ${previewState}`}>
    {previewState === "loading" && <div className="file-preview-message"><span className="loading-ring"/><b>Memuat {title.toLowerCase()}…</b></div>}
    {previewState === "error" && <div className="file-preview-message error"><span>!</span><b>Preview gagal dibuka</b><p>{previewError}</p><a className="button outline small" href={`${endpoint}&download=1`}><Icon name="download"/>Coba download</a></div>}
    {previewState === "ready" && previewUrl && (mimeType.startsWith("image/") ? <img src={previewUrl} alt={`${title} ${order.name}`}/> : <iframe src={previewUrl} title={`${title} ${order.name}`}/>)}
  </div><div className="drawer-actions"><button type="button" className="button ghost" onClick={onClose}>Tutup</button>{previewUrl && <a className="button outline" href={previewUrl} target="_blank" rel="noreferrer"><Icon name="external"/>Buka penuh</a>}<a className="button primary" href={`${endpoint}&download=1`}><Icon name="download"/>Download {kind === "proof" ? "bukti" : "label"}</a></div></section></div>;
}

function OrderEditor({ order, products, onClose, onSave, onDelete }: { order: Order; products: Product[]; onClose: () => void; onSave: (order: Order) => Promise<void>; onDelete: (order: Order) => Promise<void> }) {
  const [draft, setDraft] = useState({ ...order, items: order.items.map((item) => ({ ...item })) }); const [busy, setBusy] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = order.id.startsWith("NEW-");
  function field(key: keyof Order, value: string) { setDraft({ ...draft, [key]: value }); }
  function updateItem(index: number, key: keyof OrderItem, value: string | number) {
    const items = draft.items.map((item, i) => i === index ? { ...item, [key]: value } : item);
    if (key === "article") {
      const product = products.find((item) => item.article === value);
      if (product && !product.sizes.includes(items[index].size)) items[index].size = product.sizes[0] || "M";
    }
    setDraft({ ...draft, items });
  }
  function sizesFor(article: string) { return products.find((item) => item.article === article)?.sizes || ["M", "L", "XL", "XXL", "Other"]; }
  const allSizes = Array.from(new Set(["M", "L", "XL", "XXL", "XXXL", "One Size", "Other", ...products.flatMap((product) => product.sizes)]));
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); await onSave(draft).finally(() => setBusy(false)); }
  async function remove() { setBusy(true); try { await onDelete(order); } finally { setBusy(false); } }
  return <>
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="drawer wide-drawer" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}>
        <div className="drawer-head"><div><span className="kicker">{order.legacyLocked ? "KOREKSI AMAN" : "MANUAL"} / BATCH {order.batch}</span><h2>{order.id.startsWith("NEW-") ? "Input order" : order.legacyLocked ? "Koreksi order" : "Edit order"}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div>
        {order.legacyLocked && <div className="safe-edit-note"><b>Data asli tidak berubah.</b><span>Koreksi disimpan di Master dan tidak menimpa Form Response atau Shipment lama.</span></div>}
        {order.proofUrl && <div className="proof-card"><div><span className="eyebrow">PAYMENT PROOF</span><b>Bukti transfer buyer tersedia.</b><small>Dibaca langsung dari Form Response. File asli tidak dipindahkan.</small></div><button type="button" className="button outline" onClick={() => setProofOpen(true)}><Icon name="external"/>Cek bukti TF</button></div>}
        <div className="form-grid"><Field label="Nama"><input required value={draft.name} onChange={(e) => field("name", e.target.value)}/></Field><Field label="Email"><input type="email" value={draft.email} onChange={(e) => field("email", e.target.value)}/></Field><Field label="WhatsApp"><input value={draft.phone || ""} onChange={(e) => field("phone", e.target.value)}/></Field><Field label="Negara"><input value={draft.country} onChange={(e) => field("country", e.target.value)}/></Field><Field label="Alamat" wide><textarea value={draft.address || ""} onChange={(e) => field("address", e.target.value)}/></Field></div>
        <div className="item-editor">
          <div className="section-title-row"><div><span className="eyebrow">ARTIKEL BUYER</span><h3>{draft.items.length} baris item</h3></div><button type="button" className="button outline small" onClick={() => setDraft({ ...draft, items: [...draft.items, { article: "", size: "M", qty: 1, stockType: "PO" }] })}><Icon name="plus"/>Tambah artikel</button></div>
          <datalist id="bqqt-article-options">{products.map((product) => <option key={product.id} value={product.article}/>)}</datalist>
          <datalist id="bqqt-size-options">{allSizes.map((size) => <option key={size} value={size}/>)}</datalist>
          {draft.items.map((item, index) => <div className="manual-item-row" key={index}>
            <span>{String(index + 1).padStart(2,"0")}</span>
            <Field label="Artikel"><input list="bqqt-article-options" required value={item.article} onChange={(e) => updateItem(index, "article", e.target.value)} placeholder="Pilih atau ketik artikel lain"/></Field>
            <Field label="Jenis"><select value={item.stockType || "PO"} onChange={(e) => updateItem(index, "stockType", e.target.value)}><option value="PO">PO</option><option value="READY_STOCK">Ready stock</option></select></Field>
            <Field label="Size"><input list="bqqt-size-options" value={item.size} onChange={(e) => updateItem(index, "size", e.target.value)} placeholder="M / XL / One Size"/></Field>
            <Field label="Qty"><input type="number" min="1" max="99" value={item.qty} onChange={(e) => updateItem(index, "qty", Number(e.target.value))}/></Field>
            <button type="button" className="icon-button danger" disabled={draft.items.length === 1} onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}><Icon name="close"/></button>
          </div>)}
        </div>
        <div className="form-grid">{order.source === "FORM" ? <Field label="Catatan dari Form" wide hint="Dibaca otomatis. Tidak diubah oleh Note Shipment."><textarea value={draft.note || ""} readOnly/></Field> : <Field label="Catatan order" wide><textarea value={draft.note || ""} onChange={(e) => field("note", e.target.value)}/></Field>}<Field label="Note Shipment (manual)" wide hint="Untuk size pengganti, gabung paket, packing, atau instruksi kirim."><textarea value={draft.shipmentNote || ""} onChange={(e) => field("shipmentNote", e.target.value)} placeholder="Contoh: Ganti XXL / gabung paket / cek alamat"/></Field></div>
        {confirmDelete && <div className="delete-confirmation"><span><Icon name="trash"/></span><div><b>Hapus order {order.name}?</b><p>{order.legacyLocked || order.source === "FORM" ? "Order dihilangkan dari CMS tanpa mengubah Form Response atau Sheet sumber." : "Order dan item duplikat ini dihapus dari BQQT PO Master."} Transaksi keuangan yang sudah terkait tidak ikut terhapus.</p></div></div>}
        <div className="drawer-actions">{!isNew && !confirmDelete && <button type="button" className="button danger-button" disabled={busy} onClick={() => setConfirmDelete(true)}><Icon name="trash"/>Hapus order</button>}<button type="button" className="button ghost" disabled={busy} onClick={() => confirmDelete ? setConfirmDelete(false) : onClose()}>{confirmDelete ? "Jangan hapus" : "Batal"}</button>{confirmDelete ? <button type="button" className="button danger-button solid" disabled={busy} onClick={remove}>{busy ? "Menghapus…" : "Ya, hapus order"}</button> : <button className="button primary" disabled={busy}>{busy ? "Menyimpan…" : order.legacyLocked ? "Simpan koreksi" : "Simpan ke Master"}</button>}</div>
      </form>
    </div>
    {proofOpen && <FilePreviewModal order={order} kind="proof" onClose={() => setProofOpen(false)}/>}
  </>;
}

function Finance({ data, setData, flash, createToken, onCreateHandled }: { data: Snapshot; setData: (data: Snapshot) => void; flash: (message: string) => void; createToken: number; onCreateHandled: () => void }) {
  const [reporting,setReporting]=useState(false);
  const [query,setQuery]=useState("");
  const [invoice,setInvoice]=useState<FinanceTransaction|null>(null);
  const invoiceOrders=Array.from(new Map([...(data.ordersAll||[]),...data.orders].map(o=>[o.id,o])).values());
  const [selected, setSelected] = useState<FinanceTransaction | null>(null);
  const [importing, setImporting] = useState(false);
  const [filePreview, setFilePreview] = useState<Order | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rateDraft, setRateDraft] = useState(String(data.financeSettings?.usdIdrRate || 17000));
  const [rateBusy, setRateBusy] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const allTransactions = data.financeAll?.transactions || data.finance.transactions;
  const batchTransactions = filter === "ALL" ? allTransactions : allTransactions.filter((item) => Number(item.batch) === Number(filter));
  const visibleTransactions = batchTransactions.filter((item) => {
    const key = financeDateKey(item.date);
    return (!dateFrom || key >= dateFrom) && (!dateTo || key <= dateTo);
  });
  const summary = summarizeFinance(visibleTransactions, filter);
  const rate = Number(data.financeSettings?.usdIdrRate || 17000);
  const report = buildFinanceReport(visibleTransactions, rate);
  const batchLabel = filter === "ALL" ? "SEMUA" : filter === "0" ? "HISTORIS 1–3" : `BATCH ${filter}`;
  const periodLabel = dateFrom || dateTo ? `${dateFrom || "AWAL"} — ${dateTo || "TERBARU"}` : "SEMUA TANGGAL";
  const filterLabel = `${batchLabel} · ${periodLabel}`;
  const financeReportUrl = `/api/reports?type=finance&batch=${encodeURIComponent(filter)}&from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`;
  const proofByOrderId = new Map(data.orders.filter((order) => order.proofUrl).map((order) => [order.id, order]));
  const ordersWithProof = data.orders.filter((order) => order.proofUrl && order.name.trim().length >= 4);

  function proofForTransaction(item: FinanceTransaction) {
    const direct = proofByOrderId.get(String(item.orderId || ""));
    if (direct) return direct;
    const reference = `${item.label} ${item.note || ""}`.trim().toLowerCase().replace(/\s+/g, " ");
    return ordersWithProof.find((order) => reference.includes(order.name.trim().toLowerCase().replace(/\s+/g, " ")));
  }

  useEffect(() => setRateDraft(String(data.financeSettings?.usdIdrRate || 17000)), [data.financeSettings?.usdIdrRate]);

  async function reload() {
    const [fresh, archive] = await Promise.all([cms("snapshot") as Promise<Snapshot>, cms("financeArchive") as Promise<FinanceArchiveResponse>]);
    setData({ ...fresh, financeAll: archive.financeAll, deferred: { ordersAll: fresh.deferred?.ordersAll === true, financeAll: false } });
  }

  async function save(transaction: FinanceTransaction, openInvoice=false) {
    try {
      const result = await cms("saveFinance", { transaction });
      if (data.mode === "live") await reload();
      else {
        const saved = { ...transaction, id: result.transactionId || transaction.id };
        const exists = allTransactions.some((item) => item.id === transaction.id);
        const transactions = exists ? allTransactions.map((item) => item.id === transaction.id ? saved : item) : [saved, ...allTransactions];
        const activeTransactions = transactions.filter((item) => Number(item.batch) === data.activeBatch);
        setData({ ...data, finance: summarizeFinance(activeTransactions, data.activeBatch), financeAll: summarizeFinance(transactions, "ALL") });
      }
      setSelected(null);
      if(openInvoice) setInvoice({...transaction,id:result.transactionId||transaction.id});
      flash(result.message || "Transaksi tersimpan.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Transaksi gagal disimpan.";
      flash(message.includes("terlalu lama") ? `${message} Popup tetap terbuka; tekan Simpan lagi dengan aman, transaksi tidak akan dobel.` : message);
    }
  }

  async function remove(transaction: FinanceTransaction) {
    try {
      const result = await cms("deleteFinance", { transactionId: transaction.id });
      const transactions = allTransactions.filter((item) => item.id !== transaction.id);
      const activeTransactions = transactions.filter((item) => Number(item.batch) === data.activeBatch);
      setData({ ...data, finance: summarizeFinance(activeTransactions, data.activeBatch), financeAll: summarizeFinance(transactions, "ALL") });
      setSelected(null);
      flash(result.message || "Transaksi berhasil dihapus.");
    } catch (error) {
      flash(error instanceof Error ? error.message : "Transaksi gagal dihapus.");
      throw error;
    }
  }

  async function saveRate(event: FormEvent) {
    event.preventDefault();
    const usdIdrRate = Number(rateDraft);
    if (!usdIdrRate || usdIdrRate < 1000) return flash("Isi kurs USD ke IDR yang benar.");
    setRateBusy(true);
    try {
      const result = await cms("saveFinanceSettings", { usdIdrRate });
      if (data.mode === "live") await reload();
      else setData({ ...data, financeSettings: { usdIdrRate } });
      setRateOpen(false);
      flash(result.message || "Kurs tersimpan.");
    } catch (error) { flash(error instanceof Error ? error.message : "Kurs gagal disimpan."); }
    finally { setRateBusy(false); }
  }

  function newTransaction() {
    const batch = filter === "ALL" ? data.activeBatch : Number(filter);
    setSelected({ id: newMutationId(), date: new Date().toISOString().slice(0,10), batch, label: "", type: "Pendapatan", currency: "IDR", idrIn: 0, idrOut: 0, usdGross: 0, fee: 0, usdOut: 0, status: "-", paymentMethod: "Manual", orderId: "", note: "" });
  }

  useEffect(() => {
    if (!createToken) return;
    newTransaction();
    onCreateHandled();
  }, [createToken]);

  return <>
    <div className="quickHead"><h1>Keuangan</h1><button className="button primary" onClick={newTransaction}><Icon name="plus"/>Transaksi</button></div>
    <div className="quickBar">
      <select aria-label="Pilih batch" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="ALL">Semua batch</option><option value="0">Historis 1–3</option>
        {data.batches.filter(b=>typeof b.number==="number").map(b=><option key={b.id} value={b.number}>Batch {b.number}</option>)}
      </select>
      <details><summary>{dateFrom||dateTo?periodLabel:"Tanggal"}</summary><div className="date-filter"><label><span>Mulai</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)}/></label><label><span>Sampai</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)}/></label>{(dateFrom || dateTo) && <button type="button" onClick={() => { setDateFrom(""); setDateTo(""); }}>Reset</button>}</div></details>
      <a href={financeReportUrl} aria-label="Unduh laporan PDF"><Icon name="download"/> PDF</a>
    </div>
    <section className="metrics-grid finance-metrics"><Metric label="Kas IDR" value={idr.format(summary.idrBalance)} note={`${idr.format(summary.idrIncome)} masuk · ${idr.format(summary.idrExpense)} keluar`} tone="acid"/><Metric label="PayPal tersedia" value={usd.format(summary.usdAvailable)} note={`${usd.format(summary.usdBalance)} saldo total`} tone="cyan"/><Metric label="Ditahan" value={usd.format(summary.usdHeld)} note={filterLabel}/><Metric label="Estimasi laba" value={idr.format(report.netProfitIdr)} note={`Kurs ${idr.format(rate)} / USD`}/></section>
    <div className="ledgerTabs">
      <button aria-pressed={!reporting} onClick={()=>setReporting(false)}>Transaksi · {visibleTransactions.length}</button>
      <button aria-pressed={reporting} onClick={()=>setReporting(true)}>Laporan{report.paypalAuditCount>0 && <em> · {report.paypalAuditCount} perlu dicek</em>}</button>
    </div>
    {reporting ? <>
    <section className="finance-report-grid">
      <article className="panel finance-report-card">
        <div className="panel-head"><div><span className="eyebrow">RINGKASAN BISNIS</span><h2>Estimasi pendapatan & biaya</h2></div><span className="status-pill active">{filterLabel}</span></div>
        <div className="report-rows">
          <ReportRow label="Pendapatan IDR" value={idr.format(report.revenueIdr)}/>
          <ReportRow label="Pendapatan USD neto" value={usd.format(report.revenueUsdNet)}/>
          <ReportRow label="Total pendapatan (estimasi IDR)" value={idr.format(report.totalRevenueIdr)} strong/>
          <ReportRow label="Biaya produksi (estimasi IDR)" value={idr.format(report.productionCostIdr)}/>
          <ReportRow label="Operasional (estimasi IDR)" value={idr.format(report.operatingCostIdr)}/>
          <ReportRow label="Refund (estimasi IDR)" value={idr.format(report.refundIdr)}/>
          <ReportRow label="Profit bersih (estimasi IDR)" value={idr.format(report.netProfitIdr)} strong/>
        </div>
      </article>

      <article className="panel finance-report-card paypal-card">
        <div className="panel-head"><div><span className="eyebrow">PAYPAL</span><h2>Saldo dan status dana</h2></div></div>
        <div className="rate-editor"><div><span>Kurs USD → IDR</span><b>{idr.format(rate)}</b></div><button type="button" className="button outline small" onClick={() => setRateOpen(true)}>Ubah kurs</button></div>
        <div className="report-rows">
          <ReportRow label="Pendapatan bruto USD" value={usd.format(summary.usdGross)}/>
          <ReportRow label="Fee PayPal tercatat" value={usd.format(summary.paypalFee)}/>
          <ReportRow label="Pendapatan neto USD" value={usd.format(summary.usdNet)}/>
          <ReportRow label="Sudah dikonversi / keluar" value={usd.format(report.convertedUsd)}/>
          <ReportRow label="Saldo PayPal total" value={usd.format(summary.usdBalance)} strong/>
          <ReportRow label="Dana ditahan" value={usd.format(summary.usdHeld)}/>
          <ReportRow label="Dana available" value={usd.format(summary.usdAvailable)} strong/>
          <ReportRow label="Perlu dicek" value={`${report.paypalAuditCount} transaksi`} alert={report.paypalAuditCount > 0}/>
        </div>
      </article>
    </section>

    <section className="panel debt-panel"><div><span className="eyebrow">MODAL & HUTANG</span><h2>Posisi pendanaan</h2></div><div className="debt-grid"><ReportRow label="Total modal" value={idr.format(report.totalCapital)}/><ReportRow label="Hutang masuk" value={idr.format(report.debtIn)}/><ReportRow label="Bayar hutang" value={idr.format(report.debtPaid)}/><ReportRow label="Sisa hutang" value={idr.format(report.remainingDebt)} strong/></div></section>

    <details className="panel paypal-audit-panel" open={report.paypalAuditCount > 0}><summary><div><span className="eyebrow">PAYPAL AUDIT</span><h2>{report.paypalAuditCount ? `${report.paypalAuditCount} transaksi perlu dicek` : "Semua transaksi PayPal terbaca"}</h2></div><span>{report.paypalRows.length} baris PayPal</span></summary><div className="table-scroll"><table><thead><tr><th>Tanggal</th><th>Transaksi</th><th>Bruto</th><th>Fee</th><th>Neto</th><th>USD Keluar</th><th>Status</th><th>Audit</th><th>Edit</th></tr></thead><tbody>{report.paypalRows.map((item) => <tr key={`audit-${item.id}`}><td>{item.date}</td><td><b>{item.label}</b><span>{item.note || item.paymentMethod}</span><button className="transaction-edit-link" onClick={() => setSelected(item)}>Edit transaksi</button></td><td>{item.usdGross ? usd.format(item.usdGross) : "—"}</td><td>{item.fee ? usd.format(item.fee) : usd.format(0)}</td><td>{item.usdGross ? usd.format(item.usdGross - item.fee) : "—"}</td><td>{item.usdOut ? usd.format(item.usdOut) : "—"}</td><td><b>{item.status}</b>{item.holdUntil && <span>Auto available {item.holdUntil}</span>}</td><td><span className={`audit-pill ${item.needsAttention ? "warning" : "ok"}`}>{item.audit}</span></td><td><button className="icon-button" onClick={() => setSelected(item)} aria-label={`Edit ${item.label}`}><Icon name="edit"/></button></td></tr>)}</tbody></table></div>{report.paypalRows.length === 0 && <div className="empty-state">Belum ada transaksi PayPal pada filter ini.</div>}</details>

    <button className="button outline" onClick={() => setImporting(true)}><Icon name="sheet"/>Import / perbaiki sheet lama</button>
    <details className="fullLedger"><summary>Tabel transaksi lengkap</summary>
    <section className="panel table-panel finance-ledger-panel"><div className="panel-head padded"><div><span className="eyebrow">TRANSACTION LEDGER</span><h2>{visibleTransactions.length} transaksi</h2></div><span className="status-pill active">{filterLabel}</span></div><div className="table-scroll"><table><thead><tr><th>Tanggal</th><th>Batch</th><th>Transaksi</th><th>Kategori</th><th>Mata uang</th><th>IDR Masuk</th><th>IDR Keluar</th><th>USD Bruto</th><th>Fee</th><th>USD Keluar</th><th>Status</th><th></th></tr></thead><tbody>{visibleTransactions.map((item) => { const proofOrder = proofForTransaction(item); return <tr key={item.id}><td>{item.date}</td><td><span className="source-pill auto">{Number(item.batch) === 0 ? "1–3" : item.batch}</span></td><td><b>{item.label}</b><span>{item.paymentMethod || "Manual"}{item.note ? ` · ${item.note}` : ""}</span>{item.correctedAt && <span className="correction-pill">KOREKSI CMS</span>}<button className="transaction-edit-link" onClick={() => setSelected(item)}>Edit transaksi</button>{eligible(item)&&<button className="transaction-edit-link invoice-trigger" onClick={()=>setInvoice(item)}>Send Invoice</button>}{proofOrder && <button className="inline-proof-link button-link" onClick={() => setFilePreview(proofOrder)}>Cek bukti TF ↗</button>}</td><td>{item.type}</td><td><b>{item.currency}</b></td><td>{item.idrIn ? idr.format(item.idrIn) : "—"}</td><td>{item.idrOut ? idr.format(item.idrOut) : "—"}</td><td>{item.usdGross ? usd.format(item.usdGross) : "—"}</td><td>{item.fee ? usd.format(item.fee) : "—"}</td><td>{item.usdOut ? usd.format(item.usdOut) : "—"}</td><td><span className={`source-pill ${item.status === "DITAHAN" ? "manual" : "auto"}`}>{item.status}</span>{item.holdUntil && <span className="hold-release-date">Auto available {item.holdUntil}</span>}</td><td><button className="icon-button" onClick={() => setSelected(item)} aria-label={`Edit ${item.label}`}><Icon name="edit"/></button></td></tr>; })}</tbody></table></div>{visibleTransactions.length === 0 && <div className="empty-state">Belum ada transaksi pada kelompok ini.</div>}</section>
    </details>
    </> : <section className="shortLedger">
      <input type="search" placeholder="Cari transaksi, metode, atau kategori" aria-label="Cari transaksi" value={query} onChange={e=>setQuery(e.target.value)}/>
      {visibleTransactions.filter(t=>[t.label,t.type,t.paymentMethod,t.note,t.date].join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(t=>{
        const proof=proofForTransaction(t);
        const amounts=[t.idrIn?("+"+idr.format(t.idrIn)):"",t.idrOut?("−"+idr.format(t.idrOut)):"",t.usdGross?("+"+usd.format(t.usdGross)):"",t.usdOut?("−"+usd.format(t.usdOut)):""].filter(Boolean);
        return <article key={t.id}>
          <button className="quickEdit" aria-label={"Edit "+t.label} onClick={()=>setSelected(t)}>
            <span><b>{t.label}</b><small>{t.date} · {t.paymentMethod||"Manual"} · {Number(t.batch)===0?"Historis":"B"+t.batch}</small></span>
            <span><b>{amounts.join(" / ")||"—"}</b><small>{t.fee?"Fee "+usd.format(t.fee):t.type}{t.status==="DITAHAN"?" · Ditahan":""}</small></span>
          </button>
          <div>{proof&&<button onClick={()=>setFilePreview(proof)}>Bukti</button>}
          {eligible(t)&&<button onClick={()=>setInvoice(t)}>Invoice ↗</button>}
          <button aria-label={"Ubah "+t.label} onClick={()=>setSelected(t)}><Icon name="edit"/></button></div>
        </article>
      })}
      <p className="noMatch">Tidak ada transaksi.</p>
    </section>}
    {invoice && <Invoice t={invoice} orders={invoiceOrders} close={()=>setInvoice(null)}/>}
    {selected && <TransactionEditor transaction={selected} batches={data.batches} orders={data.orders} onClose={() => setSelected(null)} onSave={save} onDelete={remove}/>} 
    {importing && <FinanceImporter onClose={() => setImporting(false)} onImported={async (message) => { await reload(); setImporting(false); flash(message); }} flash={flash}/>} 
    {filePreview && <FilePreviewModal order={filePreview} kind="proof" onClose={() => setFilePreview(null)}/>} 
    {rateOpen && <div className="modal-backdrop" onMouseDown={() => setRateOpen(false)}><form className="drawer compact-drawer" onSubmit={saveRate} onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">FINANCE SETTING</span><h2>Ubah kurs USD → IDR</h2></div><button type="button" className="icon-button" onClick={() => setRateOpen(false)}><Icon name="close"/></button></div><div className="form-grid"><Field label="Kurs untuk 1 USD" wide><input type="number" min="1000" step="1" value={rateDraft} onChange={(event) => setRateDraft(event.target.value)}/></Field></div><div className="drawer-actions"><button type="button" className="button ghost" onClick={() => setRateOpen(false)}>Batal</button><button className="button primary" disabled={rateBusy}>{rateBusy ? "Menyimpan…" : "Simpan kurs"}</button></div></form></div>}
  </>;
}

function ReportRow({ label, value, strong = false, alert = false }: { label: string; value: string; strong?: boolean; alert?: boolean }) {
  return <div className={`report-row ${strong ? "strong" : ""} ${alert ? "alert" : ""}`}><span>{label}</span><b>{value}</b></div>;
}

function FinanceImporter({ onClose, onImported, flash }: { onClose: () => void; onImported: (message: string) => Promise<void>; flash: (message: string) => void }) {
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState<FinanceImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  async function inspect() {
    if (!url.trim()) return flash("Tempel link Sheet Keuangan lama dulu.");
    setBusy(true);
    try { setPreview(await cms("previewFinanceImport", { financeSheetUrl: url }) as FinanceImportPreview); }
    catch (error) { flash(error instanceof Error ? error.message : "Sheet keuangan gagal dibaca."); }
    finally { setBusy(false); }
  }
  async function runImport() {
    setBusy(true);
    try { const result = await cms("importLegacyFinance", { financeSheetUrl: url }); await onImported(result.message || "Import selesai."); }
    catch (error) { flash(error instanceof Error ? error.message : "Import gagal."); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={onClose}><div className="drawer" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">SAFE IMPORT REPAIR</span><h2>Import atau perbaiki transaksi lama</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div><div className="safe-edit-note"><b>Sheet lama hanya dibaca.</b><span>Baris impor yang sudah ada diperbaiki dari angka asli. Transaksi manual CMS, order, dan Form tidak disentuh.</span></div><Field label="Link Sheet Keuangan lama" wide hint="Gunakan link Google Sheet yang memiliki tab Transaksi."><input value={url} onChange={(event) => { setUrl(event.target.value); setPreview(null); }} placeholder="https://docs.google.com/spreadsheets/d/…"/></Field>{preview && <div className="import-preview"><span>{preview.sourceName}</span><strong>{preview.totalRows} transaksi ditemukan</strong><div><p><b>{preview.historyRows}</b><small>Historis 1–3</small></p><p><b>{preview.batch4Rows}</b><small>Terdeteksi PO 4</small></p></div><small>Saldo IDR sumber: {idr.format(preview.totals.idrIn - preview.totals.idrOut)}. Periode {preview.firstDate} sampai {preview.lastDate}.</small></div>}<div className="drawer-actions"><button type="button" className="button ghost" onClick={onClose}>Batal</button>{!preview ? <button type="button" className="button primary" disabled={busy} onClick={inspect}>{busy ? "Membaca…" : "Preview transaksi"}</button> : <button type="button" className="button primary" disabled={busy} onClick={runImport}>{busy ? "Memperbaiki…" : `Import / perbaiki ${preview.totalRows} transaksi`}</button>}</div></div></div>;
}

function TransactionEditor({ transaction, batches, orders, onClose, onSave, onDelete }: { transaction: FinanceTransaction; batches: Batch[]; orders: Order[]; onClose: () => void; onSave: (item: FinanceTransaction, openInvoice?:boolean) => Promise<void>; onDelete: (item: FinanceTransaction) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [currency, setCurrency] = useState<"IDR" | "USD">(transaction.currency);
  const isNew = transaction.id.startsWith("NEW-");
  const importedCorrection = transaction.id.startsWith("FIN-IMPORT-");
  const reference = `${transaction.label} ${transaction.note || ""}`.trim().toLowerCase().replace(/\s+/g, " ");
  const proofOrder = orders.find((order) => order.proofUrl && (order.id === transaction.orderId || (order.name.trim().length >= 4 && reference.includes(order.name.trim().toLowerCase().replace(/\s+/g, " ")))));
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); const f = new FormData(event.currentTarget); const item: FinanceTransaction = { id: transaction.id, date: String(f.get("date")), batch: Number(f.get("batch")), label: String(f.get("label")), type: String(f.get("type")), currency, idrIn: currency === "IDR" ? Number(f.get("idrIn") || 0) : 0, idrOut: currency === "IDR" ? Number(f.get("idrOut") || 0) : 0, usdGross: currency === "USD" ? Number(f.get("usdGross") || 0) : 0, fee: currency === "USD" ? Number(f.get("fee") || 0) : 0, usdOut: currency === "USD" ? Number(f.get("usdOut") || 0) : 0, status: currency === "USD" ? String(f.get("status") || "-") : "-", paymentMethod: String(f.get("paymentMethod") || "Manual"), orderId: String(f.get("orderId") || ""), note: String(f.get("note") || ""), correctedAt: transaction.correctedAt }; const openInvoice=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="invoice";
    if(openInvoice&&!eligible(item)){setBusy(false);alert("Pilih Pendapatan atau Pendapatan kaos, isi nominal masuk dan kosongkan pengeluaran.");return}
    await onSave(item,openInvoice).finally(() => setBusy(false)); }
  async function remove() { setBusy(true); try { await onDelete(transaction); } finally { setBusy(false); } }
  return <div className="modal-backdrop" onMouseDown={onClose}><form className="drawer" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">{importedCorrection ? "KOREKSI HISTORIS" : "MANUAL FINANCE"}</span><h2>{transaction.id.startsWith("NEW-") ? "Tambah transaksi" : "Edit transaksi"}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div><div className="safe-edit-note"><b>{importedCorrection ? "Sheet keuangan lama tetap aman." : "Tidak terhubung ke harga Form."}</b><span>{importedCorrection ? "Koreksi disimpan di Master dan tidak akan ditimpa saat import ulang." : "Isi nominal sesuai pembayaran yang benar-benar terjadi."}</span></div>{proofOrder?.proofUrl && <div className="proof-card compact"><div><span className="eyebrow">BUKTI TRANSFER BUYER</span><b>{proofOrder.name}</b><small>Dicocokkan dari order Form Batch {proofOrder.batch}.</small></div><a className="button outline" href={proofOrder.proofUrl} target="_blank" rel="noreferrer"><Icon name="external"/>Lihat bukti</a></div>}<div className="form-grid"><Field label="Tanggal"><input name="date" type="date" defaultValue={transaction.date} required/></Field><Field label="Kelompok batch"><select name="batch" defaultValue={String(transaction.batch)}><option value="0">Historis 1–3</option>{batches.filter((batch) => typeof batch.number === "number").map((batch) => <option key={batch.id} value={batch.number}>Batch {batch.number}</option>)}</select></Field><Field label="Mata uang"><select value={currency} onChange={(e) => setCurrency(e.target.value as "IDR" | "USD")}><option>IDR</option><option>USD</option></select></Field><Field label="Kategori"><select name="type" defaultValue={transaction.type}><option>Pendapatan</option><option>Pendapatan kaos</option><option>Ongkir masuk</option><option>Biaya Produksi</option><option>Biaya produksi</option><option>Biaya pengiriman</option><option>Operasional</option><option>Refund</option><option>Modal</option><option>Hutang Masuk</option><option>Hutang masuk</option><option>Bayar Hutang</option><option>Hutang keluar</option><option>Transfer / Konversi</option><option>Lainnya</option></select></Field><Field label="Metode"><select name="paymentMethod" defaultValue={transaction.paymentMethod || "Manual"}><option>BCA</option><option>PayPal</option><option>Tunai</option><option>Manual</option></select></Field><Field label="Nama transaksi" wide><input name="label" defaultValue={transaction.label} placeholder="Order buyer / ongkir / biaya produksi" required/></Field><Field label="Order terkait" wide hint="Pilih sekali. Simpan & Preview Invoice langsung memakai buyer dan artikel order ini."><select name="orderId" defaultValue={transaction.orderId || ""}><option value="">Tidak dikaitkan</option>{orders.map((order) => <option key={order.id} value={order.id}>{order.name} · {order.id}</option>)}</select></Field>{currency === "IDR" ? <><Field label="IDR masuk"><input name="idrIn" type="number" min="0" defaultValue={transaction.idrIn}/></Field><Field label="IDR keluar"><input name="idrOut" type="number" min="0" defaultValue={transaction.idrOut}/></Field></> : <><Field label="USD bruto"><input name="usdGross" type="number" min="0" step="0.01" defaultValue={transaction.usdGross}/></Field><Field label="Fee PayPal"><input name="fee" type="number" min="0" step="0.01" defaultValue={transaction.fee}/></Field><Field label="USD keluar"><input name="usdOut" type="number" min="0" step="0.01" defaultValue={transaction.usdOut}/></Field><Field label="Status PayPal"><select name="status" defaultValue={transaction.status}><option>AVAILABLE</option><option>DITAHAN</option><option>-</option></select></Field></>}<Field label="Catatan" wide><textarea name="note" defaultValue={transaction.note || ""} placeholder="Catatan opsional"/></Field></div>{confirmDelete && <div className="delete-confirmation"><span><Icon name="trash"/></span><div><b>Hapus transaksi ini?</b><p>“{transaction.label}” akan dihapus dari Master dan saldo langsung dihitung ulang. Sheet keuangan lama tetap tidak berubah.</p></div></div>}<div className="drawer-actions inv-actions">{!isNew && !confirmDelete && <button type="button" className="button danger-button" disabled={busy} onClick={() => setConfirmDelete(true)}><Icon name="trash"/>Hapus</button>}<button type="button" className="button ghost" disabled={busy} onClick={() => confirmDelete ? setConfirmDelete(false) : onClose()}>{confirmDelete ? "Jangan hapus" : "Batal"}</button>{confirmDelete ? <button type="button" className="button danger-button solid" disabled={busy} onClick={remove}>{busy ? "Menghapus…" : "Ya, hapus permanen"}</button> : <button className="button primary" disabled={busy}>{busy ? "Menyimpan…" : importedCorrection ? "Simpan koreksi" : "Simpan transaksi"}</button>}{!confirmDelete && <button type="submit" value="invoice" name="preview" className="button outline" disabled={busy}>Simpan &amp; Preview Invoice</button>}</div></form></div>;
}

function GenerateBatch({ data, setData, navigate, flash }: { data: Snapshot; setData: (data: Snapshot) => void; navigate: (view: View) => void; flash: (message: string) => void }) {
  const nextNumber = Math.max(4, ...data.batches.map((batch) => Number(batch.number) || 0)) + 1;
  const [batchNo, setBatchNo] = useState(String(nextNumber)); const [name, setName] = useState(`PO Batch ${nextNumber}`); const [closeDate, setCloseDate] = useState(""); const [busy, setBusy] = useState(false); const [busyText, setBusyText] = useState("");
  const [products, setProducts] = useState<ProductDraft[]>([emptyProductDraft()]);
  function updateProduct(index: number, key: "code" | "name" | "kind" | "color" | "priceIdr" | "priceUsd" | "sizes", value: string) { setProducts((current) => current.map((item, i) => i === index ? { ...item, [key]: value } : item)); }
  function selectPhoto(index: number, file: File | null) {
    setProducts((current) => current.map((item, i) => {
      if (i !== index) return item;
      if (item.photoPreview) URL.revokeObjectURL(item.photoPreview);
      return { ...item, photo: file, photoPreview: file ? URL.createObjectURL(file) : "" };
    }));
  }
  function removeProduct(index: number) {
    const target = products[index];
    if (target?.photoPreview) URL.revokeObjectURL(target.photoPreview);
    setProducts((current) => current.filter((_, i) => i !== index));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (products.some((product) => !product.code.trim() || !product.name.trim() || !product.kind.trim() || !product.color.trim())) return flash("Code, nama, jenis, dan warna artikel wajib lengkap.");
    setBusy(true);
    try {
      const prepared = [];
      for (let index = 0; index < products.length; index += 1) {
        const product = products[index];
        setBusyText(product.photo ? `Upload foto ${index + 1}/${products.length}…` : `Menyiapkan artikel ${index + 1}/${products.length}…`);
        const image = product.photo ? await uploadProductPhoto(product.photo, Number(batchNo), product.code) : {};
        prepared.push({ code: product.code.trim(), name: product.name.trim(), kind: product.kind.trim(), color: product.color.trim(), priceIdr: Number(product.priceIdr), priceUsd: Number(product.priceUsd), sizes: product.sizes.split(",").map((size) => size.trim()).filter(Boolean), imageFileId: image.imageFileId || "", imageUrl: image.imageUrl || "" });
      }
      setBusyText("Membuat Form…");
      const result = await cms("createBatch", { batchNo: Number(batchNo), name, closeDate, products: prepared });
      const batch: Batch = result.batch || { id: `batch-${batchNo}`, number: Number(batchNo), name, status: "DRAFT", orders: 0, items: 0, formUrl: "", sheetUrl: "", color: "#eaff00", note: "Preview lokal — belum dibuat di Google Drive." };
      products.forEach((product) => product.photoPreview && URL.revokeObjectURL(product.photoPreview));
      setData({ ...data, batches: [...data.batches, batch] });
      flash(result.message || "Batch berhasil dibuat.");
      navigate("batches");
    } catch (error) { flash(error instanceof Error ? error.message : "Generate batch gagal."); }
    finally { setBusy(false); setBusyText(""); }
  }
  const photoCount = products.filter((product) => product.photo).length;
  return <><PageTitle kicker="BATCH FACTORY" title="Generate Form PO baru." copy="Sistem menyalin Form Batch 4 tanpa mengubah aslinya, lalu menaruh respons batch baru sebagai tab baru di satu BQQT PO Master."/><form className="generator-layout" onSubmit={submit}><div className="generator-main"><section className="panel form-section"><div className="section-number">01</div><div className="section-content"><h2>Identitas batch</h2><p>Nama ini dipakai di Form dan daftar batch.</p><div className="form-grid"><Field label="Nomor batch"><input min="5" type="number" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} required/></Field><Field label="Tanggal tutup"><input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)}/></Field><Field label="Nama batch" wide><input value={name} onChange={(e) => setName(e.target.value)} required/></Field></div></div></section><section className="panel form-section"><div className="section-number">02</div><div className="section-content"><div className="section-title-row"><div><h2>Artikel PO</h2><p>Foto dan identitas artikel otomatis masuk ke pilihan Google Form.</p></div><button type="button" className="button outline small" onClick={() => setProducts((current) => [...current, emptyProductDraft()])}><Icon name="plus"/>Artikel</button></div><datalist id="product-kind-options"><option value="Tee"/><option value="Longsleeve"/><option value="Hoodie"/><option value="Crewneck"/><option value="Jacket"/><option value="Hat"/><option value="Totebag"/></datalist><div className="product-stack">{products.map((product, index) => <div className="product-row" key={index}><span className="product-index">{String(index + 1).padStart(2,"0")}</span><div className="product-editor"><label className={`product-photo ${product.photoPreview ? "has-photo" : ""}`}><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={(event) => selectPhoto(index, event.target.files?.[0] || null)}/>{product.photoPreview ? <img src={product.photoPreview} alt={`Preview ${product.name || "artikel"}`}/> : <span><Icon name="plus"/><b>Upload foto</b><small>JPG, PNG, WebP</small></span>}</label><div className="form-grid product-fields"><Field label="Code"><input value={product.code} onChange={(e) => updateProduct(index,"code",e.target.value)} placeholder="Bqqt 028" required/></Field><Field label="Jenis"><input list="product-kind-options" value={product.kind} onChange={(e) => updateProduct(index,"kind",e.target.value)} placeholder="Tee / Hoodie" required/></Field><Field label="Nama / desain" wide><input value={product.name} onChange={(e) => updateProduct(index,"name",e.target.value)} placeholder="RAMPAGE" required/></Field><Field label="Warna"><input value={product.color} onChange={(e) => updateProduct(index,"color",e.target.value)} placeholder="Black" required/></Field><Field label="Size"><input value={product.sizes} onChange={(e) => updateProduct(index,"sizes",e.target.value)} placeholder="M, L, XL, XXL" required/></Field><Field label="Harga IDR"><input value={product.priceIdr} onChange={(e) => updateProduct(index,"priceIdr",e.target.value)} inputMode="numeric"/></Field><Field label="Harga USD"><input value={product.priceUsd} onChange={(e) => updateProduct(index,"priceUsd",e.target.value)} inputMode="decimal"/></Field></div></div>{products.length > 1 && <button type="button" className="icon-button danger" onClick={() => removeProduct(index)}><Icon name="close"/></button>}</div>)}</div></div></section></div><aside className="panel generate-summary"><span className="eyebrow">WILL BE CREATED</span><h2>Batch {batchNo || "—"}</h2><div className="create-list"><CreateItem icon="form" title="Google Form" text="Pilihan + foto artikel"/><CreateItem icon="sheet" title={`Tab FORM_B${batchNo || "X"}`} text="Di BQQT PO Master"/><CreateItem icon="layers" title="Produk & batch" text="Masuk dropdown CMS"/><CreateItem icon="money" title="Finance kosong" text="Siap dicatat per batch"/></div><div className="summary-count"><span>ARTIKEL / FOTO</span><b>{products.length} / {photoCount}</b></div><button className="button primary wide" disabled={busy}>{busy ? busyText || "Memproses…" : "Generate batch"}</button><small>Foto otomatis dikecilkan. Form dan file lama tidak diubah.</small></aside></form></>;
}

function CreateItem({ icon, title, text }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; text: string }) { return <div><span><Icon name={icon}/></span><p><b>{title}</b><small>{text}</small></p><Icon name="check"/></div>; }

function Settings({ data, refresh, flash }: { data: Snapshot; refresh: () => Promise<void>; flash: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); const f = new FormData(event.currentTarget); try { const result = await cms("registerSources", { v1SheetUrl: f.get("v1SheetUrl"), batch4FormUrl: f.get("batch4FormUrl"), batch4SheetUrl: f.get("batch4SheetUrl") }); flash(result.message || "Sumber data terdaftar."); await refresh(); } catch (error) { flash(error instanceof Error ? error.message : "Pengaturan gagal disimpan."); } finally { setBusy(false); } }
  return <><PageTitle kicker="GOOGLE CONNECTION" title="Aktifkan CMS mulai Batch 4." copy="Hubungkan Form dan Sheet yang sedang berjalan. CMS membacanya tanpa mengubah data, formula, atau Apps Script lama."/><div className="settings-grid"><form className="panel settings-form" onSubmit={submit}><div className="panel-head"><div><span className="eyebrow">SOURCE MAPPING</span><h2>Sumber order</h2></div><span className={`status-pill ${data.connection.configured ? "active" : "draft"}`}>{data.connection.configured ? "CONNECTED" : "NOT CONNECTED"}</span></div><div className="form-grid"><Field label="Sheet V1 — Batch 1–3" wide hint="Opsional. Hanya untuk arsip gabungan lama."><input name="v1SheetUrl" placeholder="https://docs.google.com/spreadsheets/d/…"/></Field><Field label="Form Batch 4 — link editor" wide hint="Wajib URL docs.google.com/forms/d/.../edit. Jangan gunakan forms.gle."><input name="batch4FormUrl" placeholder="https://docs.google.com/forms/d/…/edit" required/></Field><Field label="Sheet V2 — Batch 4" wide hint="READ ONLY. Shipment, formula, dan Apps Script lama tidak disentuh."><input name="batch4SheetUrl" placeholder="https://docs.google.com/spreadsheets/d/…" required/></Field></div><div className="settings-actions"><button className="button primary" disabled={busy}>{busy ? "Mengaktifkan…" : "Aktifkan CMS Batch 4"}</button></div></form><aside className="panel setup-guide"><span className="eyebrow">SAFETY STATUS</span><h2>{data.connection.message}</h2><div className="checklist"><CheckLine done title="Keuangan manual" text="Form tidak pernah membuat transaksi."/><CheckLine done title="Data lama aman" text="Form response dan Shipment hanya dibaca."/><CheckLine done={data.connection.configured} title="BQQT PO Master" text={data.connection.configured ? "Batch 4 hybrid aktif." : "Dibuat saat koneksi disimpan."}/><CheckLine done={data.connection.legacyReadOnly} title="Apps Script shipping" text="Tetap bekerja di file asal."/></div>{data.connection.cutoverAt && <p className="cutover-time">CMS dimulai: {new Date(data.connection.cutoverAt).toLocaleString("id-ID")}</p>}{data.connection.masterIndexUrl && <a className="button outline wide" href={data.connection.masterIndexUrl} target="_blank" rel="noreferrer">Buka BQQT PO Master <Icon name="external"/></a>}</aside></div><section className="migration-note"><div className="note-mark">✓</div><div><b>Mulai sekarang</b><p>Respons Form Batch 4 tetap masuk seperti biasa. Input manual, koreksi, dan transaksi keuangan berikutnya dikerjakan lewat CMS.</p></div></section></>;
}

function CheckLine({ done, title, text }: { done: boolean; title: string; text: string }) { return <div className="check-line"><span className={done ? "done" : "pending"}>{done ? <Icon name="check"/> : "…"}</span><div><b>{title}</b><p>{text}</p></div></div>; }

function Field({ label, hint, wide = false, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) { return <label className={`field ${wide ? "wide" : ""}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }

function DashboardSkeleton() { return <div className="skeleton-wrap"><div className="skeleton title"/><div className="metrics-grid"><i/><i/><i/><i/></div><div className="skeleton body"/></div>; }

function LoadFailure({ message, retry }: { message: string; retry: () => void }) {
  return <section className="panel load-failure"><span>!</span><h2>Data belum berhasil dimuat.</h2><p>{message}</p><button className="button primary" onClick={retry}><Icon name="sync"/>Coba lagi</button></section>;
}

