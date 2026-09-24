# BQQT PO Control — UI v2 Breakdown

## Prinsip

- Dibuat sebagai duplikat dari v2.10.0; versi stabil tidak diubah.
- Backend, Google Apps Script, struktur data, login, dan seluruh aksi CMS tetap sama.
- Perubahan utama berada pada shell aplikasi, Overview, dan navigasi mobile.

## Struktur layar

1. Header ringkas
   - Identitas dashboard.
   - Notifikasi.
   - Sinkronisasi.

2. Command card
   - Batch aktif.
   - Status live.
   - Jumlah order.
   - Jumlah item.
   - Saldo IDR.
   - Shortcut Buyer Form.

3. Quick access
   - Order & Shipment.
   - Batch PO.
   - Keuangan.
   - Generate Batch.
   - Recap PDF.
   - Aktivitas.
   - Sinkronisasi.
   - Pengaturan.

4. Ringkasan bawah
   - Empat order terbaru.
   - PayPal available dan hold.
   - Jumlah artikel produksi.
   - Status sistem.

5. Bottom navigation iPhone
   - Beranda.
   - Order.
   - Tombol Generate Batch.
   - Keuangan.
   - Menu lengkap.

## Yang sengaja tidak diubah

- Sheet V1 dan Batch 4 tetap read-only.
- Google Apps Script v2.10.0 tetap kompatibel.
- Form, label, finance, notifikasi, activity log, dan PDF recap memakai fungsi lama.
- Halaman tabel detail tidak dipotong atau disederhanakan.

