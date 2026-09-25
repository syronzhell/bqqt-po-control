# Upgrade v2.12.7 — Mobile UI

Versi ini memperbaiki tampilan CMS di HP tanpa mengubah data.

## Yang berubah

1. Header Dashboard dan hamburger di bagian atas HP dihapus.
2. Tombol **Menu** di navigasi bawah membuka halaman menu baru.
3. Popup input order dan transaksi keuangan menjadi layar penuh di HP.
4. Popup import, kurs, generate batch, pengaturan, bukti transfer, dan label ikut responsif.
5. Input tidak membuat Safari iPhone zoom otomatis.
6. Baris artikel tidak perlu digeser ke kanan dan kiri.
7. Header dan tombol simpan popup tetap terlihat saat isi form digulir.
8. Fix recap PO dan Ready Stock dari v2.12.6 tetap ada.

## Yang tidak berubah

- `Code.gs` dan Apps Script.
- Google Form dan Google Sheet.
- Data order dan keuangan.
- Formula lama.
- Flow PayPal.

## Cara pasang

1. Extract ZIP v2.12.7.
2. Buka repository GitHub CMS yang terhubung ke Vercel.
3. Klik **Add file** lalu **Upload files**.
4. Upload seluruh isi hasil extract ke halaman utama repository.
5. Izinkan GitHub mengganti file dengan nama yang sama.
6. Klik **Commit changes**.
7. Tunggu deployment Vercel berstatus **Ready**.
8. Tutup CMS dari app switcher iPhone lalu buka lagi.
9. Jika tampilan lama masih muncul, buka Safari dan refresh CMS satu kali.

Tidak perlu membuka atau deploy ulang Apps Script.
