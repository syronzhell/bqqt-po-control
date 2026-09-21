"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import type { Batch, FinanceSummary, FinanceTransaction, Order, OrderItem, Product, Snapshot, View } from "@/lib/types";

type ProductDraft = { name: string; priceIdr: string; priceUsd: string; sizes: string };
type FinanceImportPreview = { sourceName: string; totalRows: number; historyRows: number; batch4Rows: number; firstDate: string; lastDate: string; totals: { idrIn: number; idrOut: number; usdGross: number; fee: number; usdOut: number } };

const nav: { id: View; label: string; icon: Parameters<typeof Icon>[0]["name"] }[] = [
  { id: "overview", label: "Overview", icon: "grid" },
  { id: "batches", label: "Batch PO", icon: "layers" },
  { id: "orders", label: "Order & Shipment", icon: "orders" },
  { id: "finance", label: "Keuangan", icon: "money" },
];

async function cms(action: string, payload: Record<string, unknown> = {}) {
  const response = await fetch("/api/cms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });
  const data = await response.json();
  if (!response.ok || data.ok === false) throw new Error(data.message || "Aksi gagal.");
  return data;
}

const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

function summarizeFinance(transactions: FinanceTransaction[], batch: number | string): FinanceSummary {
  const totals = transactions.reduce((sum, item) => ({ idrIncome: sum.idrIncome + item.idrIn, idrExpense: sum.idrExpense + item.idrOut, usdGross: sum.usdGross + item.usdGross, paypalFee: sum.paypalFee + item.fee, usdOut: sum.usdOut + item.usdOut, usdHeld: sum.usdHeld + (item.status === "DITAHAN" ? item.usdGross - item.fee : 0) }), { idrIncome: 0, idrExpense: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdHeld: 0 });
  const usdBalance = totals.usdGross - totals.paypalFee - totals.usdOut;
  return { batch, ...totals, idrBalance: totals.idrIncome - totals.idrExpense, usdNet: totals.usdGross - totals.paypalFee, usdBalance, usdAvailable: usdBalance - totals.usdHeld, transactions };
}

export default function Home() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>("overview");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [mobileNav, setMobileNav] = useState(false);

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
        setSnapshot(data);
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
        setView("generate");
        return { staged: true, nextStep: "Review batch details and products, then press Generate batch." };
      },
    }, { signal: lifecycle.signal })).catch(() => undefined);
    return () => lifecycle.abort();
  }, [authenticated]);

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3400);
  }

  async function refresh() {
    setBusy(true);
    try {
      const data = await cms("snapshot") as Snapshot;
      setSnapshot(data);
    } catch (error) {
      flash(error instanceof Error ? error.message : "Sinkronisasi gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
    setSnapshot(null);
  }

  if (!authChecked) return <Splash />;
  if (!authenticated) return <Login onSuccess={() => setAuthenticated(true)} />;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark">B</div>
          <div><strong>BQQT PO</strong><span>CONTROL / 0293</span></div>
          <button className="icon-button mobile-only" onClick={() => setMobileNav(false)} aria-label="Tutup menu"><Icon name="close" /></button>
        </div>
        <nav className="nav-list">
          <span className="nav-caption">WORKSPACE</span>
          {nav.map((item) => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setMobileNav(false); }}><Icon name={item.icon} /><span>{item.label}</span></button>)}
          <span className="nav-caption nav-gap">SYSTEM</span>
          <button className={view === "settings" ? "active" : ""} onClick={() => { setView("settings"); setMobileNav(false); }}><Icon name="settings" /><span>Pengaturan</span></button>
        </nav>
        <div className="sidebar-footer">
          <div className="connection-line"><span className={`status-dot ${snapshot?.mode === "live" ? "live" : "demo"}`} /><div><strong>{snapshot?.mode === "live" ? "Master connected" : "Demo mode"}</strong><span>{snapshot?.mode === "live" ? "Legacy read only" : "Belum terhubung"}</span></div></div>
          <button className="logout-button" onClick={logout}><Icon name="logout" />Keluar</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button mobile-only" onClick={() => setMobileNav(true)} aria-label="Buka menu"><Icon name="menu" /></button><span className="crumb">PERSONAL BQQT / <b>PO CONTROL</b></span></div>
          <div className="top-actions"><button className="button ghost" onClick={refresh} disabled={busy}><Icon name="sync" />{busy ? "Syncing…" : "Sync"}</button><button className="button primary" onClick={() => setView("generate")}><Icon name="plus" />Generate batch</button></div>
        </header>

        {notice && <div className="toast"><Icon name="check" />{notice}</div>}
        <div className="page-wrap">
          {!snapshot ? <DashboardSkeleton /> : <>
            {view === "overview" && <Overview data={snapshot} onNavigate={setView} />}
            {view === "batches" && <Batches data={snapshot} setData={setSnapshot} flash={flash} />}
            {view === "orders" && <Orders data={snapshot} setData={setSnapshot} flash={flash} />}
            {view === "finance" && <Finance data={snapshot} setData={setSnapshot} flash={flash} />}
            {view === "generate" && <GenerateBatch data={snapshot} setData={setSnapshot} navigate={setView} flash={flash} />}
            {view === "settings" && <Settings data={snapshot} refresh={refresh} flash={flash} />}
          </>}
        </div>
      </main>
    </div>
  );
}

function Splash() {
  return <div className="splash"><div className="brand-mark large">B</div><span>LOADING CONTROL ROOM</span></div>;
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
  return <main className="login-page"><section className="login-panel"><div className="login-brand"><div className="brand-mark large">B</div><div><span>PERSONAL BQQT</span><strong>PO CONTROL</strong></div></div><div className="login-copy"><p>ADMIN WORKSPACE / 0293</p><h1>Batch masuk.<br/>Data tetap rapi.</h1><span>Generate Form, periksa Shipment, dan hitung keuangan per batch dari satu dashboard.</span></div><div className="login-stripes" aria-hidden="true"><i/><i/><i/><i/></div></section><section className="login-form-wrap"><form className="login-form" onSubmit={submit}><div><span className="kicker">SECURE AREA</span><h2>Masuk dashboard</h2><p>Gunakan akun admin CMS. Login Google hanya diperlukan sekali saat memasang Apps Script.</p></div><label>Username<input name="username" autoComplete="username" defaultValue="bqqtadmin" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label>{error && <div className="error-box">{error}</div>}<button className="button primary wide" disabled={busy}>{busy ? "Memeriksa…" : "Masuk"}</button><small>Default lokal: bqqtadmin / bqqt-demo. Ganti di Vercel Environment Variables.</small></form></section></main>;
}

function PageTitle({ kicker, title, copy, actions }: { kicker: string; title: string; copy: string; actions?: React.ReactNode }) {
  return <div className="page-title"><div><span className="kicker">{kicker}</span><h1>{title}</h1><p>{copy}</p></div>{actions && <div className="title-actions">{actions}</div>}</div>;
}

function Metric({ label, value, note, tone = "dark" }: { label: string; value: string; note: string; tone?: "dark" | "acid" | "cyan" }) {
  return <div className={`metric-card ${tone}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function Overview({ data, onNavigate }: { data: Snapshot; onNavigate: (view: View) => void }) {
  const active = data.batches.find((batch) => Number(batch.number) === data.activeBatch) || data.batches.at(-1);
  const max = Math.max(...data.recap.map((item) => item.total), 1);
  return <>
    <PageTitle kicker="LIVE OPERATIONS" title={`Batch ${data.activeBatch} sedang jalan.`} copy="Form lama terus terbaca. Manual order, koreksi, dan keuangan baru dikelola dari BQQT PO Master." actions={<button className="button outline" onClick={() => onNavigate("orders")}>Buka order <span>→</span></button>} />
    {data.mode === "demo" && <div className="demo-banner"><b>PREVIEW MODE</b><span>Angka struktur berasal dari workbook yang lo kirim, tetapi identitas buyer dianonimkan. Hubungkan Apps Script untuk data live.</span><button onClick={() => onNavigate("settings")}>Hubungkan sekarang</button></div>}
    <section className="metrics-grid"><Metric label={`ORDER BATCH ${data.activeBatch}`} value={String(active?.orders || data.orders.length)} note="Form + input manual"/><Metric label="ITEM TERHITUNG" value={String(active?.items || data.recap.reduce((sum, item) => sum + item.total, 0))} note="Berdasarkan item aktual" tone="acid"/><Metric label="SALDO IDR" value={idr.format(data.finance.idrBalance)} note="Keuangan manual"/><Metric label="SALDO USD" value={usd.format(data.finance.usdBalance)} note="Keuangan manual" tone="cyan"/></section>
    <section className="dashboard-grid">
      <article className="panel recap-panel"><div className="panel-head"><div><span className="eyebrow">PRODUCTION RECAP</span><h2>Artikel per ukuran</h2></div><button className="text-button" onClick={() => onNavigate("orders")}>Lihat detail →</button></div><div className="bars">{data.recap.slice(0,6).map((item) => <div className="bar-row" key={item.article}><div><span>{item.article}</span><b>{item.total}</b></div><div className="bar-track"><i style={{ width: `${Math.max(8, item.total / max * 100)}%` }}/></div><small>M {item.M || 0} · L {item.L || 0} · XL {item.XL || 0} · XXL {item.XXL || 0} · Other {item.OTHER || 0}</small></div>)}</div></article>
      <article className="panel active-panel"><div className="batch-number">0{data.activeBatch}</div><span className="status-pill active">ACCEPTING RESPONSES</span><h2>{active?.name || `PO Batch ${data.activeBatch}`}</h2><p>{active?.note || "Batch aktif terhubung ke Form dan Sheet."}</p><div className="resource-buttons"><a className={!active?.formUrl ? "disabled" : ""} href={active?.formUrl || "#"} target="_blank" rel="noreferrer"><Icon name="form"/>Buyer Form<Icon name="external"/></a><a className={!active?.sheetUrl ? "disabled" : ""} href={active?.sheetUrl || "#"} target="_blank" rel="noreferrer"><Icon name="sheet"/>Google Sheet<Icon name="external"/></a></div></article>
    </section>
    <section className="panel workflow-panel"><div className="panel-head"><div><span className="eyebrow">NEXT BATCH FLOW</span><h2>Satu Form baru, tetap satu Master</h2></div><button className="button primary" onClick={() => onNavigate("generate")}><Icon name="plus"/>Generate next batch</button></div><div className="steps"><Step n="01" title="Isi batch & artikel" text="Nama, harga, size, tanggal tutup."/><Step n="02" title="Copy Form Batch 4" text="Form lama tidak disentuh."/><Step n="03" title="Sambung ke Master" text="Respons punya tab FORM_B5, B6, dan seterusnya."/><Step n="04" title="Kelola dari CMS" text="Order, item, dan finance terfilter per batch."/></div></section>
  </>;
}

function Step({ n, title, text }: { n: string; title: string; text: string }) { return <div className="step"><span>{n}</span><h3>{title}</h3><p>{text}</p></div>; }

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
  return <><PageTitle kicker="BATCH DIRECTORY" title="Semua PO, satu pintu." copy="Batch 4 langsung bisa dipakai dalam mode hybrid. Form lama terus masuk, data baru dikelola dari Master."/><div className="batch-list">{data.batches.map((batch, index) => <article className="batch-card" key={batch.id}><div className="batch-color" style={{ background: batch.color }}/><div className="batch-main"><span className={`status-pill ${batch.status.toLowerCase()}`}>{batch.status}</span>{batch.sourceMode === "LEGACY_READ_ONLY" && <span className="read-only-pill">HYBRID AMAN</span>}<h2>{batch.name}</h2><p>{batch.note}</p></div><div className="batch-stat"><span>ORDER</span><b>{batch.orders}</b></div><div className="batch-stat"><span>ITEM</span><b>{batch.items}</b></div><div className="batch-links"><a className={!batch.formUrl ? "disabled" : ""} href={batch.formUrl || "#"} target="_blank" rel="noreferrer"><Icon name="form"/>Form</a><a className={!batch.sheetUrl ? "disabled" : ""} href={batch.sheetUrl || "#"} target="_blank" rel="noreferrer"><Icon name="sheet"/>Sheet</a>{batch.sourceMode === "MASTER" && typeof batch.number === "number" && batch.status === "DRAFT" && <button disabled={busy === batch.number} onClick={() => changeStatus(batch,"ACTIVE")}>Aktifkan</button>}{batch.sourceMode === "MASTER" && typeof batch.number === "number" && batch.status === "ACTIVE" && <button disabled={busy === batch.number} onClick={() => changeStatus(batch,"CLOSED")}>Tutup</button>}</div><span className="batch-index">{String(index + 1).padStart(2,"0")}</span></article>)}</div><div className="migration-note"><div className="note-mark">!</div><div><b>Aturan transisi Batch 4</b><p>Form dan shipment lama hanya dibaca. Manual order, koreksi, dan seluruh transaksi keuangan baru masuk ke Master.</p></div></div></>;
}

function Orders({ data, setData, flash }: { data: Snapshot; setData: (data: Snapshot) => void; flash: (message: string) => void }) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("ALL");
  const [selected, setSelected] = useState<Order | null>(null);
  const filtered = useMemo(() => data.orders.filter((order) => (source === "ALL" || (source === "FORM" ? order.source === "FORM" : order.source !== "FORM")) && `${order.name} ${order.email} ${order.article} ${order.country}`.toLowerCase().includes(query.toLowerCase())), [data.orders, query, source]);
  async function save(order: Order) {
    const normalized = { ...order, article: order.items.map((item) => item.article).join(", "), size: order.items.map((item) => item.size).join(", "), qty: order.items.reduce((sum, item) => sum + Number(item.qty || 0), 0) };
    const result = await cms("updateOrder", { order: normalized });
    const saved = { ...normalized, id: result.orderId || normalized.id };
    const exists = data.orders.some((item) => item.id === order.id);
    setData({ ...data, orders: exists ? data.orders.map((item) => item.id === order.id ? saved : item) : [saved, ...data.orders] });
    setSelected(null); flash(data.mode === "demo" ? "Tersimpan di preview. Hubungkan Google untuk data asli." : result.message || "Order tersimpan di Master.");
  }
  function createManual() {
    const first = data.products[0];
    setSelected({ id: `NEW-${Date.now()}`, batch: data.activeBatch, source: "MANUAL", name: "", email: "", phone: "", address: "", country: "", article: first?.article || "", size: first?.sizes[0] || "M", qty: 1, shipping: "pending", note: "", legacyLocked: false, items: [{ article: first?.article || "", size: first?.sizes[0] || "M", qty: 1 }] });
  }
  return <><PageTitle kicker="ORDER & SHIPMENT" title={`Batch ${data.activeBatch}: ${data.orders.length} order.`} copy="Form Batch 4 terus terbaca. Koreksi order lama disimpan terpisah, jadi data asli tidak berubah." actions={<button className="button primary" onClick={createManual}><Icon name="plus"/>Input manual</button>}/><section className="panel table-panel"><div className="table-toolbar"><div className="search-box"><Icon name="search"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, email, artikel…"/></div><div className="segmented"><button className={source === "ALL" ? "active" : ""} onClick={() => setSource("ALL")}>Semua</button><button className={source === "FORM" ? "active" : ""} onClick={() => setSource("FORM")}>Form</button><button className={source === "MANUAL" ? "active" : ""} onClick={() => setSource("MANUAL")}>Manual</button></div></div><div className="table-scroll"><table><thead><tr><th>Buyer</th><th>Sumber</th><th>Negara</th><th>Artikel</th><th>Size</th><th>Qty</th><th>Label</th><th></th></tr></thead><tbody>{filtered.map((order) => <tr key={order.id}><td><b>{order.name}</b><span>{order.email}</span></td><td><span className={`source-pill ${order.source === "FORM" ? "auto" : "manual"}`}>{order.source}</span>{order.hasOverride ? <span className="locked-text">KOREKSI CMS</span> : order.legacyLocked && <span className="locked-text">SUMBER LAMA</span>}</td><td>{order.country}</td><td className="article-cell">{order.items.map((item, index) => <span className="item-line" key={`${item.article}-${item.size}-${index}`}>{item.qty}× {item.article}</span>)}</td><td>{order.items.map((item, index) => <b className="item-line" key={`${item.article}-${item.size}-${index}`}>{item.size || "—"}</b>)}</td><td>{order.qty}</td><td>{order.labelUrl ? <a className="table-link" href={order.labelUrl} target="_blank" rel="noreferrer">Buka</a> : "—"}</td><td><button className="icon-button" onClick={() => setSelected(order)} aria-label={`${order.legacyLocked ? "Koreksi" : "Edit"} ${order.name}`}><Icon name="edit"/></button></td></tr>)}</tbody></table></div>{filtered.length === 0 && <div className="empty-state">Tidak ada order yang cocok.</div>}</section>{selected && <OrderEditor order={selected} products={data.products} onClose={() => setSelected(null)} onSave={save}/>}</>;
}

function OrderEditor({ order, products, onClose, onSave }: { order: Order; products: Product[]; onClose: () => void; onSave: (order: Order) => Promise<void> }) {
  const [draft, setDraft] = useState({ ...order, items: order.items.map((item) => ({ ...item })) }); const [busy, setBusy] = useState(false);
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
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); await onSave(draft).finally(() => setBusy(false)); }
  return <div className="modal-backdrop" onMouseDown={onClose}><form className="drawer wide-drawer" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">{order.legacyLocked ? "KOREKSI AMAN" : "MANUAL"} / BATCH {order.batch}</span><h2>{order.id.startsWith("NEW-") ? "Input order" : order.legacyLocked ? "Koreksi order" : "Edit order"}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div>{order.legacyLocked && <div className="safe-edit-note"><b>Data asli tidak berubah.</b><span>Koreksi ini hanya dipakai oleh dashboard dan recap CMS.</span></div>}<div className="form-grid"><Field label="Nama"><input required value={draft.name} onChange={(e) => field("name", e.target.value)}/></Field><Field label="Email"><input type="email" value={draft.email} onChange={(e) => field("email", e.target.value)}/></Field><Field label="WhatsApp"><input value={draft.phone || ""} onChange={(e) => field("phone", e.target.value)}/></Field><Field label="Negara"><input value={draft.country} onChange={(e) => field("country", e.target.value)}/></Field><Field label="Alamat" wide><textarea value={draft.address || ""} onChange={(e) => field("address", e.target.value)}/></Field></div><div className="item-editor"><div className="section-title-row"><div><span className="eyebrow">ARTIKEL BUYER</span><h3>{draft.items.length} baris item</h3></div><button type="button" className="button outline small" onClick={() => setDraft({ ...draft, items: [...draft.items, { article: products[0]?.article || "", size: products[0]?.sizes[0] || "M", qty: 1 }] })}><Icon name="plus"/>Tambah artikel</button></div>{draft.items.map((item, index) => <div className="manual-item-row" key={index}><span>{String(index + 1).padStart(2,"0")}</span><Field label="Artikel"><select required value={item.article} onChange={(e) => updateItem(index, "article", e.target.value)}><option value="">Pilih artikel</option>{!products.some((product) => product.article === item.article) && item.article && <option value={item.article}>{item.article}</option>}{products.map((product) => <option key={product.id} value={product.article}>{product.article}</option>)}</select></Field><Field label="Size"><select value={item.size} onChange={(e) => updateItem(index, "size", e.target.value)}>{!sizesFor(item.article).includes(item.size) && item.size && <option>{item.size}</option>}{sizesFor(item.article).map((size) => <option key={size}>{size}</option>)}</select></Field><Field label="Qty"><input type="number" min="1" max="99" value={item.qty} onChange={(e) => updateItem(index, "qty", Number(e.target.value))}/></Field><button type="button" className="icon-button danger" disabled={draft.items.length === 1} onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}><Icon name="close"/></button></div>)}</div><div className="form-grid"><Field label="Catatan" wide><textarea value={draft.note || ""} onChange={(e) => field("note", e.target.value)}/></Field></div><div className="drawer-actions"><button type="button" className="button ghost" onClick={onClose}>Batal</button><button className="button primary" disabled={busy}>{busy ? "Menyimpan…" : order.legacyLocked ? "Simpan koreksi" : "Simpan ke Master"}</button></div></form></div>;
}

function Finance({ data, setData, flash }: { data: Snapshot; setData: (data: Snapshot) => void; flash: (message: string) => void }) {
  const [selected, setSelected] = useState<FinanceTransaction | null>(null);
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState("ALL");
  const allTransactions = data.financeAll?.transactions || data.finance.transactions;
  const visibleTransactions = filter === "ALL" ? allTransactions : allTransactions.filter((item) => Number(item.batch) === Number(filter));
  const summary = summarizeFinance(visibleTransactions, filter);
  const filterLabel = filter === "ALL" ? "SEMUA" : filter === "0" ? "HISTORIS 1–3" : `BATCH ${filter}`;

  async function reload() {
    const fresh = await cms("snapshot") as Snapshot;
    setData(fresh);
  }

  async function save(transaction: FinanceTransaction) {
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
      flash(result.message || "Transaksi tersimpan.");
    } catch (error) {
      flash(error instanceof Error ? error.message : "Transaksi gagal disimpan.");
    }
  }

  function newTransaction() {
    const batch = filter === "ALL" ? data.activeBatch : Number(filter);
    setSelected({ id: `NEW-${Date.now()}`, date: new Date().toISOString().slice(0,10), batch, label: "", type: "Pendapatan", currency: "IDR", idrIn: 0, idrOut: 0, usdGross: 0, fee: 0, usdOut: 0, status: "-", paymentMethod: "Manual", orderId: "", note: "" });
  }

  return <>
    <PageTitle kicker="FINANCE LEDGER" title="Keuangan BQQT." copy="Seluruh transaksi lama bisa diimpor mulai No. 1. Transaksi baru tetap dicatat manual." actions={<><button className="button outline" onClick={() => setImporting(true)}><Icon name="sheet"/>Import sheet lama</button><button className="button primary" onClick={newTransaction}><Icon name="plus"/>Tambah transaksi</button></>}/>
    <div className="manual-finance-banner"><b>MANUAL + IMPORT</b><span>Import hanya menyalin ledger lama sekali. Google Form tidak pernah membuat transaksi keuangan.</span></div>
    <div className="segmented finance-filter"><button className={filter === "ALL" ? "active" : ""} onClick={() => setFilter("ALL")}>Semua</button><button className={filter === "0" ? "active" : ""} onClick={() => setFilter("0")}>Historis 1–3</button>{data.batches.filter((batch) => typeof batch.number === "number").map((batch) => <button key={batch.id} className={filter === String(batch.number) ? "active" : ""} onClick={() => setFilter(String(batch.number))}>Batch {batch.number}</button>)}</div>
    <section className="metrics-grid finance-metrics"><Metric label="IDR MASUK" value={idr.format(summary.idrIncome)} note={filterLabel} tone="acid"/><Metric label="SALDO IDR" value={idr.format(summary.idrBalance)} note={`${idr.format(summary.idrExpense)} keluar`}/><Metric label="PAYPAL AVAILABLE" value={usd.format(summary.usdAvailable)} note={`${usd.format(summary.usdHeld)} ditahan`} tone="cyan"/><Metric label="SALDO USD" value={usd.format(summary.usdBalance)} note={`${usd.format(summary.paypalFee)} fee · ${usd.format(summary.usdOut)} keluar`}/></section>
    <section className="panel table-panel"><div className="panel-head padded"><div><span className="eyebrow">TRANSACTION LEDGER</span><h2>{visibleTransactions.length} transaksi</h2></div><span className="status-pill active">{filterLabel}</span></div><div className="table-scroll"><table><thead><tr><th>Tanggal</th><th>Batch</th><th>Transaksi</th><th>Kategori</th><th>Mata uang</th><th>IDR Masuk</th><th>IDR Keluar</th><th>USD Bruto</th><th>Fee</th><th>USD Keluar</th><th>Status</th><th></th></tr></thead><tbody>{visibleTransactions.map((item) => <tr key={item.id}><td>{item.date}</td><td><span className="source-pill auto">{Number(item.batch) === 0 ? "1–3" : item.batch}</span></td><td><b>{item.label}</b><span>{item.paymentMethod || "Manual"}{item.note ? ` · ${item.note}` : ""}</span></td><td>{item.type}</td><td><b>{item.currency}</b></td><td>{item.idrIn ? idr.format(item.idrIn) : "—"}</td><td>{item.idrOut ? idr.format(item.idrOut) : "—"}</td><td>{item.usdGross ? usd.format(item.usdGross) : "—"}</td><td>{item.fee ? usd.format(item.fee) : "—"}</td><td>{item.usdOut ? usd.format(item.usdOut) : "—"}</td><td><span className={`source-pill ${item.status === "DITAHAN" ? "manual" : "auto"}`}>{item.status}</span></td><td><button className="icon-button" onClick={() => setSelected(item)} aria-label={`Edit ${item.label}`}><Icon name="edit"/></button></td></tr>)}</tbody></table></div>{visibleTransactions.length === 0 && <div className="empty-state">Belum ada transaksi pada kelompok ini.</div>}</section>
    {selected && <TransactionEditor transaction={selected} batches={data.batches} orders={data.orders} onClose={() => setSelected(null)} onSave={save}/>} 
    {importing && <FinanceImporter onClose={() => setImporting(false)} onImported={async (message) => { await reload(); setImporting(false); flash(message); }} flash={flash}/>} 
  </>;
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
  return <div className="modal-backdrop" onMouseDown={onClose}><div className="drawer" onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">ONE-TIME IMPORT</span><h2>Import semua transaksi lama</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div><div className="safe-edit-note"><b>Sheet lama hanya dibaca.</b><span>Semua baris dari transaksi No. 1 akan disalin. Baris yang sudah pernah diimpor otomatis dilewati.</span></div><Field label="Link Sheet Keuangan lama" wide hint="Gunakan link Google Sheet yang memiliki tab Transaksi."><input value={url} onChange={(event) => { setUrl(event.target.value); setPreview(null); }} placeholder="https://docs.google.com/spreadsheets/d/…"/></Field>{preview && <div className="import-preview"><span>{preview.sourceName}</span><strong>{preview.totalRows} transaksi ditemukan</strong><div><p><b>{preview.historyRows}</b><small>Historis 1–3</small></p><p><b>{preview.batch4Rows}</b><small>Terdeteksi PO 4</small></p></div><small>Periode {preview.firstDate} sampai {preview.lastDate}. Setelah import, batch setiap transaksi masih bisa diedit.</small></div>}<div className="drawer-actions"><button type="button" className="button ghost" onClick={onClose}>Batal</button>{!preview ? <button type="button" className="button primary" disabled={busy} onClick={inspect}>{busy ? "Membaca…" : "Preview transaksi"}</button> : <button type="button" className="button primary" disabled={busy} onClick={runImport}>{busy ? "Mengimpor…" : `Import ${preview.totalRows} transaksi`}</button>}</div></div></div>;
}

function TransactionEditor({ transaction, batches, orders, onClose, onSave }: { transaction: FinanceTransaction; batches: Batch[]; orders: Order[]; onClose: () => void; onSave: (item: FinanceTransaction) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [currency, setCurrency] = useState<"IDR" | "USD">(transaction.currency);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); const f = new FormData(event.currentTarget); const item: FinanceTransaction = { id: transaction.id, date: String(f.get("date")), batch: Number(f.get("batch")), label: String(f.get("label")), type: String(f.get("type")), currency, idrIn: currency === "IDR" ? Number(f.get("idrIn") || 0) : 0, idrOut: currency === "IDR" ? Number(f.get("idrOut") || 0) : 0, usdGross: currency === "USD" ? Number(f.get("usdGross") || 0) : 0, fee: currency === "USD" ? Number(f.get("fee") || 0) : 0, usdOut: currency === "USD" ? Number(f.get("usdOut") || 0) : 0, status: currency === "USD" ? String(f.get("status") || "-") : "-", paymentMethod: String(f.get("paymentMethod") || "Manual"), orderId: String(f.get("orderId") || ""), note: String(f.get("note") || "") }; await onSave(item).finally(() => setBusy(false)); }
  return <div className="modal-backdrop" onMouseDown={onClose}><form className="drawer" onSubmit={submit} onMouseDown={(event) => event.stopPropagation()}><div className="drawer-head"><div><span className="kicker">MANUAL FINANCE</span><h2>{transaction.id.startsWith("NEW-") ? "Tambah transaksi" : "Edit transaksi"}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div><div className="safe-edit-note"><b>Tidak terhubung ke harga Form.</b><span>Isi nominal sesuai pembayaran yang benar-benar terjadi.</span></div><div className="form-grid"><Field label="Tanggal"><input name="date" type="date" defaultValue={transaction.date} required/></Field><Field label="Kelompok batch"><select name="batch" defaultValue={String(transaction.batch)}><option value="0">Historis 1–3</option>{batches.filter((batch) => typeof batch.number === "number").map((batch) => <option key={batch.id} value={batch.number}>Batch {batch.number}</option>)}</select></Field><Field label="Mata uang"><select value={currency} onChange={(e) => setCurrency(e.target.value as "IDR" | "USD")}><option>IDR</option><option>USD</option></select></Field><Field label="Kategori"><select name="type" defaultValue={transaction.type}><option>Pendapatan</option><option>Pendapatan kaos</option><option>Ongkir masuk</option><option>Biaya Produksi</option><option>Biaya produksi</option><option>Biaya pengiriman</option><option>Operasional</option><option>Refund</option><option>Modal</option><option>Hutang Masuk</option><option>Hutang masuk</option><option>Bayar Hutang</option><option>Hutang keluar</option><option>Transfer / Konversi</option><option>Lainnya</option></select></Field><Field label="Metode"><select name="paymentMethod" defaultValue={transaction.paymentMethod || "Manual"}><option>BCA</option><option>PayPal</option><option>Tunai</option><option>Manual</option></select></Field><Field label="Nama transaksi" wide><input name="label" defaultValue={transaction.label} placeholder="Order buyer / ongkir / biaya produksi" required/></Field><Field label="Order terkait" wide hint="Opsional. Boleh dikosongkan untuk biaya umum."><select name="orderId" defaultValue={transaction.orderId || ""}><option value="">Tidak dikaitkan</option>{orders.map((order) => <option key={order.id} value={order.id}>{order.name} · {order.id}</option>)}</select></Field>{currency === "IDR" ? <><Field label="IDR masuk"><input name="idrIn" type="number" min="0" defaultValue={transaction.idrIn}/></Field><Field label="IDR keluar"><input name="idrOut" type="number" min="0" defaultValue={transaction.idrOut}/></Field></> : <><Field label="USD bruto"><input name="usdGross" type="number" min="0" step="0.01" defaultValue={transaction.usdGross}/></Field><Field label="Fee PayPal"><input name="fee" type="number" min="0" step="0.01" defaultValue={transaction.fee}/></Field><Field label="USD keluar"><input name="usdOut" type="number" min="0" step="0.01" defaultValue={transaction.usdOut}/></Field><Field label="Status PayPal"><select name="status" defaultValue={transaction.status}><option>AVAILABLE</option><option>DITAHAN</option><option>-</option></select></Field></>}<Field label="Catatan" wide><textarea name="note" defaultValue={transaction.note || ""} placeholder="Catatan opsional"/></Field></div><div className="drawer-actions"><button type="button" className="button ghost" onClick={onClose}>Batal</button><button className="button primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan transaksi"}</button></div></form></div>;
}

function GenerateBatch({ data, setData, navigate, flash }: { data: Snapshot; setData: (data: Snapshot) => void; navigate: (view: View) => void; flash: (message: string) => void }) {
  const nextNumber = Math.max(4, ...data.batches.map((batch) => Number(batch.number) || 0)) + 1;
  const [batchNo, setBatchNo] = useState(String(nextNumber)); const [name, setName] = useState(`PO Batch ${nextNumber}`); const [closeDate, setCloseDate] = useState(""); const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<ProductDraft[]>([{ name: "", priceIdr: "160000", priceUsd: "16", sizes: "M, L, XL, XXL" }]);
  function updateProduct(index: number, key: keyof ProductDraft, value: string) { setProducts(products.map((item, i) => i === index ? { ...item, [key]: value } : item)); }
  async function submit(event: FormEvent) { event.preventDefault(); if (products.some((product) => !product.name.trim())) return flash("Nama artikel belum lengkap."); setBusy(true); try { const result = await cms("createBatch", { batchNo: Number(batchNo), name, closeDate, products: products.map((product) => ({ ...product, priceIdr: Number(product.priceIdr), priceUsd: Number(product.priceUsd), sizes: product.sizes.split(",").map((size) => size.trim()).filter(Boolean) })) }); const batch: Batch = result.batch || { id: `batch-${batchNo}`, number: Number(batchNo), name, status: "DRAFT", orders: 0, items: 0, formUrl: "", sheetUrl: "", color: "#eaff00", note: "Preview lokal — belum dibuat di Google Drive." }; setData({ ...data, batches: [...data.batches, batch] }); flash(result.message || "Batch berhasil dibuat."); navigate("batches"); } catch (error) { flash(error instanceof Error ? error.message : "Generate batch gagal."); } finally { setBusy(false); } }
  return <><PageTitle kicker="BATCH FACTORY" title="Generate Form PO baru." copy="Sistem menyalin Form Batch 4 tanpa mengubah aslinya, lalu menaruh respons batch baru sebagai tab baru di satu BQQT PO Master."/><form className="generator-layout" onSubmit={submit}><div className="generator-main"><section className="panel form-section"><div className="section-number">01</div><div className="section-content"><h2>Identitas batch</h2><p>Nama ini dipakai di Form dan daftar batch.</p><div className="form-grid"><Field label="Nomor batch"><input min="5" type="number" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} required/></Field><Field label="Tanggal tutup"><input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)}/></Field><Field label="Nama batch" wide><input value={name} onChange={(e) => setName(e.target.value)} required/></Field></div></div></section><section className="panel form-section"><div className="section-number">02</div><div className="section-content"><div className="section-title-row"><div><h2>Artikel PO</h2><p>Artikel ini menjadi pilihan di Form dan dropdown order manual.</p></div><button type="button" className="button outline small" onClick={() => setProducts([...products, { name: "", priceIdr: "160000", priceUsd: "16", sizes: "M, L, XL, XXL" }])}><Icon name="plus"/>Artikel</button></div><div className="product-stack">{products.map((product, index) => <div className="product-row" key={index}><span className="product-index">{String(index + 1).padStart(2,"0")}</span><div className="form-grid"><Field label="Nama artikel" wide><input value={product.name} onChange={(e) => updateProduct(index,"name",e.target.value)} placeholder="Bqqt 024 — Tee — Artwork — Black"/></Field><Field label="Harga IDR"><input value={product.priceIdr} onChange={(e) => updateProduct(index,"priceIdr",e.target.value)} inputMode="numeric"/></Field><Field label="Harga USD"><input value={product.priceUsd} onChange={(e) => updateProduct(index,"priceUsd",e.target.value)} inputMode="decimal"/></Field><Field label="Size" wide><input value={product.sizes} onChange={(e) => updateProduct(index,"sizes",e.target.value)} placeholder="M, L, XL, XXL"/></Field></div>{products.length > 1 && <button type="button" className="icon-button danger" onClick={() => setProducts(products.filter((_,i) => i !== index))}><Icon name="close"/></button>}</div>)}</div></div></section></div><aside className="panel generate-summary"><span className="eyebrow">WILL BE CREATED</span><h2>Batch {batchNo || "—"}</h2><div className="create-list"><CreateItem icon="form" title="Google Form" text="Copy Form Batch 4"/><CreateItem icon="sheet" title={`Tab FORM_B${batchNo || "X"}`} text="Di BQQT PO Master"/><CreateItem icon="layers" title="Produk & batch" text="Masuk dropdown CMS"/><CreateItem icon="money" title="Finance kosong" text="Siap dicatat per batch"/></div><div className="summary-count"><span>ARTIKEL</span><b>{products.length}</b></div><button className="button primary wide" disabled={busy}>{busy ? "Membuat Form…" : "Generate batch"}</button><small>Form dan file lama tidak diubah.</small></aside></form></>;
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
