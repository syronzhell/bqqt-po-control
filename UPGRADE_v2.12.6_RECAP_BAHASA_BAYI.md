# Upgrade v2.12.6 — Fix Recap Order

Versi ini hanya memperbaiki PDF recap order.

Yang berubah:

1. Artikel kembar di tabel recap digabung berdasarkan kode artikel.
2. Item PO masuk tabel **Rekap Produksi PO**.
3. Item Ready Stock masuk tabel **Rekap Ready Stock** di bawah tabel PO.

Yang tidak berubah:

- Data order dan transaksi.
- Google Sheet.
- Apps Script / `Code.gs`.
- Flow PayPal.

## Cara pasang

1. Buka repository GitHub CMS yang sekarang terhubung ke Vercel.
2. Klik **Add file** lalu **Upload files**.
3. Upload seluruh isi folder versi v2.12.6 ini ke halaman utama repository.
4. Jika GitHub meminta konfirmasi file dengan nama sama, lanjutkan agar file lama diganti.
5. Klik **Commit changes**.
6. Tunggu Vercel selesai deploy dan statusnya **Ready**.
7. Buka CMS lalu refresh.
8. Masuk ke **Order & Shipment**, lalu download ulang **Recap PDF**.

Tidak perlu membuka atau deploy ulang Apps Script.
