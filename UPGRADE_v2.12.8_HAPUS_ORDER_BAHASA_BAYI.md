# Upgrade v2.12.8 — Hapus Order Duplikat

## File yang perlu diperbarui

Upload seluruh isi paket ke repository GitHub yang sama dan izinkan GitHub mengganti file dengan nama yang sama.

## Apps Script wajib diperbarui

Versi ini menambahkan penyimpanan aman `CMS_ORDER_DELETIONS`.

1. Buka project Apps Script **BQQT PO CMS BRIDGE**.
2. Ganti seluruh isi `Code.gs` dengan file `google-apps-script/Code.gs` dari paket ini.
3. Klik **Deploy → Manage deployments**.
4. Edit deployment Web App yang sekarang.
5. Pilih **New version**, lalu klik **Deploy**.
6. URL Web App tidak perlu diganti di Vercel jika deployment yang lama diedit.

## Cara menghapus order duplikat

1. Buka **Order & Shipment**.
2. Tekan ikon pensil pada order yang salah atau dobel.
3. Tekan **Hapus order**.
4. Baca nama buyer yang tampil pada konfirmasi.
5. Tekan **Ya, hapus order**.

Order langsung hilang dari CMS dan penghapusannya masuk menu **Aktivitas**.

## Catatan aman

- Order manual dihapus dari BQQT PO Master.
- Order Google Form atau arsip lama hanya disembunyikan melalui `CMS_ORDER_DELETIONS`; Sheet sumber tetap utuh.
- Order yang dihapus tidak kembali ketika Sync dijalankan.
- Transaksi pada menu Keuangan tidak ikut terhapus. Hapus transaksi secara terpisah hanya jika memang transaksi tersebut juga duplikat.
