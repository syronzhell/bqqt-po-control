# Upgrade v2.12.3 — Artikel Form masuk dropdown manual

Versi ini membutuhkan dua pembaruan: file GitHub dan `Code.gs` Apps Script.

## A. Upload ke GitHub

1. Extract ZIP v2.12.3.
2. Buka repository GitHub CMS yang terhubung ke Vercel.
3. Klik **Add file → Upload files**.
4. Upload seluruh isi hasil extract, bukan folder pembungkusnya.
5. Izinkan GitHub mengganti file dengan nama yang sama.
6. Klik **Commit changes**.
7. Tunggu deployment Vercel berstatus **Ready**.

## B. Ganti Code.gs

1. Dari hasil extract, buka folder `google-apps-script`.
2. Buka file `Code.gs`, lalu salin seluruh isinya.
3. Buka project Apps Script **BQQT PO CMS BRIDGE**.
4. Hapus isi `Code.gs` yang lama, lalu tempel kode baru.
5. Klik **Save**.
6. Klik **Deploy → Manage deployments**.
7. Klik ikon pensil pada Web App yang aktif.
8. Pada **Version**, pilih **New version**.
9. Klik **Deploy**.
10. URL Web App dan Environment Variables Vercel tidak perlu diganti.

## C. Ambil artikel Form terbaru

1. Buka CMS.
2. Tekan tombol **Sync** satu kali.
3. Tunggu pesan bahwa artikel baru sudah masuk.
4. Buka **Order & Shipment → Input manual**.
5. Artikel baru dari Form Batch 4 sekarang muncul di pilihan artikel.

Sinkronisasi hanya membaca pilihan Artikel dan Size dari Form. Form, `Form Responses 1`, Shipment lama, serta formula lama tidak diubah.
