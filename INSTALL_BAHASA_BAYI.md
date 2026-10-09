# Cara Pasang BQQT PO Control v2.13.1

## Paket final gabungan

Gunakan hanya `BQQT_PO_CONTROL_v2.13.1_BATCH_FACTORY_RECAP_LENGKAP.zip`. Paket v2.13.0 sebelumnya tidak perlu dipasang.

Paket ini sekaligus berisi:

- Upload foto, code, jenis, nama/desain, dan warna saat Generate Batch.
- Foto otomatis masuk ke pilihan artikel Google Form.
- Recap PO dan Ready Stock dengan Code, Artikel, Jenis, Warna, semua size, dan Total.

Cara pasangnya tetap sama: upload project ke GitHub/Vercel, ganti seluruh `Code.gs`, lalu deploy ulang Apps Script sebagai **New version**.

# Cara Pasang BQQT PO Control v2.13.0

## Update dari v2.12.12

1. Extract `BQQT_PO_CONTROL_v2.13.0_BATCH_FACTORY_FOTO.zip`.
2. Upload seluruh file project ke GitHub lalu tunggu Vercel berstatus **Ready**.
3. Buka project Apps Script `BQQT PO CMS BRIDGE`.
4. Ganti seluruh isi `Code.gs` dengan file v2.13.0 dari folder `google-apps-script`.
5. Klik **Deploy → Manage deployments → Edit → New version → Deploy**.
6. Jalankan/izinkan ulang Apps Script jika Google meminta izin Drive dan Form.
7. Di CMS, buka **Generate batch**. Isi code, jenis, nama/desain, warna, harga, size, dan pilih foto tiap artikel.
8. Pertanyaan **Article/Artikel** pada Form template harus bertipe **Multiple choice** atau **Checkboxes** agar foto tampil di pilihan.

Kalau muncul pesan `Google Forms API ... has not been used`, aktifkan **Google Forms API** satu kali pada Google Cloud project yang tertaut ke Apps Script, lalu Generate ulang.

# Cara Pasang BQQT PO Control v2.12.12

## Update dari v2.12.11

1. Extract `BQQT_PO_CONTROL_v2.12.12_RECAP_ARTIKEL_BERSIH.zip`.
2. Upload seluruh isinya ke repository GitHub yang sama lalu commit.
3. Tunggu Vercel selesai deploy.
4. Apps Script tidak berubah pada update ini, jadi `Code.gs` tidak perlu ditempel atau di-deploy ulang.

Panduan ini dibuat pelan-pelan. Jangan loncat langkah.

## Sebelum mulai

Sistem lama tetap aman:

- Form Batch 4 tetap aktif.
- Respons tetap masuk ke `Form responses 1`.
- Tab `Shipment`, formula, recap, dan Apps Script shipping lama tidak diubah.
- CMS membuat Google Sheet baru bernama `BQQT PO Master`.
- Keuangan tidak diambil dari Google Form. Ledger lama dapat diimpor sekali, lalu transaksi baru diisi manual lewat CMS.

Yang perlu disiapkan:

1. Akun Google yang bisa membuka Form dan Sheet Batch 4.
2. Akun GitHub.
3. Akun Vercel.
4. ZIP `BQQT_PO_CONTROL_v2.12.12_RECAP_ARTIKEL_BERSIH.zip`.

## Jika versi lama sudah terpasang

1. Extract ZIP v2.12.11. Paket ini menambahkan sinkron artikel Google Form untuk semua batch baru, sekaligus membawa seluruh fitur versi sebelumnya.
2. Upload seluruh isi folder hasil extract ke repository GitHub yang sama.
3. GitHub otomatis menandai file lama sebagai **changed**. Tidak ada tombol izin replace khusus.
4. Klik **Commit changes** dan tunggu Vercel selesai deploy.
5. Di project Apps Script `BQQT PO CMS BRIDGE`, ganti seluruh isi `Code.gs` dengan file v2.12.11 dari folder `google-apps-script`. Langkah ini wajib agar artikel Form Batch 5 dan batch berikutnya ikut masuk ke dropdown CMS.
6. `appsscript.json` tidak berubah dari v2.9.3. Kalau manifest notifikasi sebelumnya sudah terpasang, tidak perlu diganti lagi.
7. Klik Save.
8. Di bagian atas editor, pilih fungsi **BQQT_AUTHORIZE_NOTIFICATIONS**.
9. Klik **Run**.
10. Pilih akun Google dan tekan **Allow/Izinkan**. Fungsi ini cukup dijalankan satu kali.
11. Klik **Deploy → Manage deployments**.
12. Klik ikon pensil pada deployment Web App.
13. Pada **Version**, pilih **New version**, lalu klik **Deploy**.
14. URL `/exec` dan data lama tetap sama. Pastikan `ADMIN_PASSWORD` minimal 12 karakter dan `SESSION_SECRET` minimal 32 karakter; versi ini sengaja menolak login default/lemah.
15. Login CMS lalu klik **Sync**. Kalau Batch 5 sudah aktif sebelum update, langkah ini langsung menarik artikel terbarunya dari Form.
16. Di iPhone, buka CMS melalui Safari → Share → **Add to Home Screen**.
17. Buka ikon **BQQT PO**, login, lalu tekan ikon lonceng/**Aktifkan notifikasi**.
18. Tekan **Allow** saat iPhone meminta izin. Notifikasi tes akan dikirim.
19. Order Form dan input manual berikutnya akan mengirim push tanpa mengubah Form Response atau Shipment lama.

### Kalau muncul `Specified permissions are not sufficient`

Artinya izin trigger belum disetujui oleh akun pemilik Apps Script. Ulangi langkah 6–13 di atas. Jangan menjalankan fungsi `doGet` atau `onOrderFormSubmit_` secara manual.

### Cek arsip Batch 1–3

1. Pastikan link **Sheet V1 — Batch 1–3** masih terdaftar di menu **Pengaturan**.
2. Klik **Sync**.
3. Buka **Order & Shipment**.
4. Urutannya otomatis: batch terbaru, Batch 4, Batch 3 Susulan, Batch 3, Batch 2, lalu Batch 1.
5. Data lama hanya dibaca. Koreksi dari CMS disimpan terpisah di Master.

Panduan warna yang dipakai CMS: kuning = Batch 1, oranye = Batch 2, oranye muda = Batch 3, dan biru muda = Batch 3 Susulan.

Hasil audit XLS yang dipakai untuk pengecekan: Batch 1 = 2 order / 2 item, Batch 2 = 9 order / 14 item, Batch 3 = 24 order / 38 item, dan Batch 3 Susulan = 9 order / 14 item. Totalnya 44 order / 68 item.

### Cara pakai PDF recap

1. Buka **Order & Shipment**. Setiap tabel batch punya tombol **Recap PDF** sendiri.
2. PDF order menampilkan tabel produksi `Artikel / M / L / XL / XXL / XXXL / Other / Total`, lalu detail buyer di bawahnya.
3. Tombol ini berlaku untuk Batch 1, 2, 3, 3 Susulan, 4, dan semua batch baru berikutnya.
4. Buka **Keuangan**.
5. Pilih **Semua**, **Historis 1–3**, atau batch yang mau dicek.
6. Isi tanggal **Mulai** dan **Sampai**. Kalau cuma satu hari, isi kedua tanggal dengan tanggal yang sama.
7. Angka kartu dan ledger langsung mengikuti periode itu.
8. Klik **Recap PDF** untuk mengunduh ledger periode tersebut.
9. Gunakan ID transaksi, sumber, dan catatan di PDF saat mencocokkan atau mengoreksi data.

Download PDF hanya membaca snapshot CMS. Sheet lama tidak ditulis atau diubah.

## Jika memasang dari nol

Ikuti semua bagian panduan mulai dari **BAGIAN 1**. Bagian update di atas dipakai kalau CMS versi sebelumnya sudah terpasang.

---

# BAGIAN 1 — Buka ZIP

1. Download ZIP CMS.
2. Klik kanan ZIP.
3. Pilih **Extract All** atau **Extract Here**.
4. Buka folder hasil extract.
5. Pastikan ada `package.json`, folder `app`, folder `google-apps-script`, dan file panduan ini.

Jangan upload tiga file Excel atau data buyer ke GitHub.

---

# BAGIAN 2 — Buat Apps Script baru

Jangan mengedit Apps Script shipping yang sudah fix.

## 2.1 Buat project

1. Buka `https://script.google.com`.
2. Klik **New project**.
3. Ganti nama menjadi `BQQT PO CMS BRIDGE`.

## 2.2 Tempel Code.gs

1. Dari folder hasil extract, buka `google-apps-script`.
2. Buka file `Code.gs` dengan Notepad atau VS Code.
3. Tekan **Ctrl + A**, lalu **Ctrl + C**.
4. Kembali ke Apps Script.
5. Buka `Code.gs`.
6. Hapus seluruh kode bawaan.
7. Tempel kode CMS.
8. Klik Save.

## 2.3 Tempel manifest

1. Di Apps Script, klik **Project Settings** atau ikon roda gigi.
2. Nyalakan **Show appsscript.json manifest file in editor**.
3. Kembali ke **Editor**.
4. Buka `appsscript.json`.
5. Dari folder CMS, buka `google-apps-script/appsscript.json`.
6. Salin seluruh isinya.
7. Ganti isi manifest di Apps Script.
8. Klik Save.

## 2.4 Buat password jembatan

1. Buat teks acak minimal 32 karakter.
2. Simpan di catatan pribadi. Jangan kirim ke orang lain.
3. Di Apps Script buka **Project Settings**.
4. Cari **Script Properties**.
5. Klik **Add script property**.
6. Property: `CMS_SHARED_SECRET`
7. Value: password acak tadi.
8. Klik **Save script properties**.

## 2.5 Deploy Apps Script

1. Klik **Deploy**.
2. Klik **New deployment**.
3. Klik ikon roda gigi kecil.
4. Pilih **Web app**.
5. Description: `BQQT PO CMS v2.10.0`.
6. Execute as: **Me**.
7. Who has access: **Anyone**.
8. Klik **Deploy**.
9. Pilih akun Google lo.
10. Izinkan akses ke Form, Sheet, dan Drive.
11. Salin URL Web App yang berakhir `/exec`.

Jangan memakai URL `/dev`.

---

# BAGIAN 3 — Upload CMS ke GitHub

## 3.1 Buat repository

1. Buka `https://github.com/new`.
2. Repository name: `bqqt-po-control`.
3. Pilih **Private**.
4. Klik **Create repository**.

## 3.2 Upload project

1. Klik **uploading an existing file**.
2. Seret seluruh isi folder hasil extract ke halaman GitHub.
3. Pastikan `package.json` berada di bagian paling luar, bukan di dalam folder ganda.
4. Klik **Commit changes**.

Jangan upload `.env.local` atau password apa pun.

---

# BAGIAN 4 — Deploy ke Vercel

## 4.1 Import repository

1. Buka `https://vercel.com/new`.
2. Login dengan GitHub.
3. Cari `bqqt-po-control`.
4. Klik **Import**.
5. Framework harus terbaca sebagai **Next.js**.
6. Jangan klik Deploy sebelum Environment Variables selesai.

## 4.2 Isi Environment Variables

Tambahkan lima variabel:

| Name | Value |
| --- | --- |
| `ADMIN_USERNAME` | Username login CMS, misalnya `bqqtadmin` |
| `ADMIN_PASSWORD` | Password login CMS yang kuat, minimal 12 karakter |
| `SESSION_SECRET` | Teks acak baru minimal 32 karakter |
| `APPS_SCRIPT_URL` | URL Web App Apps Script yang berakhir `/exec` |
| `APPS_SCRIPT_SECRET` | Harus sama persis dengan `CMS_SHARED_SECRET` |

`SESSION_SECRET` dan `APPS_SCRIPT_SECRET` sebaiknya berbeda.

## 4.3 Deploy

1. Klik **Deploy**.
2. Tunggu sampai Vercel menampilkan sukses.
3. Klik **Visit**.
4. Login memakai `ADMIN_USERNAME` dan `ADMIN_PASSWORD`.

---

# BAGIAN 5 — Aktifkan CMS untuk Batch 4

Siapkan tiga link Google asli:

1. Link Sheet V1 Batch 1–3. Ini opsional.
2. Link editor Form Batch 4 dari address bar saat Form sedang diedit. Formatnya `https://docs.google.com/forms/d/.../edit`.
3. Link Sheet V2 Batch 4.

Jangan gunakan link publik `forms.gle` pada Pengaturan CMS.

Langkahnya:

1. Login ke CMS.
2. Buka **Pengaturan**.
3. Tempel link V1 bila ingin menampilkan arsip lama.
4. Tempel link Form Batch 4.
5. Tempel link Sheet V2 Batch 4.
6. Klik **Aktifkan CMS Batch 4**.
7. Tunggu pesan berhasil.
8. Klik **Buka BQQT PO Master**.

Master akan memiliki tab:

- `CMS_BATCHES`
- `CMS_PRODUCTS`
- `CMS_ORDERS`
- `CMS_ORDER_ITEMS`
- `CMS_ORDER_OVERRIDES`
- `CMS_FINANCE`
- `CMS_SETTINGS`
- `CMS_SOURCES`

Waktu tombol aktivasi ditekan menjadi waktu mulai CMS.

---

# BAGIAN 6 — Tes aman sebelum dipakai

Lakukan tes ini. Jangan membuat order palsu dulu.

1. Buka **Overview**.
2. Pastikan Batch 4 terlihat aktif.
3. Buka **Order & Shipment**.
4. Cocokkan jumlah order dengan Sheet Batch 4.
5. Cocokkan jumlah item dengan recap lama.
6. Klik beberapa order dan periksa artikel serta size.
7. Bila ada link label lama, klik **Buka** dan pastikan label benar.
8. Di kolom **Bukti TF**, klik **Lihat** dan pastikan file upload buyer terbuka.

Kalau total berbeda, jangan lanjut input. Periksa link Sheet yang dimasukkan.

---

# BAGIAN 7 — Input order manual Batch 4

## Buyer membeli tiga artikel berbeda

1. Buka **Order & Shipment**.
2. Klik **Input manual**.
3. Isi nama, email, WhatsApp, negara, dan alamat.
4. Baris pertama: pilih artikel, size, Qty `1`.
5. Klik **Tambah artikel**.
6. Pilih artikel kedua dan size-nya.
7. Klik **Tambah artikel** lagi.
8. Pilih artikel ketiga dan size-nya.
9. Klik **Simpan ke Master**.

## Buyer membeli tiga kaos yang sama

Gunakan satu baris artikel dan isi Qty `3`.

Mulai CMS aktif, order manual baru sebaiknya hanya dimasukkan melalui CMS agar tidak dobel.

---

# BAGIAN 8 — Koreksi order lama

Koreksi CMS tidak mengubah data asli.

1. Buka **Order & Shipment**.
2. Cari order buyer.
3. Klik ikon pensil.
4. Ubah nama, alamat, artikel, size, atau quantity.
5. Klik **Simpan koreksi**.
6. Order akan mendapat tanda **KOREKSI CMS**.

Koreksi disimpan di `CMS_ORDER_OVERRIDES`. Baris `Form responses 1` dan `Shipment` tetap sama.

Catatan: label lama yang sudah dibuat tidak otomatis berubah. Jika alamat label lama salah, buat ulang lewat sistem shipping lama sampai modul label CMS baru dipasang.

---

# BAGIAN 9 — Import keuangan lama dan input manual

Tidak ada transaksi otomatis dari Google Form.

## 9.1 Import seluruh ledger lama mulai transaksi No. 1

1. Pastikan Sheet Keuangan lama sudah berupa Google Sheet dan memiliki tab `Transaksi`.
2. Buka menu **Keuangan** di CMS.
3. Klik **Import sheet lama**.
4. Tempel link Google Sheet Keuangan lama.
5. Klik **Preview transaksi**.
6. Pastikan jumlah transaksi dan rentang tanggalnya masuk akal.
7. Klik **Import semua transaksi**.

Aturan import:

- Semua baris dari transaksi No. 1 sampai baris terakhir disalin.
- Transaksi dengan nama yang mengandung `PO 4` otomatis masuk Batch 4.
- Transaksi lain masuk kelompok `Historis 1–3`.
- Semua transaksi bisa dilihat dari filter `Semua`.
- Batch transaksi dapat diperbaiki melalui ikon pensil.
- Menekan import lagi tidak membuat data dobel. Baris yang sudah pernah masuk dilewati.
- Sheet lama hanya dibaca dan tidak diubah.

## 9.2 Masukkan transaksi baru

Setelah import selesai, transaksi baru berikutnya dimasukkan manual:

1. Buka **Keuangan**.
2. Klik **Tambah transaksi**.
3. Pilih tanggal.
4. Pilih mata uang `IDR` atau `USD`.
5. Pilih kategori.
6. Pilih metode pembayaran.
7. Isi nama transaksi.
8. Pilih order buyer bila transaksi terkait order tertentu. Ini opsional.
9. Isi nominal yang benar-benar diterima atau dikeluarkan.
10. Klik **Simpan transaksi**.

Kalau nominal salah, klik ikon pensil di baris transaksi, perbaiki angkanya, lalu simpan lagi. CMS memperbarui baris yang sama dan menghitung ulang saldo.

## 9.3 Contoh transaksi IDR

- Mata uang: `IDR`
- Kategori: `Pendapatan kaos`
- IDR masuk: `160000`
- Metode: `BCA`

## 9.4 Contoh transaksi PayPal

- Mata uang: `USD`
- USD bruto: `40`
- Fee PayPal: `1.8`
- Status: `AVAILABLE` atau `DITAHAN`
- Metode: `PayPal`

## 9.5 Contoh biaya pengiriman USD

- Mata uang: `USD`
- Kategori: `Biaya pengiriman`
- USD keluar: isi biaya pengiriman.

Dashboard menghitung:

- Saldo IDR = IDR masuk dikurangi IDR keluar.
- USD neto = USD bruto dikurangi fee PayPal.
- Saldo USD = USD neto dikurangi USD keluar.
- Total pendapatan estimasi = Pendapatan IDR + Pendapatan USD neto × kurs.
- Profit bersih estimasi = Total pendapatan estimasi − biaya produksi − operasional − refund.
- Modal dan hutang dihitung terpisah dari pendapatan.

Kurs awal adalah `17000`. Ubah di kotak **Kurs USD → IDR**, lalu klik **Simpan kurs**. Kurs disimpan di tab `CMS_SETTINGS`.

## 9.6 Melihat bukti transfer buyer

1. Buka **Order & Shipment**.
2. Cari buyer.
3. Klik **Lihat** pada kolom **Bukti TF**, atau buka ikon pensil lalu klik **Lihat bukti TF**.
4. Di menu **Keuangan**, bukti juga tampil pada transaksi yang ditautkan ke order atau yang nama buyernya cocok.
5. Untuk transaksi manual baru, pilih buyer pada kolom **Order terkait** agar tautannya pasti benar.

CMS hanya membaca link dari kolom `Upload Proof of Payment`. File asli tetap berada di Google Drive/Form Response.

---

# BAGIAN 10 — Generate Batch 5

Lakukan setelah Batch 4 siap ditutup.

1. Klik **Generate batch**.
2. Isi nomor `5`.
3. Isi nama batch dan tanggal tutup.
4. Tambahkan artikel, harga IDR, harga USD, dan size.
5. Klik **Generate batch**.
6. Sistem membuat **Google Form baru** dengan menyalin Form Batch 4. Form Batch 4 asli tidak berubah.
7. Respons Form baru masuk ke tab `FORM_B5` di Master.
8. Buka menu **Batch PO**.
9. Klik **Edit Form**. Layout dan foto dari Batch 4 ikut tersalin, jadi ganti foto artikel lama dengan foto artikel batch baru.
10. Periksa pertanyaan, harga, size, dan foto satu per satu.
11. Buka **Buyer Form** untuk tes tampilan buyer.
12. Klik **Aktifkan** bila sudah benar.

Form Batch 4 lama tidak ditutup otomatis. Matikan respons Batch 4 sendiri setelah benar-benar selesai.

---

# BAGIAN 11 — Aturan harian singkat

## Order dari Form

Tidak perlu input ulang. Tekan **Sync** untuk mengambil respons terbaru.

## Order manual

Masukkan lewat CMS.

## Koreksi order lama

Gunakan ikon pensil di CMS. Jangan mengubah Sheet lama bila tidak perlu.

## Keuangan

Masukkan manual lewat menu **Keuangan** setelah pembayaran atau biaya benar-benar terjadi.

## Shipping Batch 4

Tetap gunakan Apps Script shipping lama.

---

# BAGIAN 12 — Kalau error

## “Akses ditolak”

`APPS_SCRIPT_SECRET` di Vercel tidak sama dengan `CMS_SHARED_SECRET` di Apps Script.

## “Dashboard gagal terhubung”

Periksa:

1. URL Apps Script berakhir `/exec`.
2. Execute as: **Me**.
3. Who has access: **Anyone**.

## Perubahan Code.gs tidak terbaca

1. Klik **Deploy**.
2. Klik **Manage deployments**.
3. Klik ikon pensil.
4. Version: pilih **New version**.
5. Klik **Deploy**.

## Form terbaru belum muncul

Klik **Sync** di bagian kanan atas CMS.

## Total artikel terasa salah

Periksa apakah satu pilihan artikel dari Form mengandung koma di dalam nama artikelnya. Jangan input data baru sampai mapping artikel diperiksa.
