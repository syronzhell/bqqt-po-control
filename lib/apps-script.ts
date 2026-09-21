export async function callAppsScript(action: string, payload: Record<string, unknown> = {}) {
  const endpoint = process.env.APPS_SCRIPT_URL;
  const sharedSecret = process.env.APPS_SCRIPT_SECRET;
  if (!endpoint || !sharedSecret) throw new Error("Apps Script belum terhubung.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, payload, secret: sharedSecret }),
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(action === "snapshot" ? 25000 : 40000),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("Apps Script mengirim respons yang tidak valid."); }
  if (!response.ok || data.ok === false) throw new Error(data.message || "Apps Script gagal memproses file.");
  return data;
}
