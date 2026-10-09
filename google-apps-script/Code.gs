/**
 * BQQT PO CONTROL v2.13.1 — Batch Factory photos and complete recap identity.
 *
 * SAFETY CONTRACT
 * - V1 and Batch 4 are READ ONLY.
 * - This script never writes, clears, inserts, or deletes anything in those files.
 * - All new CMS data lives in one newly-created spreadsheet: BQQT PO Master.
 * - The existing shipping Apps Script stays untouched in its original spreadsheet.
 * - Finance is manual-only. Form responses never create money transactions.
 */

var CFG = {
  MASTER_ID: "CMS_MASTER_ID",
  V1_ID: "LEGACY_V1_SHEET_ID",
  B4_FORM_ID: "LEGACY_BATCH4_FORM_ID",
  B4_SHEET_ID: "LEGACY_BATCH4_SHEET_ID",
  CUTOVER_AT: "CMS_CUTOVER_AT",
  SECRET: "CMS_SHARED_SECRET",
  PUSH_WEBHOOK: "CMS_PUSH_WEBHOOK_URL",
  SCHEMA_VERSION: "CMS_SCHEMA_VERSION",
  HISTORY_ORDERS: "CMS_HISTORY_ORDER_COUNT",
  HISTORY_ITEMS: "CMS_HISTORY_ITEM_COUNT"
};

var TABLES = {
  BATCHES: { name: "CMS_BATCHES", headers: ["Batch ID", "Batch No", "Name", "Status", "Form URL", "Sheet URL", "Response Tab", "Opened At", "Closes At", "Color", "Notes", "Form ID", "Source Mode", "Created At", "Edit Form URL"] },
  PRODUCTS: { name: "CMS_PRODUCTS", headers: ["Product ID", "Batch No", "Article", "Price IDR", "Price USD", "Sizes CSV", "Active", "Created At"] },
  ORDERS: { name: "CMS_ORDERS", headers: ["Order ID", "Batch No", "Source", "Source Key", "Created At", "Name", "Email", "Phone", "Country", "Address", "Note", "Shipping Status", "Shipment Note"] },
  ITEMS: { name: "CMS_ORDER_ITEMS", headers: ["Item ID", "Order ID", "Batch No", "Article", "Size", "Qty", "Price IDR", "Price USD", "Item Type"] },
  OVERRIDES: { name: "CMS_ORDER_OVERRIDES", headers: ["Legacy Order ID", "Batch No", "Name", "Email", "Phone", "Country", "Address", "Note", "Shipping Status", "Items JSON", "Updated At", "Shipment Note"] },
  ORDER_DELETIONS: { name: "CMS_ORDER_DELETIONS", headers: ["Order ID", "Source Key", "Deleted At", "Name", "Batch No", "Source"] },
  CHECKS: { name: "CMS_ORDER_CHECKS", headers: ["Order ID", "Shipping Paid", "Paid At", "Updated At"] },
  FINANCE: { name: "CMS_FINANCE", headers: ["Transaction ID", "Date", "Batch No", "Label", "Category", "Currency", "IDR In", "IDR Out", "USD Gross", "PayPal Fee", "USD Out", "USD Net", "PayPal Status", "Payment Method", "Order ID", "Note", "Created At", "Corrected At"] },
  FINANCE_DELETIONS: { name: "CMS_FINANCE_DELETIONS", headers: ["Transaction ID", "Deleted At", "Label", "Batch No"] },
  SETTINGS: { name: "CMS_SETTINGS", headers: ["Key", "Value", "Updated At"] },
  SOURCES: { name: "CMS_SOURCES", headers: ["Source", "File URL", "Access", "Purpose", "Registered At"] },
  PUSH: { name: "CMS_PUSH_SUBSCRIPTIONS", headers: ["Subscription ID", "Endpoint", "Keys JSON", "User Agent", "Active", "Created At", "Updated At"] },
  ACTIVITY: { name: "CMS_ACTIVITY_LOG", headers: ["Activity ID", "Timestamp", "Type", "Title", "Detail", "Batch No", "Reference ID", "Source"] }
};

function doGet() {
  return json_({ ok: true, service: "BQQT PO CONTROL v2.13.1", status: "ready", safety: "legacy-read-only" });
}

function doPost(e) {
  try {
    var input = JSON.parse((e.postData && e.postData.contents) || "{}");
    validateSecret_(input.secret);
    var payload = input.payload || {};
    var result;
    switch (String(input.action || "snapshot")) {
      case "snapshot": result = snapshot_(payload); break;
      case "ordersArchive": result = ordersArchive_(); break;
      case "financeArchive": result = financeArchive_(); break;
      case "registerSources": result = registerSources_(payload); break;
      case "uploadProductImage": result = uploadProductImage_(payload); break;
      case "createBatch": result = createBatch_(payload); break;
      case "saveManualOrder": result = saveManualOrder_(payload.order || {}); break;
      case "updateOrder": result = updateOrder_(payload.order || {}); break;
      case "deleteOrder": result = deleteOrder_(payload); break;
      case "setShippingPaid": result = setShippingPaid_(payload); break;
      case "saveFinance": result = saveFinance_(payload.transaction || {}); break;
      case "deleteFinance": result = deleteFinance_(payload); break;
      case "saveFinanceSettings": result = saveFinanceSettings_(payload); break;
      case "previewFinanceImport": result = previewFinanceImport_(payload); break;
      case "importLegacyFinance": result = importLegacyFinance_(payload); break;
      case "orderFiles": result = orderFiles_(payload); break;
      case "getPushConfig": result = getPushConfig_(); break;
      case "savePushConfig": result = savePushConfig_(payload); break;
      case "savePushSubscription": result = savePushSubscription_(payload); break;
      case "pushDeliveryState": result = pushDeliveryState_(); break;
      case "disablePushSubscriptions": result = disablePushSubscriptions_(payload); break;
      case "testPush": result = testPush_(); break;
      case "setBatchStatus": result = setBatchStatus_(payload); break;
      default: throw new Error("Action tidak dikenal: " + input.action);
    }
    return json_(result);
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    return json_({ ok: false, message: error.message || String(error) });
  }
}

function validateSecret_(value) {
  var expected = PropertiesService.getScriptProperties().getProperty(CFG.SECRET);
  if (!expected) throw new Error("CMS_SHARED_SECRET belum diisi di Script Properties.");
  if (!value || String(value) !== String(expected)) throw new Error("Akses ditolak.");
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function registerSources_(payload) {
  var b4FormId = resolveEditableFormId_(payload.batch4FormUrl);
  var b4SheetId = resolveFileId_(payload.batch4SheetUrl);
  var v1Id = payload.v1SheetUrl ? resolveFileId_(payload.v1SheetUrl) : "";
  if (!b4FormId || !b4SheetId) throw new Error("Form Batch 4 dan Sheet V2 wajib diisi.");

  // Read-only validation. These calls only open and read names/titles.
  var form = FormApp.openById(b4FormId);
  SpreadsheetApp.openById(b4SheetId).getName();
  if (v1Id) SpreadsheetApp.openById(v1Id).getName();

  var props = PropertiesService.getScriptProperties();
  var values = {};
  values[CFG.B4_FORM_ID] = b4FormId;
  values[CFG.B4_SHEET_ID] = b4SheetId;
  values[CFG.V1_ID] = v1Id;
  if (!props.getProperty(CFG.CUTOVER_AT)) values[CFG.CUTOVER_AT] = new Date().toISOString();
  props.setProperties(values);

  var master = ensureMaster_();
  var batches = master.getSheetByName(TABLES.BATCHES.name);
  upsertRowById_(batches, "history-1-3", ["history-1-3", "1–3", "Historis Batch 1–3", "ARCHIVED", "", v1Id ? spreadsheetUrl_(v1Id) : "", "", "", "", "#ffad24", "Data lama tetap di file asal. CMS hanya membaca.", "", "LEGACY_READ_ONLY", new Date(), ""]);
  upsertRowById_(batches, "batch-4", ["batch-4", 4, "PO Batch 4", "ACTIVE", form.getPublishedUrl(), spreadsheetUrl_(b4SheetId), "Form responses 1", new Date(), "", "#00d9ff", "Form dan shipment lama dibaca. Manual order, koreksi, dan keuangan baru masuk ke Master.", b4FormId, "LEGACY_READ_ONLY", new Date(), form.getEditUrl()]);

  writeSourceRegistry_(master, [
    ["V1 Batch 1–3", v1Id ? spreadsheetUrl_(v1Id) : "", "READ ONLY", "Arsip gabungan lama", new Date()],
    ["Form Batch 4", form.getPublishedUrl(), "READ ONLY", "Template Form untuk batch baru", new Date()],
    ["Sheet Batch 4", spreadsheetUrl_(b4SheetId), "READ ONLY", "Order, shipment, dan label Batch 4", new Date()],
    ["Keuangan CMS", master.getUrl(), "MANUAL ONLY", "Tidak membuat transaksi dari Google Form", new Date()]
  ]);
  seedBatch4Products_(master, form);
  logActivity_(master, "SYSTEM", "Koneksi Google diperbarui", "Batch 4 terhubung ke Master", 4, "batch-4", "CMS");
  return { ok: true, message: "Batch 4 terhubung. Manual order dan keuangan baru siap dipakai di CMS.", masterIndexUrl: master.getUrl(), safety: "legacy-read-only" };
}

function snapshot_(options) {
  var force = options && options.force === true;
  var cache = CacheService.getScriptCache();
  if (!force) {
    var cached = cache.get("SNAPSHOT_V2100_LIGHT");
    if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  }
  var snapshotLock = LockService.getScriptLock();
  if (!snapshotLock.tryLock(8000)) {
    var waitingCache = cache.get("SNAPSHOT_V2100_LIGHT");
    if (waitingCache) { try { return JSON.parse(waitingCache); } catch (ignoreWaiting) {} }
    throw new Error("Sinkronisasi sedang dipakai perangkat lain. Tekan Coba lagi.");
  }
  try {
    if (!force) {
      var rechecked = cache.get("SNAPSHOT_V2100_LIGHT");
      if (rechecked) { try { return JSON.parse(rechecked); } catch (ignoreRecheck) {} }
    }
    var props = PropertiesService.getScriptProperties();
    var masterId = props.getProperty(CFG.MASTER_ID);
    var b4SheetId = props.getProperty(CFG.B4_SHEET_ID);
    if (!masterId || !b4SheetId) return emptySnapshot_();

  var master = ensureMaster_();
  syncGeneratedResponses_(master);
  var batches = readBatches_(master);
  var active = 4;
  for (var i = 0; i < batches.length; i++) if (batches[i].status === "ACTIVE" && Number(batches[i].number)) active = Number(batches[i].number);

  var productSync = { added: 0, message: "" };
  if (force) {
    try {
      var activeBatch = findBatch_(batches, active);
      var activeFormId = activeBatch && activeBatch.formId;
      if (!activeFormId && active === 4) activeFormId = props.getProperty(CFG.B4_FORM_ID);
      if (activeFormId) productSync = syncBatchProductsFromForm_(master, active, FormApp.openById(activeFormId));
    } catch (productSyncError) {
      productSync.message = "Order berhasil disinkronkan, tetapi daftar artikel Form gagal dibaca: " + productSyncError.message;
      console.warn(productSync.message);
    }
  }

  var legacyBatch4Orders = applyOrderChecks_(master, applyOrderDeletions_(master, applyOrderOverrides_(master, readLegacyOrders_(b4SheetId, 4))));
  var masterStats = readMasterOrderStats_(master);
  var orders = applyOrderChecks_(master, applyOrderDeletions_(master, readMasterOrders_(master, active)));
  if (active === 4) orders = legacyBatch4Orders.concat(orders);
  var products = readProducts_(master, active);
  if (active === 4 && !products.length) products = productsFromOrders_(orders, active);
  var recap = recapOrders_(orders);
  var historyStats = {
    orders: Number(props.getProperty(CFG.HISTORY_ORDERS)) || (props.getProperty(CFG.V1_ID) ? 44 : 0),
    items: Number(props.getProperty(CFG.HISTORY_ITEMS)) || (props.getProperty(CFG.V1_ID) ? 68 : 0)
  };

  for (var b = 0; b < batches.length; b++) {
    var batchNo = Number(batches[b].number);
    if (String(batches[b].number) === "1–3") {
      batches[b].orders = historyStats.orders;
      batches[b].items = historyStats.items;
    } else if (batchNo === 4) {
      batches[b].orders = legacyBatch4Orders.length + ((masterStats[4] && masterStats[4].orders) || 0);
      batches[b].items = countItems_(legacyBatch4Orders) + ((masterStats[4] && masterStats[4].items) || 0);
    } else if (batchNo) {
      batches[b].orders = (masterStats[batchNo] && masterStats[batchNo].orders) || 0;
      batches[b].items = (masterStats[batchNo] && masterStats[batchNo].items) || 0;
    }
  }

  var snapshot = {
    ok: true, mode: "live", generatedAt: new Date().toISOString(), activeBatch: active,
    batches: batches, orders: orders, ordersAll: [], products: products, recap: recap,
    finance: readFinance_(master, active),
    financeAll: emptyFinanceSummary_("ALL"),
    financeSettings: readFinanceSettings_(master),
    activity: readActivity_(master, 150),
    deferred: { ordersAll: true, financeAll: true },
    productSync: productSync,
    connection: { configured: true, masterIndexUrl: master.getUrl(), message: "Batch 4 hybrid aktif. Keuangan diisi manual di CMS.", legacyReadOnly: true, cutoverAt: props.getProperty(CFG.CUTOVER_AT) || "" }
  };
    try { cache.put("SNAPSHOT_V2100_LIGHT", JSON.stringify(snapshot), 90); } catch (cacheError) { console.warn("Snapshot cache dilewati: " + cacheError.message); }
    return snapshot;
  } finally {
    try { if (snapshotLock.hasLock()) snapshotLock.releaseLock(); } catch (ignoreRelease) {}
  }
}

function emptySnapshot_() {
  return {
    ok: true, mode: "live", generatedAt: new Date().toISOString(), activeBatch: 4,
    batches: [], orders: [], ordersAll: [], products: [], recap: [],
    finance: { batch: 4, idrIncome: 0, idrExpense: 0, idrBalance: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdNet: 0, usdBalance: 0, usdHeld: 0, usdAvailable: 0, transactions: [] },
    financeAll: { batch: "ALL", idrIncome: 0, idrExpense: 0, idrBalance: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdNet: 0, usdBalance: 0, usdHeld: 0, usdAvailable: 0, transactions: [] },
    financeSettings: { usdIdrRate: 17000 },
    activity: [], productSync: { added: 0, message: "" },
    deferred: { ordersAll: false, financeAll: false },
    connection: { configured: false, masterIndexUrl: "", message: "Sumber Google belum didaftarkan.", legacyReadOnly: true, cutoverAt: "" }
  };
}

function emptyFinanceSummary_(batchNo) {
  return { batch: batchNo, idrIncome: 0, idrExpense: 0, idrBalance: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdNet: 0, usdBalance: 0, usdHeld: 0, usdAvailable: 0, transactions: [] };
}

function ordersArchive_() {
  var props = PropertiesService.getScriptProperties();
  var master = ensureMaster_();
  var history = applyOrderDeletions_(master, applyOrderOverrides_(master, readLegacyHistoryOrders_(props.getProperty(CFG.V1_ID))));
  var batch4 = applyOrderDeletions_(master, applyOrderOverrides_(master, readLegacyOrders_(props.getProperty(CFG.B4_SHEET_ID), 4)));
  var allOrders = applyOrderChecks_(master, applyOrderDeletions_(master, history.concat(batch4, readMasterOrders_(master, "ALL"))));
  var historyStats = { orders: history.length, items: countItems_(history) };
  var countProps = {};
  countProps[CFG.HISTORY_ORDERS] = String(historyStats.orders);
  countProps[CFG.HISTORY_ITEMS] = String(historyStats.items);
  props.setProperties(countProps);
  return { ok: true, orders: allOrders, historyStats: historyStats };
}

function financeArchive_() {
  var master = ensureMaster_();
  releaseMaturePaypalHolds_(master);
  return { ok: true, financeAll: readFinance_(master, "ALL") };
}

function createBatch_(payload) {
  var batchNo = Number(payload.batchNo);
  var name = String(payload.name || ("PO Batch " + batchNo)).trim();
  var products = payload.products || [];
  if (!batchNo || batchNo < 5) throw new Error("Batch baru dimulai dari nomor 5.");
  if (!products.length) throw new Error("Minimal satu artikel wajib diisi.");

  var props = PropertiesService.getScriptProperties();
  var templateId = props.getProperty(CFG.B4_FORM_ID);
  if (!templateId) throw new Error("Hubungkan Form Batch 4 lebih dulu.");
  var master = ensureMaster_();
  if (findBatch_(readBatches_(master), batchNo)) throw new Error("Batch " + batchNo + " sudah ada.");

  var folder = ensureWorkspaceFolder_(master);
  var formFile = DriveApp.getFileById(templateId).makeCopy(name + " — Order Form", folder);
  var form = FormApp.openById(formFile.getId());
  form.setTitle(name);
  form.setDescription("PRE-ORDER " + name + "\nPeriksa artikel, size, alamat, dan bukti pembayaran sebelum kirim.");
  form.setConfirmationMessage("Order " + name + " sudah diterima.");
  form.setAcceptingResponses(false);
  var labels = [];
  for (var i = 0; i < products.length; i++) labels.push(productLabel_(products[i]));
  updateChoiceQuestion_(form, ["article", "artikel"], labels, true);
  var sizes = uniqueSizes_(products);
  if (sizes.length) updateChoiceQuestion_(form, ["size", "ukuran"], sizes, false);
  var photoResult = { requested: 0, attached: 0, warning: "" };
  try {
    photoResult = attachProductImagesToForm_(form.getId(), products);
  } catch (photoError) {
    photoResult.warning = photoError && photoError.message ? photoError.message : String(photoError);
  }

  var before = sheetIdMap_(master);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, master.getId());
  SpreadsheetApp.flush();
  Utilities.sleep(1400);
  var responseSheet = findNewResponseSheet_(master, before);
  if (!responseSheet) throw new Error("Google belum membuat tab respons. Jalankan Generate sekali lagi beberapa detik lagi.");
  var responseName = uniqueSheetName_(master, "FORM_B" + batchNo, responseSheet.getSheetId());
  responseSheet.setName(responseName);

  var row = ["batch-" + batchNo, batchNo, name, "DRAFT", form.getPublishedUrl(), master.getUrl(), responseName, "", payload.closeDate || "", "#eaff00", products.length + " artikel. Respons masuk ke Master.", form.getId(), "MASTER", new Date(), form.getEditUrl()];
  upsertRowById_(master.getSheetByName(TABLES.BATCHES.name), row[0], row);
  saveProducts_(master, batchNo, products);
  logActivity_(master, "BATCH", "Batch baru dibuat", name, batchNo, row[0], "CMS");
  var message = "Draft Batch " + batchNo + " jadi. Code, jenis, warna, dan artikel sudah masuk ke Form.";
  if (photoResult.requested && photoResult.attached === photoResult.requested) message += " " + photoResult.attached + " foto artikel terpasang otomatis.";
  else if (photoResult.requested) message += " Form jadi, tetapi foto belum lengkap: " + (photoResult.warning || (photoResult.attached + "/" + photoResult.requested + " terpasang")) + ".";
  return { ok: true, message: message, imageStatus: photoResult, batch: batchFromRow_(row) };
}

function uploadProductImage_(payload) {
  var batchNo = Number(payload.batchNo);
  var productCode = String(payload.productCode || "").trim().substring(0, 80);
  var mimeType = String(payload.mimeType || "image/jpeg").toLowerCase();
  var base64 = String(payload.base64 || "");
  if (!batchNo || batchNo < 5 || !productCode || !base64) throw new Error("Foto, nomor batch, dan code artikel wajib diisi.");
  if (["image/jpeg", "image/png", "image/webp"].indexOf(mimeType) < 0) throw new Error("Format foto harus JPG, PNG, atau WebP.");
  if (base64.length > 3000000) throw new Error("Foto terlalu besar. Maksimal 2 MB setelah kompresi.");

  var master = ensureMaster_();
  var root = ensureWorkspaceFolder_(master);
  var folder = ensureChildFolder_(root, "Batch " + batchNo + " — Foto Artikel");
  var safeCode = productCode.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").substring(0, 70) || "artikel";
  var extension = mimeType === "image/png" ? ".png" : (mimeType === "image/webp" ? ".webp" : ".jpg");
  var fileName = safeCode + extension;
  var previous = folder.getFilesByName(fileName);
  while (previous.hasNext()) previous.next().setTrashed(true);
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(base64), mimeType, fileName));
  file.setDescription("Foto artikel " + productCode + " untuk Batch " + batchNo + ". Dibuat dari BQQT PO Control.");
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareError) {
    file.setTrashed(true);
    throw new Error("Google Drive menolak akses gambar publik. Izinkan berbagi 'Anyone with the link', lalu coba lagi.");
  }
  return {
    ok: true,
    imageFileId: file.getId(),
    imageUrl: "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(file.getId()),
    viewUrl: file.getUrl()
  };
}

function saveManualOrder_(order) {
  var batchNo = Number(order.batch);
  var items = order.items || [];
  var buyerName = String(order.name || "").trim();
  if (!batchNo || !buyerName) throw new Error("Batch dan nama buyer wajib diisi.");
  if (buyerName.length > 150 || String(order.email || "").length > 200 || String(order.phone || "").length > 80 || String(order.address || "").length > 2000 || String(order.note || "").length > 2000 || String(order.shipmentNote || "").length > 1000) throw new Error("Data order terlalu panjang.");
  if (!items.length) throw new Error("Minimal pilih satu artikel.");
  if (order.legacyLocked || String(order.id || "").indexOf("LEGACY-") === 0) throw new Error("Order lama dikunci. Edit langsung di file lama kalau memang perlu.");

  var master = ensureMaster_();
  var requestedId = String(order.id || "");
  var requestedAsNew = !requestedId || requestedId.indexOf("NEW-") === 0;
  var orderId = stableMutationId_("ORD", batchNo, requestedId);
  var source = String(order.source || "MANUAL");
  if (source !== "FORM") source = "MANUAL";
  var ordersSheet = master.getSheetByName(TABLES.ORDERS.name);
  var lock = LockService.getScriptLock();
  var existing = null;
  try {
    lock.waitLock(15000);
    existing = findRowById_(ordersSheet, orderId);
    var createdAt = existing && existing.values[4] ? existing.values[4] : (order.createdAt ? new Date(order.createdAt) : new Date());
    var sourceKey = existing && existing.values[3] ? existing.values[3] : String(order.sourceKey || ("CMS:" + orderId));
    var row = [orderId, batchNo, source, sourceKey, createdAt, String(order.name || ""), String(order.email || ""), String(order.phone || ""), String(order.country || ""), String(order.address || ""), String(order.note || ""), String(order.shipping || "pending"), String(order.shipmentNote || "")];
    upsertRowById_(ordersSheet, orderId, row);
    replaceItems_(master, orderId, batchNo, items);
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
  var isNewOrder = !existing;
  var isSafeRetry = requestedAsNew && Boolean(existing);
  var activityTitle = isSafeRetry ? "Simpan ulang order tanpa duplikasi" : (isNewOrder ? (source === "FORM" ? "Order Form disinkronkan" : "Order manual ditambahkan") : "Order diperbarui");
  logActivity_(master, "ORDER", activityTitle, String(order.name || ""), batchNo, orderId, source === "FORM" ? "FORM" : "CMS");
  if (isNewOrder && source === "MANUAL") notifyNewOrder_(batchNo, orderId, "MANUAL");
  return { ok: true, message: isSafeRetry ? "Order sudah tersimpan. Percobaan ulang digabung tanpa membuat duplikat." : "Order manual tersimpan di BQQT PO Master.", orderId: orderId, deduplicated: isSafeRetry };
}

function updateOrder_(order) {
  if (order.legacyLocked || String(order.id || "").indexOf("LEGACY-") === 0) return saveOrderOverride_(order);
  return saveManualOrder_(order);
}

function deleteOrder_(payload) {
  var id = String(payload.orderId || "").trim();
  if (!id || id.indexOf("NEW-") === 0 || id.length > 180 || !/^[a-zA-Z0-9._:-]+$/.test(id)) throw new Error("ID order tidak valid.");
  var master = ensureMaster_();
  var ordersSheet = master.getSheetByName(TABLES.ORDERS.name);
  var itemsSheet = master.getSheetByName(TABLES.ITEMS.name);
  var checksSheet = master.getSheetByName(TABLES.CHECKS.name);
  var overridesSheet = master.getSheetByName(TABLES.OVERRIDES.name);
  var lock = LockService.getScriptLock();
  var deleted = {
    id: id,
    sourceKey: String(payload.sourceKey || id),
    name: String(payload.name || "Order"),
    batch: Number(payload.batch || 0),
    source: String(payload.source || "CMS")
  };
  var found = false;
  try {
    lock.waitLock(10000);
    var orderValues = ordersSheet.getDataRange().getDisplayValues();
    for (var r = orderValues.length - 1; r >= 1; r--) {
      if (String(orderValues[r][0]) !== id) continue;
      deleted.sourceKey = String(orderValues[r][3] || deleted.sourceKey);
      deleted.name = String(orderValues[r][5] || deleted.name);
      deleted.batch = Number(orderValues[r][1]) || deleted.batch;
      deleted.source = String(orderValues[r][2] || deleted.source);
      ordersSheet.deleteRow(r + 1);
      found = true;
    }
    deleteRowsByValue_(itemsSheet, 2, id);
    deleteRowsByValue_(checksSheet, 1, id);
    deleteRowsByValue_(overridesSheet, 1, id);
    upsertRowById_(master.getSheetByName(TABLES.ORDER_DELETIONS.name), id, [id, deleted.sourceKey, new Date(), deleted.name, deleted.batch, deleted.source]);
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
  CacheService.getScriptCache().remove("SNAPSHOT_V2100_LIGHT");
  logActivity_(master, "ORDER", "Order dihapus", deleted.name, deleted.batch || "", id, "CMS");
  return {
    ok: true,
    message: "Order " + deleted.name + " berhasil dihapus dari CMS." + (found ? "" : " Sheet sumber tetap tidak berubah."),
    orderId: id
  };
}

function deleteRowsByValue_(sheet, columnNo, value) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var values = sheet.getRange(2, columnNo, sheet.getLastRow() - 1, 1).getDisplayValues();
  var count = 0;
  for (var r = values.length - 1; r >= 0; r--) {
    if (String(values[r][0]) !== String(value)) continue;
    sheet.deleteRow(r + 2);
    count++;
  }
  return count;
}

function orderDeletionMap_(master) {
  var sheet = master.getSheetByName(TABLES.ORDER_DELETIONS.name);
  var map = { ids: {}, sourceKeys: {} };
  if (!sheet || sheet.getLastRow() < 2) return map;
  var values = sheet.getDataRange().getDisplayValues();
  for (var r = 1; r < values.length; r++) {
    if (values[r][0]) map.ids[String(values[r][0])] = true;
    if (values[r][1]) map.sourceKeys[String(values[r][1])] = true;
  }
  return map;
}

function applyOrderDeletions_(master, orders) {
  var deleted = orderDeletionMap_(master).ids;
  return (orders || []).filter(function (order) { return !deleted[String(order.id)]; });
}

function setShippingPaid_(payload) {
  var orderId = String(payload.orderId || "").trim();
  if (!orderId || orderId.length > 160 || !/^[a-zA-Z0-9._:-]+$/.test(orderId)) throw new Error("ID order tidak valid.");
  var paid = payload.paid === true;
  var paidAt = paid ? new Date() : "";
  var master = ensureMaster_();
  upsertRowById_(master.getSheetByName(TABLES.CHECKS.name), orderId, [orderId, paid, paidAt, new Date()]);
  CacheService.getScriptCache().remove("SNAPSHOT_V2100_LIGHT");
  logActivity_(master, "ORDER", paid ? "Ongkir ditandai lunas" : "Status ongkir dibatalkan", orderId, payload.batch || "", orderId, "CMS");
  return { ok: true, message: paid ? "Ongkir buyer ditandai sudah dibayar." : "Checklist pembayaran ongkir dibatalkan.", orderId: orderId, shippingPaid: paid, shippingPaidAt: paid ? paidAt.toISOString() : "" };
}

function applyOrderChecks_(master, orders) {
  var values = master.getSheetByName(TABLES.CHECKS.name).getDataRange().getValues();
  var checks = {};
  for (var r = 1; r < values.length; r++) if (values[r][0]) checks[String(values[r][0])] = values[r];
  for (var i = 0; i < orders.length; i++) {
    var row = checks[String(orders[i].id)];
    orders[i].shippingPaid = !!(row && (row[1] === true || String(row[1]).toUpperCase() === "TRUE"));
    orders[i].shippingPaidAt = row && row[2] ? (row[2] instanceof Date ? row[2].toISOString() : String(row[2])) : "";
  }
  return orders;
}

function saveOrderOverride_(order) {
  var id = String(order.id || "");
  var batchNo = Number(order.batch || 4);
  var items = order.items || [];
  if (!id || id.indexOf("LEGACY-") !== 0) throw new Error("ID order lama tidak valid.");
  if (!String(order.name || "").trim() || !items.length) throw new Error("Nama buyer dan minimal satu artikel wajib diisi.");
  var row = [
    id, batchNo, String(order.name || ""), String(order.email || ""), String(order.phone || ""),
    String(order.country || ""), String(order.address || ""), String(order.note || ""),
    String(order.shipping || "pending"), JSON.stringify(items), new Date(), String(order.shipmentNote || "")
  ];
  var master = ensureMaster_();
  upsertRowById_(master.getSheetByName(TABLES.OVERRIDES.name), id, row);
  logActivity_(master, "ORDER", "Koreksi order disimpan", String(order.name || ""), batchNo, id, "CMS");
  return { ok: true, message: "Koreksi tersimpan di Master. Baris asli tetap utuh.", orderId: id };
}

function applyOrderOverrides_(master, orders) {
  var values = master.getSheetByName(TABLES.OVERRIDES.name).getDataRange().getDisplayValues();
  var overrides = {};
  for (var r = 1; r < values.length; r++) if (values[r][0]) overrides[values[r][0]] = values[r];
  for (var i = 0; i < orders.length; i++) {
    var row = overrides[orders[i].id];
    if (!row) continue;
    var items = orders[i].items;
    try { items = JSON.parse(row[9] || "[]"); } catch (ignore) {}
    orders[i].name = row[2] || orders[i].name;
    orders[i].email = row[3];
    orders[i].phone = row[4];
    orders[i].country = row[5];
    orders[i].address = row[6];
    orders[i].note = row[7];
    orders[i].shipping = row[8] || "pending";
    orders[i].shipmentNote = row[11] || orders[i].shipmentNote || "";
    orders[i].items = items;
    orders[i].article = items.map(function (item) { return item.article; }).join(", ");
    orders[i].size = items.map(function (item) { return item.size; }).join(", ");
    orders[i].qty = sumItemQty_(items);
    orders[i].hasOverride = true;
  }
  return orders;
}

function orderFiles_(payload) {
  var kind = String(payload.kind || "label").toLowerCase();
  if (["label", "proof"].indexOf(kind) < 0) throw new Error("Jenis file tidak valid.");
  var requested = payload.orderIds instanceof Array ? payload.orderIds : [payload.orderId];
  var ids = {};
  for (var i = 0; i < requested.length && i < 60; i++) if (requested[i]) ids[String(requested[i])] = true;
  if (!Object.keys(ids).length) throw new Error("Pilih minimal satu order.");

  var props = PropertiesService.getScriptProperties();
  var master = ensureMaster_();
  var orders = applyOrderChecks_(master, applyOrderDeletions_(master, applyOrderOverrides_(master, readLegacyHistoryOrders_(props.getProperty(CFG.V1_ID)))
    .concat(applyOrderOverrides_(master, readLegacyOrders_(props.getProperty(CFG.B4_SHEET_ID), 4)))
    .concat(readMasterOrders_(master, "ALL"))));

  var files = [];
  var selectedOrders = [];
  for (var o = 0; o < orders.length; o++) {
    if (!ids[String(orders[o].id)]) continue;
    selectedOrders.push(orders[o]);
    var url = kind === "label" ? orders[o].labelUrl : orders[o].proofUrl;
    if (!url) continue;
    var fileId = driveFileId_(url);
    if (!fileId) continue;
    try {
      var file = DriveApp.getFileById(fileId);
      var blob = file.getBlob();
      files.push({
        orderId: orders[o].id,
        buyer: orders[o].name,
        name: file.getName(),
        mimeType: blob.getContentType() || file.getMimeType() || "application/octet-stream",
        base64: Utilities.base64Encode(blob.getBytes())
      });
    } catch (fileError) {
      console.warn("File order " + orders[o].id + " tidak dapat dibaca: " + fileError.message);
    }
  }
  if (!selectedOrders.length) throw new Error("Order tidak ditemukan.");
  if (kind === "proof" && !files.length) throw new Error("Bukti transfer belum tersedia.");
  return { ok: true, kind: kind, files: files, orders: selectedOrders };
}

function driveFileId_(url) {
  var value = String(url || "");
  var match = value.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || value.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  return match ? match[1] : "";
}

function saveFinance_(transaction) {
  var master = ensureMaster_();
  var batchNo = String(transaction.batch) === "0" ? 0 : Number(transaction.batch || 4);
  var requestedId = String(transaction.id || "");
  var requestedAsNew = !requestedId || requestedId.indexOf("NEW-") === 0;
  var id = stableMutationId_("FIN", batchNo, requestedId);
  var isImportedCorrection = id.indexOf("FIN-IMPORT-") === 0;
  if (!requestedAsNew && financeWasDeleted_(master, id)) throw new Error("Transaksi ini sudah dihapus dari perangkat lain. Muat ulang dashboard.");
  var gross = financeAmount_(transaction.usdGross, 10000000, "USD bruto");
  var fee = financeAmount_(transaction.fee, 10000000, "Fee PayPal");
  var usdOut = financeAmount_(transaction.usdOut, 10000000, "USD keluar");
  var currency = String(transaction.currency || (gross || usdOut ? "USD" : "IDR")).toUpperCase();
  var idrIn = financeAmount_(transaction.idrIn, 1000000000000, "IDR masuk");
  var idrOut = financeAmount_(transaction.idrOut, 1000000000000, "IDR keluar");
  if (!String(transaction.label || "").trim()) throw new Error("Nama transaksi wajib diisi.");
  if (String(transaction.label || "").length > 250 || String(transaction.note || "").length > 2000) throw new Error("Nama atau catatan transaksi terlalu panjang.");
  if (["IDR", "USD"].indexOf(currency) < 0) throw new Error("Mata uang harus IDR atau USD.");
  if (currency === "IDR" && !idrIn && !idrOut) throw new Error("Isi IDR masuk atau IDR keluar.");
  if (currency === "USD" && !gross && !fee && !usdOut) throw new Error("Isi nominal USD.");
  var financeSheet = master.getSheetByName(TABLES.FINANCE.name);
  var lock = LockService.getScriptLock();
  var existing = null;
  try {
    lock.waitLock(15000);
    existing = findRowById_(financeSheet, id);
    var createdAt = existing && existing.values[16] ? existing.values[16] : new Date();
    var correctedAt = isImportedCorrection ? new Date() : (transaction.correctedAt || (existing && existing.values[17]) || "");
    var row = [
      id, transaction.date ? new Date(transaction.date + "T00:00:00") : new Date(), batchNo,
      String(transaction.label || ""), String(transaction.type || "Pendapatan"), currency,
      idrIn, idrOut, gross, fee, usdOut, gross - fee,
      String(transaction.status || "-"), String(transaction.paymentMethod || "Manual"),
      String(transaction.orderId || ""), String(transaction.note || ""), createdAt, correctedAt
    ];
    upsertRowById_(financeSheet, id, row);
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
  var isNewTransaction = !existing;
  var isSafeRetry = requestedAsNew && Boolean(existing);
  logActivity_(master, "FINANCE", isSafeRetry ? "Simpan ulang transaksi tanpa duplikasi" : (isNewTransaction ? "Transaksi ditambahkan" : "Transaksi diperbarui"), String(transaction.label || ""), batchNo === 0 ? "1–3" : batchNo, id, "CMS");
  return { ok: true, message: isSafeRetry ? "Transaksi sudah tersimpan. Percobaan ulang digabung tanpa membuat duplikat." : (isImportedCorrection ? "Koreksi transaksi " : "Transaksi manual ") + (batchNo === 0 ? "Historis 1–3" : "Batch " + batchNo) + " tersimpan.", transactionId: id, deduplicated: isSafeRetry };
}

function financeWasDeleted_(master, id) {
  var values = master.getSheetByName(TABLES.FINANCE_DELETIONS.name).getDataRange().getDisplayValues();
  for (var r = 1; r < values.length; r++) if (String(values[r][0]) === String(id)) return true;
  return false;
}

function deleteFinance_(payload) {
  var id = String(payload.transactionId || "").trim();
  if (!id || id.indexOf("NEW-") === 0 || id.length > 180 || !/^[a-zA-Z0-9._:-]+$/.test(id)) throw new Error("ID transaksi tidak valid.");
  var master = ensureMaster_();
  var sheet = master.getSheetByName(TABLES.FINANCE.name);
  var lock = LockService.getScriptLock();
  var deleted = null;
  try {
    lock.waitLock(10000);
    var values = sheet.getDataRange().getDisplayValues();
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][0]) !== id) continue;
      deleted = { label: values[r][3] || "Tanpa nama", batch: Number(values[r][2]) || 0 };
      sheet.deleteRow(r + 1);
      upsertRowById_(master.getSheetByName(TABLES.FINANCE_DELETIONS.name), id, [id, new Date(), deleted.label, deleted.batch]);
      break;
    }
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
  if (!deleted) throw new Error("Transaksi tidak ditemukan atau sudah dihapus.");
  logActivity_(master, "FINANCE", "Transaksi dihapus", deleted.label, deleted.batch === 0 ? "1–3" : deleted.batch, id, "CMS");
  return { ok: true, message: "Transaksi " + deleted.label + " berhasil dihapus.", transactionId: id };
}

function financeAmount_(value, maximum, label) {
  var number = Number(value || 0);
  if (!isFinite(number) || number < 0 || number > maximum) throw new Error(label + " tidak valid.");
  return number;
}

function saveFinanceSettings_(payload) {
  var master = ensureMaster_();
  var rate = Number(payload.usdIdrRate || 0);
  if (!isFinite(rate) || rate < 1000 || rate > 100000) throw new Error("Kurs USD ke IDR tidak valid.");
  upsertRowById_(master.getSheetByName(TABLES.SETTINGS.name), "USD_IDR_RATE", ["USD_IDR_RATE", rate, new Date()]);
  logActivity_(master, "SYSTEM", "Kurs USD diperbarui", "Rp" + formatInteger_(rate) + " / USD", "", "USD_IDR_RATE", "CMS");
  return { ok: true, message: "Kurs disimpan: Rp" + formatInteger_(rate) + " / USD.", financeSettings: { usdIdrRate: rate } };
}

function readFinanceSettings_(master) {
  var sheet = master.getSheetByName(TABLES.SETTINGS.name);
  var values = sheet.getDataRange().getDisplayValues();
  var rate = 17000;
  var found = false;
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][0]) !== "USD_IDR_RATE") continue;
    rate = numberFromDisplay_(values[r][1]) || 17000;
    found = true;
    break;
  }
  if (!found) upsertRowById_(sheet, "USD_IDR_RATE", ["USD_IDR_RATE", rate, new Date()]);
  return { usdIdrRate: rate };
}

function getPushConfig_() {
  var master = ensureMaster_();
  var publicKey = settingValue_(master, "PUSH_PUBLIC_KEY");
  var subscriptions = activePushSubscriptions_(master);
  return {
    ok: true,
    configured: Boolean(publicKey && settingValue_(master, "PUSH_PRIVATE_KEY")),
    publicKey: publicKey,
    subscriptionCount: subscriptions.length,
    // Do not call ScriptApp while merely opening the CMS. A deployment that has
    // not approved the new scope must still be able to load without an error.
    triggerConfigured: settingValue_(master, "PUSH_TRIGGER_READY") === "TRUE",
    authorizationRequired: settingValue_(master, "PUSH_TRIGGER_READY") !== "TRUE"
  };
}

function savePushConfig_(payload) {
  var publicKey = String(payload.publicKey || "").trim();
  var privateKey = String(payload.privateKey || "").trim();
  var webhookUrl = String(payload.webhookUrl || "").trim();
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(publicKey)) throw new Error("Public key notifikasi tidak valid.");
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(privateKey)) throw new Error("Private key notifikasi tidak valid.");
  if (!/^https:\/\//i.test(webhookUrl)) throw new Error("Webhook notifikasi wajib HTTPS.");
  var master = ensureMaster_();
  saveSettingValue_(master, "PUSH_PUBLIC_KEY", publicKey);
  saveSettingValue_(master, "PUSH_PRIVATE_KEY", privateKey);
  PropertiesService.getScriptProperties().setProperty(CFG.PUSH_WEBHOOK, webhookUrl);
  var triggerConfigured = false;
  var authorizationRequired = false;
  try {
    setupNotificationTriggers_();
    triggerConfigured = true;
    saveSettingValue_(master, "PUSH_TRIGGER_READY", "TRUE");
    logActivity_(master, "SYSTEM", "Notifikasi dikonfigurasi", "Trigger order aktif", "", "PUSH_CONFIG", "CMS");
  } catch (triggerError) {
    // VAPID/device setup may continue. The owner can approve the trigger scope
    // once from the Apps Script editor with BQQT_AUTHORIZE_NOTIFICATIONS.
    authorizationRequired = true;
    saveSettingValue_(master, "PUSH_TRIGGER_READY", "FALSE");
    console.warn("Trigger notifikasi menunggu otorisasi: " + triggerError.message);
  }
  return {
    ok: true,
    configured: true,
    publicKey: publicKey,
    triggerConfigured: triggerConfigured,
    authorizationRequired: authorizationRequired,
    message: triggerConfigured ? "Notifikasi order siap dipakai." : "Perangkat siap. Otorisasi trigger Google masih diperlukan."
  };
}

function savePushSubscription_(payload) {
  var subscription = payload.subscription || {};
  var endpoint = String(subscription.endpoint || "");
  var keys = subscription.keys || {};
  if (!/^https:\/\//i.test(endpoint) || !keys.p256dh || !keys.auth) throw new Error("Subscription perangkat tidak valid.");
  var id = "PUSH-" + digestId_(endpoint);
  var now = new Date();
  var row = [id, endpoint, JSON.stringify({ p256dh: String(keys.p256dh), auth: String(keys.auth) }), String(payload.userAgent || "").slice(0, 400), true, now, now];
  var master = ensureMaster_();
  upsertRowById_(master.getSheetByName(TABLES.PUSH.name), id, row);
  logActivity_(master, "SYSTEM", "Notifikasi perangkat aktif", "Perangkat admin terdaftar", "", id, "PWA");
  return { ok: true, subscriptionId: id, message: "Notifikasi aktif di perangkat ini." };
}

function pushDeliveryState_() {
  var master = ensureMaster_();
  return {
    ok: true,
    publicKey: settingValue_(master, "PUSH_PUBLIC_KEY"),
    privateKey: settingValue_(master, "PUSH_PRIVATE_KEY"),
    subscriptions: activePushSubscriptions_(master)
  };
}

function activePushSubscriptions_(master) {
  var values = master.getSheetByName(TABLES.PUSH.name).getDataRange().getDisplayValues();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    if (!values[r][0] || String(values[r][4]).toUpperCase() === "FALSE") continue;
    try { out.push({ id: values[r][0], subscription: { endpoint: values[r][1], keys: JSON.parse(values[r][2] || "{}") } }); } catch (ignore) {}
  }
  return out;
}

function disablePushSubscriptions_(payload) {
  var ids = {};
  var requested = payload.ids instanceof Array ? payload.ids : [];
  for (var i = 0; i < requested.length; i++) ids[String(requested[i])] = true;
  var sheet = ensureMaster_().getSheetByName(TABLES.PUSH.name);
  var values = sheet.getDataRange().getValues();
  var changed = 0;
  for (var r = 1; r < values.length; r++) {
    if (!ids[String(values[r][0])]) continue;
    sheet.getRange(r + 1, 5).setValue(false);
    sheet.getRange(r + 1, 7).setValue(new Date());
    changed++;
  }
  return { ok: true, disabled: changed };
}

function settingValue_(master, key) {
  var values = master.getSheetByName(TABLES.SETTINGS.name).getDataRange().getDisplayValues();
  for (var r = 1; r < values.length; r++) if (String(values[r][0]) === String(key)) return String(values[r][1] || "");
  return "";
}

function saveSettingValue_(master, key, value) {
  upsertRowById_(master.getSheetByName(TABLES.SETTINGS.name), key, [key, value, new Date()]);
}

function setupNotificationTriggers_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) if (triggers[i].getHandlerFunction() === "onOrderFormSubmit_") ScriptApp.deleteTrigger(triggers[i]);
  var props = PropertiesService.getScriptProperties();
  var ids = [props.getProperty(CFG.B4_SHEET_ID), props.getProperty(CFG.MASTER_ID)];
  var created = {};
  for (var j = 0; j < ids.length; j++) {
    var id = String(ids[j] || "");
    if (!id || created[id]) continue;
    ScriptApp.newTrigger("onOrderFormSubmit_").forSpreadsheet(id).onFormSubmit().create();
    created[id] = true;
  }
}

/**
 * Run this ONCE from the Apps Script editor after installing appsscript.json.
 * Google will show its permission screen and approve script.scriptapp for the
 * owner. The web app never asks every CMS device for this owner-only access.
 */
function BQQT_AUTHORIZE_NOTIFICATIONS() {
  setupNotificationTriggers_();
  var master = ensureMaster_();
  saveSettingValue_(master, "PUSH_TRIGGER_READY", "TRUE");
  logActivity_(master, "SYSTEM", "Trigger notifikasi diotorisasi", "Order Form siap mengirim push", "", "PUSH_TRIGGER", "APPS_SCRIPT");
  return "BERHASIL — trigger notifikasi order sudah aktif.";
}

function onOrderFormSubmit_(event) {
  try {
    var sheet = event && event.range ? event.range.getSheet() : null;
    var name = sheet ? sheet.getName() : "";
    var match = name.match(/FORM_B(\d+)/i);
    var batchNo = match ? Number(match[1]) : 4;
    var rowNo = event && event.range ? event.range.getRow() : new Date().getTime();
    if (batchNo === 4) logActivity_(ensureMaster_(), "ORDER", "Order Form baru", "Respons baru diterima", batchNo, "FORM-" + batchNo + "-" + rowNo, "FORM");
    notifyNewOrder_(batchNo, "FORM-" + batchNo + "-" + rowNo, "FORM");
  } catch (error) { console.error("Push trigger gagal: " + error.message); }
}

function notifyNewOrder_(batchNo, orderId, source) {
  var props = PropertiesService.getScriptProperties();
  var webhook = props.getProperty(CFG.PUSH_WEBHOOK);
  var secret = props.getProperty(CFG.SECRET);
  if (!webhook || !secret) return;
  try {
    UrlFetchApp.fetch(webhook, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ secret: secret, event: { batch: Number(batchNo || 4), orderId: String(orderId || ""), source: String(source || "FORM") } }),
      muteHttpExceptions: true
    });
  } catch (error) { console.warn("Notifikasi order gagal dikirim: " + error.message); }
}

function testPush_() {
  var props = PropertiesService.getScriptProperties();
  var webhook = props.getProperty(CFG.PUSH_WEBHOOK);
  var secret = props.getProperty(CFG.SECRET);
  if (!webhook || !secret) throw new Error("Notifikasi belum dikonfigurasi.");
  UrlFetchApp.fetch(webhook, {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    payload: JSON.stringify({ secret: secret, event: { type: "TEST", batch: 4, orderId: "TEST-" + new Date().getTime(), source: "CMS" } })
  });
  return { ok: true, message: "Tes notifikasi dikirim." };
}

function digestId_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value || ""), Utilities.Charset.UTF_8);
  var out = "";
  for (var i = 0; i < bytes.length; i++) out += ("0" + ((bytes[i] + 256) % 256).toString(16)).slice(-2);
  return out.slice(0, 24);
}

function previewFinanceImport_(payload) {
  var parsed = readLegacyFinanceImport_(payload.financeSheetUrl);
  return {
    ok: true,
    sourceName: parsed.sourceName,
    totalRows: parsed.rows.length,
    historyRows: parsed.rows.filter(function (row) { return row.batch === 0; }).length,
    batch4Rows: parsed.rows.filter(function (row) { return row.batch === 4; }).length,
    totals: summarizeImportRows_(parsed.rows),
    firstDate: parsed.rows.length ? parsed.rows[0].date : "",
    lastDate: parsed.rows.length ? parsed.rows[parsed.rows.length - 1].date : ""
  };
}

function importLegacyFinance_(payload) {
  var parsed = readLegacyFinanceImport_(payload.financeSheetUrl);
  var master = ensureMaster_();
  var sheet = master.getSheetByName(TABLES.FINANCE.name);
  var existingValues = sheet.getDataRange().getValues();
  var existing = {};
  for (var e = 1; e < existingValues.length; e++) if (existingValues[e][0]) existing[String(existingValues[e][0])] = e;
  var deletedValues = master.getSheetByName(TABLES.FINANCE_DELETIONS.name).getDataRange().getDisplayValues();
  var deletedIds = {};
  for (var d = 1; d < deletedValues.length; d++) if (deletedValues[d][0]) deletedIds[String(deletedValues[d][0])] = true;
  var added = 0;
  var repaired = 0;
  var unchanged = 0;
  var skippedDeleted = 0;
  var output = [];
  for (var i = 0; i < parsed.rows.length; i++) {
    var item = parsed.rows[i];
    if (deletedIds[item.id]) {
      skippedDeleted += 1;
      continue;
    }
    var importedRow = [
      item.id, new Date(item.date + "T00:00:00"), item.batch, item.label, item.type, item.currency,
      item.idrIn, item.idrOut, item.usdGross, item.fee, item.usdOut, item.usdGross - item.fee,
      item.status, item.paymentMethod, "", item.note, new Date(), ""
    ];
    if (existing[item.id] !== undefined) {
      var rowIndex = existing[item.id];
      // A historical transaction corrected from the CMS is authoritative.
      // Re-importing the old workbook must never overwrite that correction.
      if (existingValues[rowIndex][17]) {
        unchanged += 1;
        continue;
      }
      var changed = false;
      // Repair only the imported numeric/currency copy. Batch edits, labels, notes,
      // order links, and manual CMS transactions are deliberately preserved.
      for (var c = 5; c <= 11; c++) {
        if (!sameFinanceValue_(existingValues[rowIndex][c], importedRow[c])) changed = true;
        existingValues[rowIndex][c] = importedRow[c];
      }
      if (changed) repaired += 1;
      else unchanged += 1;
      continue;
    }
    output.push(importedRow);
    existing[item.id] = existingValues.length + output.length - 1;
    added += 1;
  }
  if (existingValues.length > 1 && repaired) {
    sheet.getRange(2, 1, existingValues.length - 1, TABLES.FINANCE.headers.length).setValues(existingValues.slice(1));
  }
  if (output.length) sheet.getRange(sheet.getLastRow() + 1, 1, output.length, TABLES.FINANCE.headers.length).setValues(output);
  logActivity_(master, "IMPORT", "Import keuangan selesai", added + " baru · " + repaired + " diperbaiki · " + skippedDeleted + " tetap dihapus", "1–4", "FINANCE_IMPORT", "CMS");
  return {
    ok: true,
    message: added + " transaksi ditambah, " + repaired + " transaksi impor diperbaiki, " + unchanged + " sudah benar, " + skippedDeleted + " tetap dihapus. Transaksi manual CMS tidak disentuh.",
    imported: added,
    repaired: repaired,
    unchanged: unchanged,
    skippedDeleted: skippedDeleted,
    totalSourceRows: parsed.rows.length
  };
}

function sameFinanceValue_(left, right) {
  if (typeof right === "number") return Math.abs(Number(left || 0) - right) < 0.000001;
  return String(left || "") === String(right || "");
}

function readLegacyFinanceImport_(url) {
  var sourceId = resolveFileId_(url);
  if (!sourceId) throw new Error("Link Sheet Keuangan lama wajib diisi.");
  var book = SpreadsheetApp.openById(sourceId);
  var sheet = book.getSheetByName("Transaksi");
  if (!sheet) throw new Error("Tab Transaksi tidak ditemukan di Sheet Keuangan lama.");
  var values = sheet.getDataRange().getDisplayValues();
  var rawValues = sheet.getDataRange().getValues();
  if (!values.length) throw new Error("Tab Transaksi kosong.");
  var headers = headerMapFromRow_(values[0]);
  var required = ["tanggal", "transaksi", "jenis"];
  for (var h = 0; h < required.length; h++) if (headers[required[h]] === undefined) throw new Error("Kolom " + required[h] + " tidak ditemukan di tab Transaksi.");
  var token = sourceId.slice(-10);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var dateText = valueByHeaders_(values[r], headers, ["tanggal"]);
    var label = valueByHeaders_(values[r], headers, ["transaksi"]);
    if (!dateText || !label) continue;
    var rawDate = rawValues[r][headers["tanggal"]];
    var normalizedDate = rawDate instanceof Date ? Utilities.formatDate(rawDate, Session.getScriptTimeZone(), "yyyy-MM-dd") : importDate_(dateText);
    if (!normalizedDate) continue;
    var usdGross = numericValueByHeaders_(rawValues[r], values[r], headers, ["usd bruto"]);
    var fee = numericValueByHeaders_(rawValues[r], values[r], headers, ["fee paypal"]);
    var usdOut = numericValueByHeaders_(rawValues[r], values[r], headers, ["usd keluar"]);
    var source = valueByHeaders_(values[r], headers, ["sumber"]);
    rows.push({
      id: "FIN-IMPORT-" + token + "-R" + (r + 1),
      date: normalizedDate,
      batch: /\bPO\s*[-_ ]?4\b/i.test(label) ? 4 : 0,
      label: label,
      type: valueByHeaders_(values[r], headers, ["jenis"]) || "Lainnya",
      currency: usdGross || fee || usdOut ? "USD" : "IDR",
      idrIn: numericValueByHeaders_(rawValues[r], values[r], headers, ["idr masuk"]),
      idrOut: numericValueByHeaders_(rawValues[r], values[r], headers, ["idr keluar"]),
      usdGross: usdGross,
      fee: fee,
      usdOut: usdOut,
      status: valueByHeaders_(values[r], headers, ["status paypal"]) || "-",
      paymentMethod: source || "Manual",
      note: valueByHeaders_(values[r], headers, ["keterangan"])
    });
  }
  if (!rows.length) throw new Error("Tidak ada transaksi yang bisa diimpor.");
  rows.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  return { sourceName: book.getName(), rows: rows };
}

function numericValueByHeaders_(rawRow, displayRow, headers, aliases) {
  for (var i = 0; i < aliases.length; i++) {
    var index = headers[normalizeHeader_(aliases[i])];
    if (index === undefined) continue;
    var raw = rawRow[index];
    if (typeof raw === "number" && isFinite(raw)) return raw;
    if (raw !== null && raw !== "" && !isNaN(Number(raw))) return Number(raw);
    return numberFromDisplay_(displayRow[index]);
  }
  return 0;
}

function summarizeImportRows_(rows) {
  var totals = { idrIn: 0, idrOut: 0, usdGross: 0, fee: 0, usdOut: 0 };
  for (var i = 0; i < rows.length; i++) {
    totals.idrIn += rows[i].idrIn;
    totals.idrOut += rows[i].idrOut;
    totals.usdGross += rows[i].usdGross;
    totals.fee += rows[i].fee;
    totals.usdOut += rows[i].usdOut;
  }
  return totals;
}

function setBatchStatus_(payload) {
  var batchNo = Number(payload.batchNo);
  var status = String(payload.status || "").toUpperCase();
  if (!batchNo || ["ACTIVE", "CLOSED", "DRAFT"].indexOf(status) < 0) throw new Error("Status batch tidak valid.");
  var master = ensureMaster_();
  var sheet = master.getSheetByName(TABLES.BATCHES.name);
  var values = sheet.getDataRange().getValues();
  var target = -1;
  for (var r = 1; r < values.length; r++) if (Number(values[r][1]) === batchNo) target = r;
  if (target < 0) throw new Error("Batch tidak ditemukan.");
  if (status === "ACTIVE") {
    for (var i = 1; i < values.length; i++) {
      if (Number(values[i][1]) !== batchNo && String(values[i][3]).toUpperCase() === "ACTIVE") {
        sheet.getRange(i + 1, 4).setValue("CLOSED");
        if (String(values[i][12]) === "MASTER") setFormAccepting_(values[i][11] || values[i][4], false);
      }
    }
    sheet.getRange(target + 1, 8).setValue(new Date());
  }
  sheet.getRange(target + 1, 4).setValue(status);
  var isMasterBatch = String(values[target][12]) === "MASTER";
  if (isMasterBatch) setFormAccepting_(values[target][11] || values[target][4], status === "ACTIVE");
  var productSync = { added: 0, message: "" };
  if (status === "ACTIVE" && isMasterBatch) {
    try {
      var formId = values[target][11] || resolveFileId_(values[target][4]);
      if (formId) productSync = syncBatchProductsFromForm_(master, batchNo, FormApp.openById(formId));
    } catch (productSyncError) {
      productSync.message = "Batch aktif, tetapi katalog artikel Form belum tersinkron: " + productSyncError.message;
      console.warn(productSync.message);
    }
  }
  var suffix = String(values[target][12]) === "LEGACY_READ_ONLY" ? " Form lama tidak diubah." : "";
  logActivity_(master, "BATCH", "Status batch diubah", "Batch " + batchNo + " → " + status, batchNo, "batch-" + batchNo, "CMS");
  var syncSuffix = productSync.message ? " " + productSync.message : "";
  return { ok: true, message: "Batch " + batchNo + " sekarang " + status + "." + suffix + syncSuffix, productSync: productSync };
}

function logActivity_(master, type, title, detail, batchNo, referenceId, source) {
  try { CacheService.getScriptCache().remove("SNAPSHOT_V2100_LIGHT"); } catch (ignoreCache) {}
  var lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(5000)) return;
    var sheet = master.getSheetByName(TABLES.ACTIVITY.name);
    if (!sheet) return;
    sheet.appendRow([
      "LOG-" + new Date().getTime() + "-" + Utilities.getUuid(), new Date(), String(type || "SYSTEM").toUpperCase(),
      String(title || "Aktivitas sistem").slice(0, 180), String(detail || "").slice(0, 500), String(batchNo === undefined ? "" : batchNo),
      String(referenceId || "").slice(0, 180), String(source || "CMS").slice(0, 80)
    ]);
  } catch (error) {
    console.warn("Activity log gagal: " + error.message);
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
}

function readActivity_(master, limit) {
  var sheet = master.getSheetByName(TABLES.ACTIVITY.name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var count = Math.max(1, Math.min(Number(limit || 150), 300));
  var last = sheet.getLastRow();
  var start = Math.max(2, last - count + 1);
  var length = last - start + 1;
  var range = sheet.getRange(start, 1, length, TABLES.ACTIVITY.headers.length);
  var display = range.getDisplayValues();
  var raw = range.getValues();
  var out = [];
  for (var r = display.length - 1; r >= 0; r--) {
    var date = raw[r][1] instanceof Date ? raw[r][1].toISOString() : String(display[r][1] || "");
    out.push({
      id: display[r][0], timestamp: date, type: display[r][2] || "SYSTEM", title: display[r][3] || "Aktivitas sistem",
      detail: display[r][4] || "", batch: display[r][5] || "", referenceId: display[r][6] || "", source: display[r][7] || "CMS"
    });
  }
  return out;
}

function ensureMaster_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(CFG.MASTER_ID);
  var book = null;
  var created = false;
  if (id) { try { book = SpreadsheetApp.openById(id); } catch (ignore) {} }
  if (!book) {
    book = SpreadsheetApp.create("BQQT PO Master");
    props.setProperty(CFG.MASTER_ID, book.getId());
    created = true;
  }
  if (created || props.getProperty(CFG.SCHEMA_VERSION) !== "2128") {
    var names = Object.keys(TABLES);
    for (var i = 0; i < names.length; i++) ensureTable_(book, TABLES[names[i]]);
    var blank = book.getSheetByName("Sheet1");
    if (blank && book.getSheets().length > 1 && blank.getLastRow() === 0) book.deleteSheet(blank);
    ensurePaypalReleaseTrigger_();
    props.setProperty(CFG.SCHEMA_VERSION, "2128");
  }
  return book;
}

function ensureTable_(book, spec) {
  var sheet = book.getSheetByName(spec.name) || book.insertSheet(spec.name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, spec.headers.length).setBackground("#111111").setFontColor("#ffffff").setFontWeight("bold");
    sheet.autoResizeColumns(1, spec.headers.length);
  } else {
    // Safe schema upgrade: only fill newly appended header cells. Existing
    // values and legacy source sheets are never shifted or rewritten.
    var currentHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), spec.headers.length)).getDisplayValues()[0];
    for (var h = 0; h < spec.headers.length; h++) {
      if (!currentHeaders[h]) sheet.getRange(1, h + 1).setValue(spec.headers[h]);
    }
  }
  return sheet;
}

function readBatches_(master) {
  var values = master.getSheetByName(TABLES.BATCHES.name).getDataRange().getDisplayValues();
  var rows = [];
  for (var r = 1; r < values.length; r++) if (values[r][0]) rows.push(batchFromRow_(values[r]));
  rows.sort(function (a, b) { return batchSort_(a.number) - batchSort_(b.number); });
  return rows;
}

function batchFromRow_(row) {
  return {
    id: row[0], number: /^\d+$/.test(String(row[1])) ? Number(row[1]) : row[1], name: row[2], status: row[3],
    formUrl: row[4], sheetUrl: row[5], responseTab: row[6], openedAt: row[7], closesAt: row[8],
    color: row[9] || "#eaff00", note: row[10] || "", formId: row[11] || "", sourceMode: row[12] || "MASTER", editFormUrl: row[14] || (row[11] ? "https://docs.google.com/forms/d/" + row[11] + "/edit" : ""), orders: 0, items: 0
  };
}

function batchSort_(value) { return String(value) === "1–3" ? 1 : Number(value) || 9999; }

function readProducts_(master, batchNo) {
  var values = master.getSheetByName(TABLES.PRODUCTS.name).getDataRange().getDisplayValues();
  var out = [];
  for (var r = 1; r < values.length; r++) {
    if (Number(values[r][1]) !== Number(batchNo) || String(values[r][6]).toUpperCase() === "FALSE") continue;
    out.push({ id: values[r][0], batch: Number(values[r][1]), article: values[r][2], priceIdr: Number(values[r][3]) || 0, priceUsd: Number(values[r][4]) || 0, sizes: splitCsv_(values[r][5]) });
  }
  return out;
}

function saveProducts_(master, batchNo, products) {
  var sheet = master.getSheetByName(TABLES.PRODUCTS.name);
  for (var i = 0; i < products.length; i++) {
    var id = "PROD-" + batchNo + "-" + (i + 1);
    var sizes = products[i].sizes instanceof Array ? products[i].sizes : splitCsv_(products[i].sizes);
    upsertRowById_(sheet, id, [id, batchNo, productLabel_(products[i]), Number(products[i].priceIdr || 0), Number(products[i].priceUsd || 0), sizes.join(", "), true, new Date()]);
  }
}

function seedBatch4Products_(master, form) {
  return syncBatchProductsFromForm_(master, 4, form);
}

function syncBatchProductsFromForm_(master, batchNo, form) {
  batchNo = Number(batchNo);
  if (!batchNo) throw new Error("Nomor batch tidak valid.");
  var choices = readFormChoices_(form, ["article", "artikel"]);
  if (!choices.length) throw new Error("Pilihan Article/Artikel tidak ditemukan di Form Batch " + batchNo + ".");
  var formSizes = readFormChoices_(form, ["size", "ukuran"]);
  if (!formSizes.length) formSizes = ["M", "L", "XL", "XXL", "Other"];

  var existing = readProducts_(master, batchNo);
  var seen = {};
  for (var e = 0; e < existing.length; e++) seen[normalizeHeader_(existing[e].article)] = true;

  var sheet = master.getSheetByName(TABLES.PRODUCTS.name);
  var added = 0;
  for (var i = 0; i < choices.length; i++) {
    var article = String(choices[i] || "").trim();
    var key = normalizeHeader_(article);
    if (!key || seen[key]) continue;
    var id = "PROD-" + batchNo + "-FORM-" + Utilities.getUuid();
    upsertRowById_(sheet, id, [id, batchNo, article, 0, 0, formSizes.join(", "), true, new Date()]);
    seen[key] = true;
    added++;
  }
  if (added) {
    CacheService.getScriptCache().remove("SNAPSHOT_V2100_LIGHT");
    logActivity_(master, "SYSTEM", "Artikel Form disinkronkan", added + " artikel baru ditambahkan ke dropdown manual Batch " + batchNo, batchNo, "batch-" + batchNo, "FORM");
  }
  return { added: added, message: added ? added + " artikel baru dari Form masuk ke dropdown manual." : "Data terbaru sudah sinkron. Tidak ada artikel Form baru." };
}

function readMasterOrders_(master, batchNo) {
  var orderValues = master.getSheetByName(TABLES.ORDERS.name).getDataRange().getDisplayValues();
  var itemValues = master.getSheetByName(TABLES.ITEMS.name).getDataRange().getDisplayValues();
  var readAll = String(batchNo).toUpperCase() === "ALL";
  var itemsByOrder = {};
  for (var i = 1; i < itemValues.length; i++) {
    if (!readAll && Number(itemValues[i][2]) !== Number(batchNo)) continue;
    if (!itemsByOrder[itemValues[i][1]]) itemsByOrder[itemValues[i][1]] = [];
    itemsByOrder[itemValues[i][1]].push({ id: itemValues[i][0], article: itemValues[i][3], size: itemValues[i][4], qty: Number(itemValues[i][5]) || 1, priceIdr: Number(itemValues[i][6]) || 0, priceUsd: Number(itemValues[i][7]) || 0, stockType: String(itemValues[i][8] || "PO").toUpperCase() === "READY_STOCK" ? "READY_STOCK" : "PO" });
  }
  var out = [];
  for (var r = 1; r < orderValues.length; r++) {
    if (!readAll && Number(orderValues[r][1]) !== Number(batchNo)) continue;
    out.push(orderFromParts_(orderValues[r], itemsByOrder[orderValues[r][0]] || []));
  }
  return attachMasterProofLinks_(master, out);
}

function readMasterOrderStats_(master) {
  var orderValues = master.getSheetByName(TABLES.ORDERS.name).getDataRange().getDisplayValues();
  var itemValues = master.getSheetByName(TABLES.ITEMS.name).getDataRange().getDisplayValues();
  var deleted = orderDeletionMap_(master).ids;
  var stats = {};
  for (var r = 1; r < orderValues.length; r++) {
    if (deleted[String(orderValues[r][0])]) continue;
    var orderBatch = Number(orderValues[r][1]);
    if (!orderBatch) continue;
    if (!stats[orderBatch]) stats[orderBatch] = { orders: 0, items: 0 };
    stats[orderBatch].orders += 1;
  }
  for (var i = 1; i < itemValues.length; i++) {
    if (deleted[String(itemValues[i][1])]) continue;
    var itemBatch = Number(itemValues[i][2]);
    if (!itemBatch) continue;
    if (!stats[itemBatch]) stats[itemBatch] = { orders: 0, items: 0 };
    stats[itemBatch].items += Math.max(1, Number(itemValues[i][5]) || 1);
  }
  return stats;
}

function attachMasterProofLinks_(master, orders) {
  var cache = {};
  for (var i = 0; i < orders.length; i++) {
    if (orders[i].source !== "FORM") continue;
    var match = String(orders[i].sourceKey || "").match(/^FORM:[^:]+:(.+):(\d+)$/);
    if (!match) continue;
    var tabName = match[1];
    var rowNo = Number(match[2]);
    if (!cache[tabName]) {
      var sheet = master.getSheetByName(tabName);
      if (!sheet || sheet.getLastRow() < 2) { cache[tabName] = null; continue; }
      var values = sheet.getDataRange().getDisplayValues();
      cache[tabName] = { values: values, headers: headerMapFromRow_(values[0]) };
    }
    var source = cache[tabName];
    if (!source || rowNo < 2 || rowNo > source.values.length) continue;
    orders[i].proofUrl = firstUrl_(valueByHeaders_(source.values[rowNo - 1], source.headers, ["upload proof of payment", "proof of payment", "upload bukti pembayaran", "bukti pembayaran"]));
  }
  return orders;
}

function orderFromParts_(row, items) {
  return {
    id: row[0], batch: Number(row[1]), source: row[2] || "MANUAL", sourceKey: row[3] || "", createdAt: row[4] || "",
    name: row[5] || "", email: row[6] || "", phone: row[7] || "", country: row[8] || "", address: row[9] || "",
    note: row[10] || "", shipping: row[11] || "pending", shipmentNote: row[12] || "", legacyLocked: false, items: items,
    article: items.map(function (item) { return item.article; }).join(", "), size: items.map(function (item) { return item.size; }).join(", "), qty: sumItemQty_(items)
  };
}

function replaceItems_(master, orderId, batchNo, items) {
  var sheet = master.getSheetByName(TABLES.ITEMS.name);
  var values = sheet.getDataRange().getValues();
  for (var r = values.length - 1; r >= 1; r--) if (String(values[r][1]) === orderId) sheet.deleteRow(r + 1);
  var rows = [];
  for (var i = 0; i < items.length; i++) {
    var article = String(items[i].article || "").trim();
    if (!article) throw new Error("Artikel item ke-" + (i + 1) + " belum dipilih.");
    var stockType = String(items[i].stockType || "PO").toUpperCase() === "READY_STOCK" ? "READY_STOCK" : "PO";
    rows.push(["ITEM-" + Utilities.getUuid(), orderId, batchNo, article, String(items[i].size || ""), Math.max(1, Number(items[i].qty || 1)), Number(items[i].priceIdr || 0), Number(items[i].priceUsd || 0), stockType]);
  }
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, TABLES.ITEMS.headers.length).setValues(rows);
}

function syncGeneratedResponses_(master) {
  var batches = readBatches_(master);
  var ordersSheet = master.getSheetByName(TABLES.ORDERS.name);
  var existing = {};
  var orderValues = ordersSheet.getDataRange().getDisplayValues();
  for (var e = 1; e < orderValues.length; e++) existing[orderValues[e][3]] = true;
  var deletedSourceKeys = orderDeletionMap_(master).sourceKeys;
  for (var deletedKey in deletedSourceKeys) existing[deletedKey] = true;

  for (var b = 0; b < batches.length; b++) {
    if (batches[b].sourceMode !== "MASTER" || !batches[b].responseTab) continue;
    var response = master.getSheetByName(batches[b].responseTab);
    if (!response || response.getLastRow() < 2) continue;
    var rows = response.getDataRange().getDisplayValues();
    var map = headerMapFromRow_(rows[0]);
    for (var r = 1; r < rows.length; r++) {
      var name = valueByHeaders_(rows[r], map, ["full name", "nama lengkap"]);
      if (!name) continue;
      var sourceKey = "FORM:" + batches[b].number + ":" + batches[b].responseTab + ":" + (r + 1);
      if (existing[sourceKey]) continue;
      var orderId = "ORD-" + batches[b].number + "-" + Utilities.getUuid();
      var articleText = valueByHeaders_(rows[r], map, ["article", "artikel"]);
      var size = valueByHeaders_(rows[r], map, ["size", "ukuran"]);
      var quantity = Math.max(1, Number(valueByHeaders_(rows[r], map, ["quantity", "qty", "jumlah"])) || 1);
      var articles = splitArticles_(articleText);
      var items = [];
      for (var a = 0; a < articles.length; a++) items.push({ article: articles[a], size: size, qty: articles.length === 1 ? quantity : 1 });
      saveManualOrder_({
        id: orderId, batch: Number(batches[b].number), source: "FORM", sourceKey: sourceKey,
        createdAt: valueByHeaders_(rows[r], map, ["timestamp"]) || new Date(), name: name,
        email: valueByHeaders_(rows[r], map, ["email"]), phone: valueByHeaders_(rows[r], map, ["whatsapp / phone number", "phone number"]),
        country: valueByHeaders_(rows[r], map, ["country", "negara"]), address: valueByHeaders_(rows[r], map, ["full shipping address", "address", "alamat"]),
        note: valueByHeaders_(rows[r], map, ["notes with ig usermane", "notes with ig username", "notes"]), shipping: "pending", items: items
      });
      existing[sourceKey] = true;
    }
  }
}

function legacyBatchMetaFromBackgrounds_(backgrounds) {
  var mapping = {
    "#ffff00": { batch: 1, group: "1", label: "Batch 1", color: "#ffff00" },
    "#ff9900": { batch: 2, group: "2", label: "Batch 2", color: "#ff9900" },
    "#fce5cd": { batch: 3, group: "3", label: "Batch 3", color: "#fce5cd" },
    "#00ffff": { batch: 3, group: "3S", label: "Batch 3 Susulan", color: "#00ffff" }
  };
  var counts = {};
  for (var i = 0; i < (backgrounds || []).length; i++) {
    var color = String(backgrounds[i] || "").toLowerCase();
    if (!mapping[color]) continue;
    counts[color] = (counts[color] || 0) + 1;
  }
  var selected = "";
  var max = 0;
  for (var key in counts) if (counts[key] > max) { selected = key; max = counts[key]; }
  return selected ? mapping[selected] : null;
}

function readLegacyHistoryOrders_(sheetId) {
  if (!sheetId) return [];
  var cache = CacheService.getScriptCache();
  var cacheKey = "HISTORY_ORDERS_V294_" + String(sheetId).slice(-16);
  var cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (ignoreCachedHistory) {} }
  try {
    var book = SpreadsheetApp.openById(sheetId);
    var response = book.getSheetByName("Form responses 1") || findResponseSheet_(book);
    var shipment = book.getSheetByName("Shipment");
    if (!shipment || shipment.getLastRow() < 4) return [];

    var responseRows = response && response.getLastRow() >= 2 ? response.getDataRange().getDisplayValues() : [];
    var responseMap = responseRows.length ? headerMapFromRow_(responseRows[0]) : {};
    var shipmentRows = Math.max(1, shipment.getLastRow() - 3);
    var autoCount = responseRows.length > 1 ? Math.min(responseRows.length - 1, shipmentRows) : shipmentRows;
    var auto = shipment.getRange(4, 2, autoCount, 12).getDisplayValues();
    var autoBackgrounds = shipment.getRange(4, 2, autoCount, 12).getBackgrounds();
    var autoLabelLinks = shipment.getRange(4, 13, autoCount, 1).getRichTextValues();
    var orders = [];

    for (var a = 0; a < auto.length; a++) {
      var meta = legacyBatchMetaFromBackgrounds_(autoBackgrounds[a]);
      if (!meta) continue;
      var sourceRow = responseRows[a + 1] || [];
      var name = valueByHeaders_(sourceRow, responseMap, ["full name", "nama lengkap"]) || auto[a][0];
      if (!name) continue;
      var articleText = valueByHeaders_(sourceRow, responseMap, ["article", "artikel"]) || auto[a][6];
      var articles = splitArticles_(articleText);
      var size = valueByHeaders_(sourceRow, responseMap, ["size", "ukuran"]) || auto[a][7];
      var qty = Math.max(1, Number(valueByHeaders_(sourceRow, responseMap, ["quantity", "qty", "jumlah"])) || Number(auto[a][10]) || Number(auto[a][5]) || 1);
      var items = [];
      for (var ai = 0; ai < articles.length; ai++) items.push({ id: "", article: articles[ai], size: size, qty: articles.length === 1 ? qty : 1, priceIdr: 0, priceUsd: 0, stockType: "PO" });
      orders.push(legacyOrder_("LEGACY-B" + meta.group + "-F-" + (a + 2), meta.batch, "FORM", a + 2, {
        batchLabel: meta.label, batchGroup: meta.group, createdAt: valueByHeaders_(sourceRow, responseMap, ["timestamp"]),
        name: name, email: valueByHeaders_(sourceRow, responseMap, ["email"]) || auto[a][4],
        phone: valueByHeaders_(sourceRow, responseMap, ["whatsapp / phone number", "phone number"]) || auto[a][2],
        country: valueByHeaders_(sourceRow, responseMap, ["country", "negara"]) || auto[a][3],
        address: valueByHeaders_(sourceRow, responseMap, ["full shipping address", "address", "alamat"]) || auto[a][1],
        note: valueByHeaders_(sourceRow, responseMap, ["notes with ig usermane", "notes with ig username", "notes"]),
        shipmentNote: auto[a][9] || "",
        proofUrl: firstUrl_(valueByHeaders_(sourceRow, responseMap, ["upload proof of payment", "proof of payment", "upload bukti pembayaran", "bukti pembayaran"])),
        labelUrl: richTextLink_(autoLabelLinks[a][0], auto[a][11]), items: items
      }));
    }

    var manual = shipment.getRange(4, 16, shipmentRows, 12).getDisplayValues();
    var manualBackgrounds = shipment.getRange(4, 16, shipmentRows, 12).getBackgrounds();
    var manualLabelLinks = shipment.getRange(4, 27, shipmentRows, 1).getRichTextValues();
    for (var m = 0; m < manual.length; m++) {
      var x = manual[m];
      if (!x[1] && !x[7]) continue;
      var manualMeta = legacyBatchMetaFromBackgrounds_(manualBackgrounds[m]);
      if (!manualMeta) continue;
      var manualArticles = splitArticles_(x[7] || "Manual item");
      var manualQty = Math.max(1, Number(x[6]) || manualArticles.length || 1);
      var manualItems = [];
      for (var mi = 0; mi < manualArticles.length; mi++) manualItems.push({ id: "", article: manualArticles[mi], size: x[8] || "", qty: manualArticles.length === 1 ? manualQty : 1, priceIdr: 0, priceUsd: 0, stockType: "PO" });
      orders.push(legacyOrder_("LEGACY-B" + manualMeta.group + "-M-" + (m + 4), manualMeta.batch, "MANUAL LAMA", m + 4, {
        batchLabel: manualMeta.label, batchGroup: manualMeta.group, name: x[1] || "Manual order", address: x[2], phone: x[3],
        country: x[4], email: x[5], note: "", shipmentNote: x[10] || "", items: manualItems,
        labelUrl: richTextLink_(manualLabelLinks[m][0], x[11])
      }));
    }

    try { cache.put(cacheKey, JSON.stringify(orders), 900); } catch (ignoreHistoryCache) {}
    return orders;
  } catch (error) {
    console.warn("Riwayat batch lama gagal dibaca: " + error.message);
    return [];
  }
}

function readLegacyOrders_(sheetId, batchNo) {
  if (!sheetId) return [];
  var book = SpreadsheetApp.openById(sheetId);
  var orders = [];
  var response = book.getSheetByName("Form responses 1") || findResponseSheet_(book);
  if (response && response.getLastRow() >= 2) {
    var rows = response.getDataRange().getDisplayValues();
    var map = headerMapFromRow_(rows[0]);
    for (var r = 1; r < rows.length; r++) {
      var name = valueByHeaders_(rows[r], map, ["full name"]);
      if (!name) continue;
      var articleText = valueByHeaders_(rows[r], map, ["article"]);
      var articles = splitArticles_(articleText);
      var size = valueByHeaders_(rows[r], map, ["size"]);
      var qty = Math.max(1, Number(valueByHeaders_(rows[r], map, ["quantity", "qty"])) || 1);
      var items = [];
      for (var a = 0; a < articles.length; a++) items.push({ id: "", article: articles[a], size: size, qty: articles.length === 1 ? qty : 1, priceIdr: 0, priceUsd: 0 });
      orders.push(legacyOrder_("LEGACY-B" + batchNo + "-F-" + (r + 1), batchNo, "FORM", r + 1, {
        name: name, email: valueByHeaders_(rows[r], map, ["email"]), phone: valueByHeaders_(rows[r], map, ["whatsapp / phone number"]),
        country: valueByHeaders_(rows[r], map, ["country"]), address: valueByHeaders_(rows[r], map, ["full shipping address"]),
        note: valueByHeaders_(rows[r], map, ["notes with ig usermane", "notes with ig username"]),
        proofUrl: firstUrl_(valueByHeaders_(rows[r], map, ["upload proof of payment", "proof of payment", "upload bukti pembayaran", "bukti pembayaran"])), items: items
      }));
    }
  }

  var shipment = book.getSheetByName("Shipment");
  if (shipment && shipment.getLastRow() >= 4) {
    var shipmentRows = Math.max(1, shipment.getLastRow() - 3);
    var auto = shipment.getRange(4, 2, shipmentRows, 12).getDisplayValues();
    var autoLabelLinks = shipment.getRange(4, 13, shipmentRows, 1).getRichTextValues();
    var shipmentByBuyer = {};
    for (var al = 0; al < auto.length; al++) {
      if (!auto[al][0]) continue;
      shipmentByBuyer[buyerKey_(auto[al][0], auto[al][4])] = {
        labelUrl: richTextLink_(autoLabelLinks[al][0], auto[al][11]),
        shipmentNote: auto[al][9] || ""
      };
    }
    for (var oi = 0; oi < orders.length; oi++) {
      var shipmentData = shipmentByBuyer[buyerKey_(orders[oi].name, orders[oi].email)];
      if (!shipmentData) continue;
      orders[oi].labelUrl = shipmentData.labelUrl || "";
      orders[oi].shipmentNote = shipmentData.shipmentNote || "";
    }

    var manual = shipment.getRange(4, 16, shipmentRows, 12).getDisplayValues();
    var manualLabelLinks = shipment.getRange(4, 27, shipmentRows, 1).getRichTextValues();
    for (var m = 0; m < manual.length; m++) {
      var x = manual[m];
      if (!x[1] && !x[7]) continue;
      var manualArticles = splitArticles_(x[7] || "Manual item");
      var manualQty = Math.max(1, Number(x[6]) || manualArticles.length || 1);
      var manualItems = [];
      for (var ma = 0; ma < manualArticles.length; ma++) manualItems.push({ id: "", article: manualArticles[ma], size: x[8] || "", qty: manualArticles.length === 1 ? manualQty : 1, priceIdr: 0, priceUsd: 0 });
      orders.push(legacyOrder_("LEGACY-B" + batchNo + "-M-" + (m + 4), batchNo, "MANUAL LAMA", m + 4, {
        name: x[1] || "Manual order", address: x[2], phone: x[3], country: x[4], email: x[5], note: "", shipmentNote: x[10] || "", items: manualItems, labelUrl: richTextLink_(manualLabelLinks[m][0], x[11])
      }));
    }
  }
  return orders;
}

function legacyOrder_(id, batchNo, source, row, data) {
  return {
    id: id, batch: batchNo, batchLabel: data.batchLabel || ("Batch " + batchNo), batchGroup: data.batchGroup || String(batchNo), source: source, row: row, sourceKey: id, createdAt: data.createdAt || "", name: data.name || "", email: data.email || "",
    phone: data.phone || "", country: data.country || "", address: data.address || "", note: data.note || "", shipmentNote: data.shipmentNote || "", shipping: "pending",
    legacyLocked: true, items: data.items || [], article: (data.items || []).map(function (item) { return item.article; }).join(", "),
    size: (data.items || []).map(function (item) { return item.size; }).join(", "), qty: sumItemQty_(data.items || []),
    labelUrl: data.labelUrl || "", proofUrl: data.proofUrl || "", hasOverride: false
  };
}

function readLegacyHistoryStats_(sheetId) {
  if (!sheetId) return { orders: 0, items: 0 };
  try {
    var orders = readLegacyHistoryOrders_(sheetId);
    var stats = { orders: 0, items: 0 };
    stats.orders = orders.length;
    stats.items = countItems_(orders);
    return stats;
  } catch (error) {
    console.warn("Riwayat 1–3 gagal dibaca: " + error.message);
    return { orders: 0, items: 0 };
  }
}

function paypalHoldReleaseAt_(value) {
  if (!(value instanceof Date) || isNaN(value.getTime())) return null;
  var release = new Date(value.getTime());
  release.setHours(0, 0, 0, 0);
  release.setDate(release.getDate() + 21);
  return release;
}

function ensurePaypalReleaseTrigger_() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) if (triggers[i].getHandlerFunction() === "runPaypalHoldRelease_") return;
    ScriptApp.newTrigger("runPaypalHoldRelease_").timeBased().atHour(1).everyDays(1).create();
  } catch (error) {
    console.warn("Trigger PayPal harian belum dibuat: " + error.message);
  }
}

function runPaypalHoldRelease_() {
  return releaseMaturePaypalHolds_(ensureMaster_());
}

function releaseMaturePaypalHolds_(master) {
  var sheet = master.getSheetByName(TABLES.FINANCE.name);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var lock = LockService.getScriptLock();
  var released = [];
  try {
    if (!lock.tryLock(2000)) return 0;
    var range = sheet.getDataRange();
    var display = range.getDisplayValues();
    var raw = range.getValues();
    var now = new Date();
    for (var r = 1; r < display.length; r++) {
      var status = String(display[r][12] || "").toUpperCase();
      var method = String(display[r][13] || "").toUpperCase();
      var releaseAt = paypalHoldReleaseAt_(raw[r][1]);
      if (status !== "DITAHAN" || method !== "PAYPAL" || !releaseAt || now < releaseAt) continue;
      sheet.getRange(r + 1, 13).setValue("AVAILABLE");
      released.push(display[r][3] || display[r][0] || "Transaksi PayPal");
    }
  } finally {
    try { if (lock.hasLock()) lock.releaseLock(); } catch (ignore) {}
  }
  if (released.length) logActivity_(master, "FINANCE", "Hold PayPal otomatis available", released.length + " transaksi melewati 21 hari", "ALL", "PAYPAL_AUTO_RELEASE", "SYSTEM");
  return released.length;
}

function readFinance_(master, batchNo) {
  var transactions = readMasterFinance_(master, batchNo);
  var totals = { idrIncome: 0, idrExpense: 0, idrBalance: 0, usdGross: 0, paypalFee: 0, usdOut: 0, usdNet: 0, usdBalance: 0, usdHeld: 0, usdAvailable: 0 };
  for (var i = 0; i < transactions.length; i++) {
    totals.idrIncome += Number(transactions[i].idrIn || 0);
    totals.idrExpense += Number(transactions[i].idrOut || 0);
    totals.usdGross += Number(transactions[i].usdGross || 0);
    totals.paypalFee += Number(transactions[i].fee || 0);
    totals.usdOut += Number(transactions[i].usdOut || 0);
    if (transactions[i].status === "DITAHAN") totals.usdHeld += Number(transactions[i].usdGross || 0) - Number(transactions[i].fee || 0);
  }
  totals.idrBalance = totals.idrIncome - totals.idrExpense;
  totals.usdNet = totals.usdGross - totals.paypalFee;
  totals.usdBalance = totals.usdNet - totals.usdOut;
  totals.usdAvailable = totals.usdBalance - totals.usdHeld;
  transactions.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  return { batch: String(batchNo) === "ALL" ? "ALL" : Number(batchNo), idrIncome: totals.idrIncome, idrExpense: totals.idrExpense, idrBalance: totals.idrBalance, usdGross: totals.usdGross, paypalFee: totals.paypalFee, usdOut: totals.usdOut, usdNet: totals.usdNet, usdBalance: totals.usdBalance, usdHeld: totals.usdHeld, usdAvailable: totals.usdAvailable, transactions: transactions };
}

function readMasterFinance_(master, batchNo) {
  var range = master.getSheetByName(TABLES.FINANCE.name).getDataRange();
  var rows = range.getDisplayValues();
  var rawRows = range.getValues();
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    if (String(batchNo) !== "ALL" && Number(rows[r][2]) !== Number(batchNo)) continue;
    var transactionDate = rawRows[r][1] instanceof Date ? rawRows[r][1] : null;
    var releaseAt = String(rows[r][13] || "").toUpperCase() === "PAYPAL" && String(rows[r][12] || "").toUpperCase() === "DITAHAN" ? paypalHoldReleaseAt_(transactionDate) : null;
    var effectiveStatus = releaseAt && new Date() >= releaseAt ? "AVAILABLE" : (rows[r][12] || "-");
    out.push({
      id: rows[r][0], date: transactionDate ? Utilities.formatDate(transactionDate, Session.getScriptTimeZone(), "yyyy-MM-dd") : rows[r][1], batch: Number(rows[r][2]), label: rows[r][3], type: rows[r][4],
      currency: rows[r][5] || "IDR", idrIn: numberFromDisplay_(rows[r][6]), idrOut: numberFromDisplay_(rows[r][7]),
      usdGross: numberFromDisplay_(rows[r][8]), fee: numberFromDisplay_(rows[r][9]), usdOut: numberFromDisplay_(rows[r][10]),
      status: effectiveStatus, holdUntil: effectiveStatus === "DITAHAN" && releaseAt ? Utilities.formatDate(releaseAt, Session.getScriptTimeZone(), "yyyy-MM-dd") : "", paymentMethod: rows[r][13] || "Manual", orderId: rows[r][14] || "", note: rows[r][15] || "", correctedAt: rows[r][17] || "", legacyLocked: false
    });
  }
  return out;
}

function recapOrders_(orders) {
  var map = {};
  for (var i = 0; i < orders.length; i++) {
    var items = orders[i].items || [];
    for (var j = 0; j < items.length; j++) {
      if (String(items[j].stockType || "PO").toUpperCase() === "READY_STOCK") continue;
      var article = items[j].article || "Tanpa artikel";
      if (!map[article]) map[article] = { article: article, M: 0, L: 0, XL: 0, XXL: 0, XXXL: 0, OTHER: 0, total: 0 };
      var size = normalizeSize_(items[j].size);
      var qty = Math.max(1, Number(items[j].qty || 1));
      map[article][size] += qty;
      map[article].total += qty;
    }
  }
  return Object.keys(map).map(function (key) { return map[key]; }).sort(function (a, b) { return b.total - a.total || a.article.localeCompare(b.article); });
}

function productsFromOrders_(orders, batchNo) {
  var seen = {};
  var out = [];
  for (var i = 0; i < orders.length; i++) for (var j = 0; j < (orders[i].items || []).length; j++) {
    var article = orders[i].items[j].article;
    if (!article || seen[article]) continue;
    seen[article] = true;
    out.push({ id: "DISCOVERED-" + out.length, batch: batchNo, article: article, priceIdr: 0, priceUsd: 0, sizes: ["M", "L", "XL", "XXL", "Other"] });
  }
  return out;
}

function writeSourceRegistry_(master, rows) {
  var sheet = master.getSheetByName(TABLES.SOURCES.name);
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, TABLES.SOURCES.headers.length).clearContent();
  if (rows.length) sheet.getRange(2, 1, rows.length, TABLES.SOURCES.headers.length).setValues(rows);
}

function upsertRowById_(sheet, id, row) {
  var values = sheet.getDataRange().getValues();
  var target = sheet.getLastRow() + 1;
  for (var r = 1; r < values.length; r++) if (String(values[r][0]) === String(id)) { target = r + 1; break; }
  sheet.getRange(target, 1, 1, row.length).setValues([row]);
}

function stableMutationId_(prefix, batchNo, requestedId) {
  var value = String(requestedId || "").trim();
  if (value && value.indexOf("NEW-") !== 0) return value;
  if (!value) return prefix + "-" + batchNo + "-" + Utilities.getUuid();
  var token = value.substring(4).replace(/[^a-zA-Z0-9._:-]/g, "").substring(0, 100);
  if (!token) token = Utilities.getUuid();
  return prefix + "-" + batchNo + "-REQ-" + token;
}

function findRowById_(sheet, id) {
  var values = sheet.getDataRange().getValues();
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][0]) === String(id)) return { rowIndex: r + 1, values: values[r] };
  }
  return null;
}

function updateChoiceQuestion_(form, words, choices, required) {
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) {
    var title = normalizeHeader_(items[i].getTitle());
    var matched = false;
    for (var w = 0; w < words.length; w++) if (title.indexOf(words[w]) >= 0) matched = true;
    if (!matched) continue;
    var type = items[i].getType();
    if (type === FormApp.ItemType.CHECKBOX) items[i].asCheckboxItem().setChoiceValues(choices).setRequired(Boolean(required));
    else if (type === FormApp.ItemType.MULTIPLE_CHOICE) items[i].asMultipleChoiceItem().setChoiceValues(choices).setRequired(Boolean(required));
    else if (type === FormApp.ItemType.LIST) items[i].asListItem().setChoiceValues(choices).setRequired(Boolean(required));
    else continue;
    return true;
  }
  if (required) throw new Error("Pertanyaan Article/Artikel tidak ditemukan di Form template.");
  return false;
}

function attachProductImagesToForm_(formId, products) {
  var requested = 0;
  for (var p = 0; p < products.length; p++) if (String(products[p].imageUrl || "").trim()) requested++;
  if (!requested) return { requested: 0, attached: 0, warning: "" };

  Utilities.sleep(350);
  var endpoint = "https://forms.googleapis.com/v1/forms/" + encodeURIComponent(formId);
  var current = formsApiRequest_(endpoint, "get");
  var items = current.items || [];
  var targetIndex = -1;
  var target = null;
  for (var i = 0; i < items.length; i++) {
    var title = normalizeHeader_(items[i].title);
    if ((title.indexOf("article") >= 0 || title.indexOf("artikel") >= 0) && items[i].questionItem && items[i].questionItem.question && items[i].questionItem.question.choiceQuestion) {
      targetIndex = i;
      target = items[i];
      break;
    }
  }
  if (!target) throw new Error("Pertanyaan Article/Artikel tidak ditemukan untuk pemasangan foto");

  var question = target.questionItem.question;
  var choice = question.choiceQuestion;
  if (String(choice.type || "").toUpperCase() === "DROP_DOWN") throw new Error("Pertanyaan Artikel pada template harus Multiple choice atau Checkboxes agar foto tampil");
  var options = [];
  var attached = 0;
  for (var o = 0; o < products.length; o++) {
    var option = { value: productLabel_(products[o]) };
    var imageUrl = String(products[o].imageUrl || "").trim();
    if (imageUrl) {
      option.image = { sourceUri: imageUrl, altText: productBaseLabel_(products[o]).substring(0, 500) };
      attached++;
    }
    options.push(option);
  }
  var updatedItem = {
    itemId: target.itemId,
    title: target.title,
    questionItem: {
      question: {
        questionId: question.questionId,
        required: Boolean(question.required),
        choiceQuestion: { type: choice.type, options: options, shuffle: Boolean(choice.shuffle) }
      }
    }
  };
  formsApiRequest_(endpoint + ":batchUpdate", "post", {
    requests: [{ updateItem: { item: updatedItem, location: { index: targetIndex }, updateMask: "questionItem.question.choiceQuestion.options" } }]
  });
  return { requested: requested, attached: attached, warning: "" };
}

function formsApiRequest_(url, method, payload) {
  var options = {
    method: String(method || "get").toLowerCase(),
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  };
  if (payload !== undefined) {
    options.contentType = "application/json";
    options.payload = JSON.stringify(payload);
  }
  var response = UrlFetchApp.fetch(url, options);
  var status = response.getResponseCode();
  var text = response.getContentText();
  var body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (ignoreJson) {}
  if (status < 200 || status >= 300) {
    var detail = body && body.error && body.error.message ? body.error.message : (text || ("HTTP " + status));
    throw new Error("Google Forms API: " + detail);
  }
  return body;
}

function readFormChoices_(form, words) {
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) {
    var title = normalizeHeader_(items[i].getTitle());
    var matched = false;
    for (var w = 0; w < words.length; w++) if (title.indexOf(words[w]) >= 0) matched = true;
    if (!matched) continue;
    var choices = [];
    var type = items[i].getType();
    if (type === FormApp.ItemType.CHECKBOX) choices = items[i].asCheckboxItem().getChoices();
    else if (type === FormApp.ItemType.MULTIPLE_CHOICE) choices = items[i].asMultipleChoiceItem().getChoices();
    else if (type === FormApp.ItemType.LIST) choices = items[i].asListItem().getChoices();
    var values = [];
    for (var c = 0; c < choices.length; c++) values.push(choices[c].getValue());
    return values;
  }
  return [];
}

function productBaseLabel_(product) {
  var code = String(product.code || "").trim();
  if (/^\d+$/.test(code)) code = "Bqqt " + ("000" + code).slice(-3);
  else if (/^bqqt\b/i.test(code)) code = code.replace(/^bqqt\b/i, "Bqqt");
  var name = String(product.name || "").trim();
  var kind = String(product.kind || "").trim();
  var color = String(product.color || "").trim();
  if (code || kind || color) return [code, kind, name, color].filter(function (part) { return Boolean(part); }).join(" - ");
  return String(product.name || product.article || "").trim();
}

function productLabel_(product) {
  var base = productBaseLabel_(product);
  if (/\(Pre\s*-?\s*Order\)/i.test(base) || /Rp\.?\s*[\d.]+/.test(base)) return base;
  var price = [];
  if (Number(product.priceUsd)) price.push(Number(product.priceUsd) + "$");
  if (Number(product.priceIdr)) price.push("Rp." + formatInteger_(Number(product.priceIdr)));
  return base + (price.length ? " (Pre - Order) - " + price.join(" / ") : "");
}

function uniqueSizes_(products) {
  var seen = {};
  var out = [];
  for (var i = 0; i < products.length; i++) {
    var sizes = products[i].sizes instanceof Array ? products[i].sizes : splitCsv_(products[i].sizes);
    for (var j = 0; j < sizes.length; j++) {
      var size = String(sizes[j]).trim();
      if (size && !seen[size.toUpperCase()]) { seen[size.toUpperCase()] = true; out.push(size); }
    }
  }
  return out;
}

function sheetIdMap_(book) { var out = {}; var sheets = book.getSheets(); for (var i = 0; i < sheets.length; i++) out[sheets[i].getSheetId()] = true; return out; }
function findNewResponseSheet_(book, before) { var sheets = book.getSheets(); for (var i = 0; i < sheets.length; i++) if (!before[sheets[i].getSheetId()]) return sheets[i]; return null; }
function uniqueSheetName_(book, desired, skipId) { var name = desired; var n = 2; while (book.getSheetByName(name) && book.getSheetByName(name).getSheetId() !== skipId) name = desired + "_" + n++; return name; }
function ensureWorkspaceFolder_(master) { var file = DriveApp.getFileById(master.getId()); var parents = file.getParents(); return parents.hasNext() ? parents.next() : DriveApp.createFolder("BQQT PO CMS"); }
function ensureChildFolder_(parent, name) { var folders = parent.getFoldersByName(name); return folders.hasNext() ? folders.next() : parent.createFolder(name); }
function findResponseSheet_(book) { var sheets = book.getSheets(); for (var i = 0; i < sheets.length; i++) if (/form responses/i.test(sheets[i].getName())) return sheets[i]; return null; }
function findBatch_(rows, number) { for (var i = 0; i < rows.length; i++) if (Number(rows[i].number) === Number(number)) return rows[i]; return null; }
function countItems_(orders) { var total = 0; for (var i = 0; i < orders.length; i++) total += sumItemQty_(orders[i].items || []); return total; }
function sumItemQty_(items) { var total = 0; for (var i = 0; i < items.length; i++) total += Math.max(1, Number(items[i].qty || 1)); return total; }
function headerMapFromRow_(row) { var map = {}; for (var i = 0; i < row.length; i++) { var key = normalizeHeader_(row[i]); if (key && map[key] === undefined) map[key] = i; } return map; }
function normalizeHeader_(value) { return String(value || "").trim().toLowerCase().replace(/\s+/g, " "); }
function buyerKey_(name, email) { return normalizeHeader_(name) + "|" + normalizeHeader_(email); }
function richTextLink_(richText, fallback) { var link = richText && richText.getLinkUrl ? richText.getLinkUrl() : ""; var value = String(fallback || ""); return link || (/^https?:\/\//i.test(value) ? value : ""); }
function firstUrl_(value) { var match = String(value || "").match(/https?:\/\/[^\s,]+/i); return match ? match[0] : ""; }
function valueByHeaders_(row, map, names) { for (var i = 0; i < names.length; i++) { var key = normalizeHeader_(names[i]); if (map[key] !== undefined) return row[map[key]] || ""; } return ""; }
function splitArticles_(value) { var text = String(value || "").replace(/\s+(?:dan|and)\s+/gi, "\n"); var parts = text.split(/\s*(?:,|;|\n)\s*/); var out = []; for (var i = 0; i < parts.length; i++) if (parts[i].trim()) out.push(parts[i].trim()); return out.length ? out : ["Manual item"]; }
function splitCsv_(value) { var parts = String(value || "").split(","); var out = []; for (var i = 0; i < parts.length; i++) if (parts[i].trim()) out.push(parts[i].trim()); return out; }
function normalizeSize_(value) { var size = String(value || "").trim().toUpperCase(); return ["M", "L", "XL", "XXL", "XXXL"].indexOf(size) >= 0 ? size : "OTHER"; }
function numberFromDisplay_(value) { var text = String(value || "").replace(/[^0-9,.-]/g, ""); if (!text) return 0; if (text.indexOf(",") >= 0 && text.indexOf(".") >= 0) text = text.lastIndexOf(",") > text.lastIndexOf(".") ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, ""); else if ((text.match(/\./g) || []).length > 1) text = text.replace(/\./g, ""); else text = text.replace(",", "."); return Number(text) || 0; }
function importDate_(value) { var text = String(value || "").trim(); var match = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/); if (match) return match[3] + "-" + ("0" + match[2]).slice(-2) + "-" + ("0" + match[1]).slice(-2); var date = new Date(text); if (isNaN(date.getTime())) return ""; return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd"); }
function formatInteger_(value) { return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
function spreadsheetUrl_(id) { return "https://docs.google.com/spreadsheets/d/" + id + "/edit"; }
function setFormAccepting_(urlOrId, accepting) { if (!urlOrId) return; try { FormApp.openById(resolveFileId_(urlOrId)).setAcceptingResponses(Boolean(accepting)); } catch (error) { console.warn("Status Form gagal diubah: " + error.message); } }

function resolveFileId_(urlOrId) {
  var value = String(urlOrId || "").trim();
  if (!value) return "";
  if (/^[a-zA-Z0-9_-]{20,}$/.test(value)) return value;
  for (var tries = 0; tries < 5; tries++) {
    var match = value.match(/\/d\/([a-zA-Z0-9_-]+)/) || value.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
    if (!/^https?:\/\//.test(value)) break;
    var response = UrlFetchApp.fetch(value, { followRedirects: false, muteHttpExceptions: true });
    var headers = response.getAllHeaders();
    value = headers.Location || headers.location || (response.getFinalUrl && response.getFinalUrl()) || value;
  }
  throw new Error("ID Google tidak ditemukan dari URL yang diberikan.");
}

function resolveEditableFormId_(urlOrId) {
  var value = String(urlOrId || "").trim();
  if (/^[a-zA-Z0-9_-]{20,}$/.test(value)) return value;
  if (/forms\.gle\//i.test(value) || /\/forms\/d\/e\//i.test(value) || /viewform/i.test(value)) {
    throw new Error("Gunakan link editor Form: buka Form Batch 4, lalu salin URL yang berbentuk docs.google.com/forms/d/.../edit. Jangan pakai forms.gle.");
  }
  var match = value.match(/\/forms\/d\/([a-zA-Z0-9_-]{20,})/);
  if (match) return match[1];
  throw new Error("Link editor Form Batch 4 tidak valid.");
}
