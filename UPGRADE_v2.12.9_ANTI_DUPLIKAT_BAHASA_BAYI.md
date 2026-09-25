# Upgrade v2.12.9 — Anti Duplikat

## Yang dibenerin

Kalau tombol **Simpan** kelihatan gagal karena Google lambat, data pertama mungkin sebenarnya sudah masuk. Dulu, menekan **Simpan** lagi membuat ID baru sehingga Order atau Keuangan menjadi dobel.

Mulai v2.12.9, satu popup memakai satu ID tetap. Menekan **Simpan** ulang akan memperbarui baris yang sama, bukan menambah baris baru.

## Cara pasang

1. Upload seluruh isi folder v2.12.9 ke repository GitHub yang sama dan izinkan file lama ditimpa.
2. Salin isi `google-apps-script/Code.gs` ke project Apps Script CMS.
3. Klik **Deploy → Manage deployments → Edit**.
4. Pilih **New version**, lalu klik **Deploy**. URL Web App tetap sama.
5. Tunggu deployment Vercel selesai, lalu buka ulang CMS.

## Kalau simpan timeout

- Jangan tutup popup.
- Tekan **Simpan** lagi.
- Backend akan mengenali ID popup yang sama dan tidak membuat duplikat.

## Duplikat yang sudah telanjur ada

- Hapus Order tambahan lewat tombol **Hapus order**.
- Hapus transaksi Keuangan tambahan lewat tombol **Hapus**.
- Penghapusan salah satu tidak otomatis menghapus yang lain supaya data keuangan tetap aman.
