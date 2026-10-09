import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Vercel environment contract is complete", () => {
  const env = read(".env.example");
  for (const key of ["ADMIN_USERNAME", "ADMIN_PASSWORD", "SESSION_SECRET", "APPS_SCRIPT_URL", "APPS_SCRIPT_SECRET"]) {
    assert.match(env, new RegExp(`^${key}=`, "m"));
  }
});

test("Apps Script exposes all CMS actions", () => {
  const code = read("google-apps-script/Code.gs");
  for (const action of ["snapshot", "registerSources", "uploadProductImage", "createBatch", "saveManualOrder", "updateOrder", "deleteOrder", "setShippingPaid", "saveFinance", "deleteFinance", "saveFinanceSettings", "previewFinanceImport", "importLegacyFinance", "setBatchStatus"]) {
    assert.match(code, new RegExp(`case \\\"${action}\\\"`));
  }
  assert.match(code, /CMS_SHARED_SECRET/);
  assert.match(code, /setDestination\(FormApp\.DestinationType\.SPREADSHEET/);
});

test("Batch Factory captures product identity and places uploaded photos in Form choices", () => {
  const page = read("app/page.tsx");
  const route = read("app/api/product-images/route.ts");
  const code = read("google-apps-script/Code.gs");
  for (const label of ["Upload foto", "Code", "Jenis", "Nama / desain", "Warna"]) assert.match(page, new RegExp(label));
  assert.match(page, /optimizedProductPhoto/);
  assert.match(page, /\/api\/product-images/);
  assert.match(route, /isAuthenticated/);
  assert.match(route, /2_000_000/);
  assert.match(route, /uploadProductImage/);
  assert.match(code, /function uploadProductImage_/);
  assert.match(code, /ANYONE_WITH_LINK/);
  assert.match(code, /function attachProductImagesToForm_/);
  assert.match(code, /forms\.googleapis\.com\/v1\/forms/);
  assert.match(code, /sourceUri/);
  assert.match(code, /choiceQuestion\.options/);
  assert.match(code, /function productBaseLabel_/);
});

test("legacy workbooks stay read only", () => {
  const code = read("google-apps-script/Code.gs");
  assert.match(code, /LEGACY_READ_ONLY/);
  assert.doesNotMatch(code, /ensureFinanceBatchColumn_/);
  assert.doesNotMatch(code, /prepareCopiedWorkbook_/);
  assert.doesNotMatch(code, /sheetTemplateId/);
  assert.doesNotMatch(code, /FINANCE_ID/);
  assert.doesNotMatch(code, /readLegacyFinance_/);
  assert.match(code, /SpreadsheetApp\.create\("BQQT PO Master"\)/);
  assert.match(code, /getRichTextValues\(\)/);
  assert.match(code, /function richTextLink_/);
});

test("Batch 4 corrections are stored as safe overrides", () => {
  const code = read("google-apps-script/Code.gs");
  assert.match(code, /CMS_ORDER_OVERRIDES/);
  assert.match(code, /function saveOrderOverride_/);
  assert.match(code, /function applyOrderOverrides_/);
  assert.match(code, /case "updateOrder": result = updateOrder_/);
});

test("orders can be deleted safely without mutating legacy source sheets", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  assert.match(code, /CMS_ORDER_DELETIONS/);
  assert.match(code, /case "deleteOrder": result = deleteOrder_/);
  assert.match(code, /function deleteOrder_/);
  assert.match(code, /function applyOrderDeletions_/);
  assert.match(code, /deletedSourceKeys/);
  assert.match(code, /Order dihapus/);
  assert.match(page, /cms\("deleteOrder"/);
  assert.match(page, /Hapus order/);
  assert.match(page, /Ya, hapus order/);
  assert.match(page, /Transaksi keuangan yang sudah terkait tidak ikut terhapus/);
});

test("finance is manual-only and stored in Master", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /function readMasterFinance_/);
  assert.match(code, /manual-only/i);
  assert.match(page, /Keuangan manual/i);
  assert.doesNotMatch(types, /financeSheetUrl/);
});

test("legacy finance import repairs localized numbers without changing source", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  assert.match(code, /function readLegacyFinanceImport_/);
  assert.match(code, /function numericValueByHeaders_/);
  assert.match(code, /numericValueByHeaders_\(rawValues\[r\]/);
  assert.match(code, /headers\[normalizeHeader_\(aliases\[i\]\)\]/);
  assert.doesNotMatch(code, /\bnormalize_\(/);
  assert.match(code, /existingValues\[rowIndex\]\[c\] = importedRow\[c\]/);
  assert.match(code, /FIN-IMPORT-/);
  assert.match(page, /Import atau perbaiki transaksi lama/);
  assert.match(page, /Saldo IDR sumber/);
  assert.match(page, /Historis 1–3/);
  assert.match(page, /Preview transaksi/);
});

test("finance report includes the complete legacy dashboard breakdown", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  for (const label of ["Pendapatan IDR", "Total pendapatan (estimasi IDR)", "Biaya produksi (estimasi IDR)", "Profit bersih (estimasi IDR)", "MODAL & HUTANG", "PAYPAL AUDIT"]) {
    assert.match(page, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  }
  assert.match(page, /buildFinanceReport/);
  assert.match(page, /saveFinanceSettings/);
  assert.match(code, /CMS_SETTINGS/);
  assert.match(code, /USD_IDR_RATE/);
});

test("buyer payment proof is read from Form Response without changing it", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /upload proof of payment/);
  assert.match(code, /function attachMasterProofLinks_/);
  assert.match(code, /function firstUrl_/);
  assert.match(types, /proofUrl\?: string/);
  assert.match(page, /Cek bukti TF/);
  assert.match(page, /BUKTI TRANSFER BUYER/);
});

test("proof and shipping labels use authenticated popup downloads", () => {
  const page = read("app/page.tsx");
  const route = read("app/api/order-files/route.ts");
  const code = read("google-apps-script/Code.gs");
  assert.match(page, /function FilePreviewModal/);
  assert.match(page, /Download terpilih/);
  assert.match(page, /Label Batch/);
  assert.match(page, /\/api\/order-files/);
  assert.match(route, /PDFDocument/);
  assert.match(route, /mergeLabels/);
  assert.match(route, /isAuthenticated/);
  assert.match(code, /case "orderFiles"/);
  assert.match(code, /function orderFiles_/);
  assert.match(code, /DriveApp\.getFileById/);
});

test("file preview permits only same-origin embeds and never stays blank", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  const config = read("next.config.ts");
  assert.match(config, /X-Frame-Options.*SAMEORIGIN/);
  assert.match(config, /frame-src 'self' blob:/);
  assert.match(page, /previewState/);
  assert.match(page, /URL\.createObjectURL/);
  assert.match(page, /Preview gagal dibuka/);
  assert.match(page, /mimeType\.startsWith\("image\/"\)/);
  assert.match(styles, /\.file-preview-message/);
});

test("missing legacy labels are generated automatically as 80 mm PDFs", () => {
  const page = read("app/page.tsx");
  const route = read("app/api/order-files/route.ts");
  const code = read("google-apps-script/Code.gs");
  assert.match(page, /function canPrintLabel/);
  assert.match(page, /Buat label/);
  assert.match(route, /async function generatedLabel/);
  assert.match(route, /80 mm/);
  assert.match(route, /completeLabels/);
  assert.match(code, /orders: selectedOrders/);
});

test("generated labels use a monochrome thermal table layout", () => {
  const route = read("app/api/order-files/route.ts");
  assert.match(route, /Pure monochrome header for direct thermal printing/);
  assert.match(route, /drawInfoRow\("NAME"/);
  assert.match(route, /drawInfoRow\("ADDRESS"/);
  assert.match(route, /ORDER ITEMS/);
  assert.match(route, /color: ink/);
  assert.doesNotMatch(route, /rgb\(0\.91, 1, 0\)/);
});

test("shipping payment checklist is stored separately from source orders", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  const types = read("lib/types.ts");
  assert.match(code, /CMS_ORDER_CHECKS/);
  assert.match(code, /function setShippingPaid_/);
  assert.match(code, /function applyOrderChecks_/);
  assert.match(page, /Ongkir ditandai sudah dibayar/);
  assert.match(page, /shipping-paid-check/);
  assert.match(types, /shippingPaid\?: boolean/);
});

test("operational input flows render in dashboard popups", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  for (const marker of ["OrderEditor", "TransactionEditor", "FinanceImporter", "rateOpen", "generateOpen", "settings-modal"]) {
    assert.match(page, new RegExp(marker));
  }
  assert.match(page, /modal-backdrop/);
  assert.match(styles, /\.modal-backdrop[^}]*align-items:\s*center[^}]*justify-content:\s*center/);
  assert.match(styles, /\.drawer[^}]*max-height:\s*calc\(100dvh - 48px\)[^}]*border-radius:\s*20px/);
  assert.match(styles, /\.file-modal[^}]*border-radius:\s*20px/);
});

test("clean dashboard includes persistent system activity log", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  const types = read("lib/types.ts");
  assert.match(page, /function ActivityLog/);
  assert.match(page, />Aktivitas</);
  assert.match(code, /CMS_ACTIVITY_LOG/);
  assert.match(code, /function logActivity_/);
  assert.match(code, /function readActivity_/);
  assert.match(types, /ActivityItem/);
});

test("icon dashboard keeps mobile quick access and bottom navigation", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(page, /command-hero/);
  assert.match(page, /shortcut-grid/);
  assert.match(page, /DashboardShortcut/);
  assert.match(page, /mobile-bottom-nav/);
  for (const label of ["Order", "Batch PO", "Keuangan", "Generate", "Recap PDF", "Aktivitas", "Sinkronkan", "Pengaturan"]) {
    assert.match(page, new RegExp(label));
  }
  assert.match(styles, /grid-template-columns:\s*repeat\(4/);
  assert.match(styles, /\.mobile-bottom-nav/);
});

test("responsive UI has contextual create actions and persistent dark mode", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(page, /function primaryAction/);
  assert.match(page, /runCreate\("order"\)/);
  assert.match(page, /runCreate\("finance"\)/);
  assert.match(page, /runCreate\("batch"\)/);
  assert.match(page, /bqqt-theme/);
  assert.match(page, /quick-create-sheet/);
  assert.match(styles, /data-theme="dark"/);
  assert.match(styles, /order-batch-panel tbody tr/);
  assert.match(styles, /finance-ledger-panel tbody tr/);
});

test("iPhone bottom navigation is lifted and dark mode keeps readable contrast", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /v2\.12\.10 — iPhone bottom navigation lift/);
  assert.match(styles, /height:\s*calc\(82px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(styles, /padding-bottom:\s*calc\(108px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(styles, /\.mobile-bottom-nav \.bottom-create b \{ display: none; \}/);
  assert.match(styles, /\.mobile-bottom-nav \.bottom-create > span[\s\S]*border-radius:\s*50%/);
  assert.match(styles, /data-theme="dark"\] \.mobile-menu-intro[\s\S]*background:\s*linear-gradient/);
  assert.match(styles, /--muted:\s*#b9bdb4/);
  assert.match(styles, /data-theme="dark"\] \.field,/);
  assert.match(styles, /data-theme="dark"\] \.table-link/);
});

test("iPhone PWA uses a dedicated Menu page without duplicate mobile chrome", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(page, /function MobileMenu/);
  assert.match(page, /view === "menu"/);
  assert.doesNotMatch(page, /setMobileNav/);
  assert.match(styles, /v2\.12\.7 — native mobile navigation/);
  assert.match(styles, /\.sidebar,\s*\n\s*\.topbar \{ display: none; \}/);
  assert.match(styles, /display-mode:\s*standalone[^}]*max-width:\s*820px/);
  assert.match(styles, /height:\s*calc\(66px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(styles, /\.finance-metrics \.metric-card:nth-child\(1\)/);
  assert.match(styles, /-webkit-text-size-adjust:\s*100%/);
});

test("all mobile input popups fit iPhone without horizontal scroll or focus zoom", () => {
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(page, /drawer wide-drawer/);
  assert.match(page, /MANUAL FINANCE/);
  assert.match(page, /SAFE IMPORT REPAIR/);
  assert.match(page, /batch-generator-modal/);
  assert.match(page, /settings-modal/);
  assert.match(styles, /height:\s*100dvh/);
  assert.match(styles, /overflow-x:\s*hidden/);
  assert.match(styles, /font-size:\s*16px/);
  assert.match(styles, /manual-item-row[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\) 64px 40px/);
  assert.match(styles, /drawer-actions[\s\S]*position:\s*sticky/);
  assert.match(styles, /body:has\(\.modal-backdrop\)/);
});

test("initial loading is bounded and optimized for multiple devices", () => {
  const page = read("app/page.tsx");
  const bridge = read("lib/apps-script.ts");
  const code = read("google-apps-script/Code.gs");
  assert.match(page, /function LoadFailure/);
  assert.match(page, /Google terlalu lama merespons/);
  assert.match(bridge, /AbortSignal\.timeout/);
  assert.match(code, /CacheService\.getScriptCache/);
  assert.match(code, /SNAPSHOT_V2100/);
  assert.match(code, /function readMasterOrderStats_/);
  assert.match(code, /CMS_SCHEMA_VERSION/);
});

test("mobile startup defers heavy order and finance archives", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  const styles = read("app/globals.css");
  const worker = read("public/sw.js");
  assert.match(code, /case "ordersArchive"/);
  assert.match(code, /case "financeArchive"/);
  assert.match(code, /SNAPSHOT_V2100_LIGHT/);
  assert.match(code, /deferred: \{ ordersAll: true, financeAll: true \}/);
  assert.doesNotMatch(code.match(/function snapshot_\(options\)[\s\S]*?function emptySnapshot_/)[0], /readLegacyHistoryOrders_/);
  assert.match(page, /loadOrdersArchive/);
  assert.match(page, /loadFinanceArchive/);
  assert.match(page, /Memuat arsip Batch 1–3/);
  assert.match(styles, /content-visibility:\s*auto/);
  assert.match(styles, /backdrop-filter:\s*none/);
  assert.match(worker, /_next\/static/);
});

test("PWA opens standalone and supports iPhone order push notifications", () => {
  const manifest = read("app/manifest.ts");
  const worker = read("public/sw.js");
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  const appscriptManifest = read("google-apps-script/appsscript.json");
  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /icon-192\.png/);
  assert.match(worker, /addEventListener\("push"/);
  assert.match(worker, /showNotification/);
  assert.match(worker, /notificationclick/);
  assert.match(page, /function NotificationButton/);
  assert.match(page, /Add to Home Screen/);
  assert.match(code, /CMS_PUSH_SUBSCRIPTIONS/);
  assert.match(code, /function onOrderFormSubmit_/);
  assert.match(code, /function setupNotificationTriggers_/);
  assert.match(code, /function BQQT_AUTHORIZE_NOTIFICATIONS/);
  assert.match(code, /PUSH_TRIGGER_READY/);
  assert.doesNotMatch(code, /function hasNotificationTrigger_/);
  assert.match(code, /function notifyNewOrder_/);
  assert.match(appscriptManifest, /script\.scriptapp/);
});

test("public Form links are rejected with a clear editor-link instruction", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  assert.match(code, /function resolveEditableFormId_/);
  assert.match(code, /Jangan pakai forms\.gle/);
  assert.doesNotMatch(page, /defaultValue="https:\/\/forms\.gle/);
});

test("manual orders support repeated item rows", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  assert.match(page, /Tambah artikel/);
  assert.match(page, /products\.map/);
  assert.match(page, /list="bqqt-article-options"/);
  assert.match(page, /Ready stock/);
  assert.match(page, /stockType/);
  assert.match(code, /CMS_ORDER_ITEMS/);
  assert.match(code, /"Item Type"/);
  assert.match(code, /READY_STOCK/);
  assert.match(code, /replaceItems_/);
});

test("activation and forced sync append active-batch Form articles to the manual dropdown", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /function syncBatchProductsFromForm_\(master, batchNo, form\)/);
  assert.match(code, /if \(force\)/);
  assert.match(code, /activeBatch && activeBatch\.formId/);
  assert.match(code, /syncBatchProductsFromForm_\(master, active, FormApp\.openById\(activeFormId\)\)/);
  assert.match(code, /status === "ACTIVE" && isMasterBatch/);
  assert.match(code, /syncBatchProductsFromForm_\(master, batchNo, FormApp\.openById\(formId\)\)/);
  assert.match(code, /readFormChoices_\(form, \["article", "artikel"\]\)/);
  assert.match(code, /"PROD-" \+ batchNo \+ "-FORM-"/);
  assert.match(code, /artikel baru dari Form masuk ke dropdown manual/);
  assert.match(page, /data\.productSync\?\.message/);
  assert.match(types, /productSync\?/);
});

test("order and finance recap PDFs are authenticated and date-filtered", () => {
  const route = read("app/api/reports/route.ts");
  const page = read("app/page.tsx");
  assert.match(route, /isAuthenticated/);
  assert.match(route, /async function orderReport/);
  assert.match(route, /function articleIdentity/);
  assert.match(route, /function articleParts/);
  assert.match(route, /label: "CODE"/);
  assert.match(route, /label: "ARTIKEL"/);
  assert.match(route, /label: "JENIS"/);
  assert.match(route, /label: "WARNA"/);
  assert.match(route, /const color = identitySegments\.length/);
  assert.match(route, /parts\.code.*parts\.article.*parts\.kind.*parts\.color/);
  assert.match(route, /parts\.code !== "-"/);
  assert.doesNotMatch(route, /\$\{item\.article\} \| Size/);
  assert.match(route, /function recapForOrders/);
  assert.match(route, /stockType: "PO" \| "READY_STOCK"/);
  assert.match(route, /function drawProductionTable/);
  assert.match(route, /callAppsScript\("ordersArchive"\)/);
  assert.match(route, /ARTIKEL/);
  assert.match(route, /TOTAL PRODUKSI/);
  assert.match(route, /Rekap ready stock/);
  assert.match(route, /TOTAL READY STOCK/);
  assert.match(route, /async function financeReport/);
  assert.match(route, /callAppsScript\("financeArchive"\)/);
  assert.match(route, /function drawFinanceCards/);
  assert.match(route, /function drawFinanceLedger/);
  assert.match(route, /HALAMAN/);
  assert.match(route, /KOREKSI CMS/);
  assert.match(route, /Content-Type.*application\/pdf/);
  assert.match(page, /Recap Batch/);
  assert.match(page, /encodeURIComponent\(group\.key\)/);
  assert.match(page, /financeDateKey/);
  assert.match(page, /type="date"/);
  assert.match(page, /Recap PDF/);
});

test("generated batches expose a safe Form editor link for replacing article photos", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /"Edit Form URL"/);
  assert.match(code, /form\.getEditUrl\(\)/);
  assert.match(code, /editFormUrl:/);
  assert.match(page, />Edit Form</);
  assert.match(types, /editFormUrl\?: string/);
});

test("shipment notes stay separate from Form notes and work for every order source", () => {
  const page = read("app/page.tsx");
  const code = read("google-apps-script/Code.gs");
  const types = read("lib/types.ts");
  assert.match(types, /shipmentNote\?: string/);
  assert.match(code, /\"Shipping Status\", \"Shipment Note\"/);
  assert.match(code, /shipmentNote: auto\[al\]\[9\]/);
  assert.match(code, /shipmentNote: x\[10\]/);
  assert.match(code, /String\(order\.shipmentNote \|\| \"\"\)/);
  assert.match(page, /Catatan dari Form/);
  assert.match(page, /Note Shipment \(manual\)/);
  assert.match(page, /field\("shipmentNote"/);
  assert.match(page, /<th>Note Shipment<\/th>/);
});

test("legacy V1 orders are grouped by Shipment colors and sorted newest first", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /function readLegacyHistoryOrders_/);
  assert.match(code, /getBackgrounds\(\)/);
  assert.match(code, /"#ffff00": \{ batch: 1, group: "1", label: "Batch 1"/);
  assert.match(code, /"#ff9900": \{ batch: 2, group: "2", label: "Batch 2"/);
  assert.match(code, /"#fce5cd": \{ batch: 3, group: "3", label: "Batch 3"/);
  assert.match(code, /"#00ffff": \{ batch: 3, group: "3S", label: "Batch 3 Susulan"/);
  assert.match(code, /orders: allOrders, historyStats: historyStats/);
  assert.match(page, /function OrderBatchTable/);
  assert.match(page, /function orderBatchRank/);
  assert.match(page, /sort\(\(a, b\) => b\.rank - a\.rank\)/);
  assert.match(page, /row-batch-tag/);
  assert.match(types, /ordersAll\?: Order\[\]/);
});

test("Buyer identities from source workbooks are not embedded", () => {
  const source = [read("app/page.tsx"), read("lib/demo-data.ts"), read("google-apps-script/Code.gs")].join("\n");
  for (const personalName of ["Christoffer Holm", "Jace cantone", "Luki Samboga", "Heiko Bartel", "Nathaniel Dias"]) {
    assert.doesNotMatch(source, new RegExp(personalName, "i"));
  }
});

test("historical finance corrections are editable and protected from re-import", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(code, /"Created At", "Corrected At"/);
  assert.match(code, /isImportedCorrection/);
  assert.match(code, /existingValues\[rowIndex\]\[17\]/);
  assert.match(code, /CFG\.SCHEMA_VERSION\) !== "2128"/);
  assert.match(code, /Koreksi transaksi/);
  assert.match(page, /KOREKSI HISTORIS/);
  assert.match(page, /Edit transaksi/);
  assert.match(page, /KOREKSI CMS/);
  assert.match(styles, /\.transaction-edit-link/);
  assert.match(styles, /\.correction-pill/);
});

test("finance transactions can be deleted safely and stay deleted after re-import", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const styles = read("app/globals.css");
  assert.match(code, /case "deleteFinance"/);
  assert.match(code, /function deleteFinance_/);
  assert.match(code, /CMS_FINANCE_DELETIONS/);
  assert.match(code, /if \(deletedIds\[item\.id\]\)/);
  assert.match(code, /"Transaksi dihapus"/);
  assert.match(page, /Ya, hapus permanen/);
  assert.match(page, /cms\("deleteFinance"/);
  assert.match(styles, /\.delete-confirmation/);
  assert.match(styles, /\.danger-button/);
});

test("order and finance retries reuse one stable mutation id", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  assert.match(code, /function stableMutationId_/);
  assert.match(code, /function findRowById_/);
  assert.match(code, /-REQ-/);
  assert.match(code, /Simpan ulang order tanpa duplikasi/);
  assert.match(code, /Simpan ulang transaksi tanpa duplikasi/);
  assert.match(code, /lock\.waitLock\(15000\)/);
  assert.match(page, /function newMutationId/);
  assert.match(page, /crypto\.randomUUID/);
  assert.match(page, /order tidak akan dobel/);
  assert.match(page, /transaksi tidak akan dobel/);
  assert.doesNotMatch(code, /if \(!orderId \|\| orderId\.indexOf\("NEW-"\) === 0\) orderId = "ORD-" \+ batchNo \+ "-" \+ Utilities\.getUuid\(\)/);
  assert.doesNotMatch(code, /if \(!id \|\| id\.indexOf\("NEW-"\) === 0\) id = "FIN-" \+ batchNo \+ "-" \+ Utilities\.getUuid\(\)/);
});

test("PayPal holds become available automatically after 21 days", () => {
  const code = read("google-apps-script/Code.gs");
  const page = read("app/page.tsx");
  const types = read("lib/types.ts");
  assert.match(code, /function paypalHoldReleaseAt_/);
  assert.match(code, /release\.setDate\(release\.getDate\(\) \+ 21\)/);
  assert.match(code, /function releaseMaturePaypalHolds_/);
  assert.match(code, /function ensurePaypalReleaseTrigger_/);
  assert.match(code, /timeBased\(\)\.atHour\(1\)\.everyDays\(1\)/);
  assert.match(code, /method !== "PAYPAL"/);
  assert.match(code, /setValue\("AVAILABLE"\)/);
  assert.match(code, /Hold PayPal otomatis available/);
  assert.match(page, /Auto available/);
  assert.match(types, /holdUntil\?: string/);
});

test("admin surface fails closed and includes basic brute-force protection", () => {
  const auth = read("lib/auth.ts");
  const login = read("app/api/auth/login/route.ts");
  const config = read("next.config.ts");
  assert.doesNotMatch(auth, /bqqt-demo|local-development-secret/);
  assert.match(auth, /SESSION_SECRET belum aman/);
  assert.match(login, /MAX_FAILURES = 5/);
  assert.match(login, /status: 429/);
  assert.match(config, /Content-Security-Policy/);
  assert.match(config, /X-Frame-Options/);
});

test("Apps Script source parses as JavaScript", () => {
  const code = read("google-apps-script/Code.gs");
  assert.doesNotThrow(() => Function(code));
});
