# BQQT PO Control v2.13.1 — Batch Factory + Recap Lengkap

## Perubahan v2.13.1

- Satu paket dengan seluruh fitur Batch Factory foto artikel dari v2.13.0.
- Recap PO dan Ready Stock sekarang memiliki kolom `CODE`, `ARTIKEL`, `JENIS`, `WARNA`, `M`, `L`, `XL`, `XXL`, `XXXL`, `OTHER`, dan `TOTAL`.
- Nama/desain artikel dan warna dipisah otomatis dari format artikel buatan Batch Factory.
- Artikel dengan code sama tetapi nama, jenis, atau warna berbeda tidak lagi tergabung dalam satu baris recap.
- Harga tetap tidak ditampilkan pada tabel produksi.

# BQQT PO Control v2.13.0 — Batch Factory Foto Artikel

## Perubahan v2.13.0

- Generate Batch sekarang menerima foto, code, jenis, nama/desain, warna, harga, dan size per artikel.
- Foto dikompres di browser sebelum diunggah supaya lebih ringan dari iPhone.
- Foto artikel disimpan di folder Google Drive per batch dan dipasang otomatis ke pilihan artikel Google Form.
- Nama pilihan artikel dibentuk konsisten: `Code - Jenis - Nama/Desain - Warna`, sehingga recap berikutnya tetap rapi.
- Upload foto memakai endpoint admin terautentikasi dengan validasi format dan batas ukuran.
- Data, Form, response, dan batch lama tetap tidak diubah.

> `Code.gs` v2.13.0 wajib ikut dipasang dan Web App Apps Script wajib di-deploy ulang. Pertanyaan Artikel di template Form sebaiknya bertipe **Multiple choice** atau **Checkboxes** agar foto terlihat pada setiap pilihan.

# BQQT PO Control v2.12.12 — Recap Artikel Bersih

## Perubahan v2.12.12

- Tabel recap produksi memisahkan identitas barang menjadi `CODE`, `ARTIKEL`, dan `JENIS`.
- Jenis produk seperti Tee, Longsleeve, Hoodie, Crewneck, Jacket, Hat, dan Totebag dikenali dari nama artikel.
- Harga USD/IDR dan teks status Pre-Order/Ready Stock dibuang dari tabel produksi dan detail order PDF.
- Berlaku untuk Batch 4, Batch 5, serta semua batch berikutnya tanpa mengubah data sumber.

# BQQT PO Control v2.12.11 — Auto Sync Artikel Batch

## Perubahan v2.12.11

- Saat Batch 5 dan batch berikutnya diaktifkan, pilihan artikel dari Google Form batch tersebut otomatis ditambahkan ke dropdown input manual CMS.
- Tombol **Sync** kembali membaca Form milik batch aktif, sehingga artikel yang ditambahkan setelah batch dibuat ikut muncul tanpa copy-paste.
- Sinkronisasi aman dan idempotent: artikel lama tidak diduplikasi, respons Form dan order yang sudah ada tidak diubah.
- Batch 4 tetap didukung dengan perilaku yang sama.

# BQQT PO Control v2.12.10 — Mobile UI & Dark Contrast

## Perubahan v2.12.10

- Bottom navigation iPhone dinaikkan dan diberi ruang aman di atas home indicator.
- Tombol tambah tengah berbentuk lingkaran dan label bawahnya disembunyikan agar tidak terpotong.
- Header halaman Menu tetap gelap dan terbaca ketika dark mode aktif.
- Kontras teks, card, border, input, tabel, dan status diperkuat pada dark mode.
- Ini patch UI saja. Apps Script dan struktur data tetap memakai v2.12.9.

## Perubahan v2.12.9

- Simpan order dan transaksi keuangan sekarang idempotent: klik ulang setelah timeout memperbarui record yang sama.
- ID draft unik per popup dan stabil selama popup belum ditutup.
- Penulisan server dikunci agar dua request bersamaan tidak membuat baris ganda.
- Popup tetap terbuka saat timeout dan memberi tahu bahwa tombol Simpan aman ditekan ulang.
- Semua fitur v2.12.8, termasuk hapus order duplikat dan hapus transaksi, tetap tersedia.

## Perubahan v2.12.8

- Order duplikat bisa dihapus dari popup edit order dengan konfirmasi dua langkah.
- Order manual dihapus dari `CMS_ORDERS` dan `CMS_ORDER_ITEMS`.
- Order Form dan arsip lama memakai tombstone di `CMS_ORDER_DELETIONS`, sehingga hilang dari CMS tanpa mengubah Form Response, Shipment, atau Sheet sumber.
- Order Form yang sudah dihapus tidak muncul lagi setelah tombol Sync ditekan.
- Penghapusan tercatat di menu Aktivitas.
- Transaksi keuangan yang tertaut tidak ikut terhapus.
- Seluruh fitur dan perbaikan v2.12.7 tetap disertakan.

## Perubahan v2.12.7

## Perubahan v2.12.7

- Header dan hamburger mobile dihilangkan agar tidak menduplikasi navigasi bawah.
- Tombol **Menu** membuka halaman kontrol penuh, bukan sidebar yang menutupi dashboard.
- Popup order, keuangan, import, kurs, generate batch, pengaturan, bukti TF, dan label dibuat full-screen di HP.
- Input mobile memakai ukuran aman iPhone agar Safari tidak melakukan auto-zoom.
- Baris artikel dan tombol popup tidak lagi melewati lebar layar.
- Seluruh perbaikan recap order v2.12.6 tetap disertakan.
- Tidak ada perubahan Apps Script, Google Sheet, data transaksi, ataupun flow PayPal.

## Perubahan v2.12.6

- Artikel yang sama digabung berdasarkan kode artikel (contoh `BQQT 022`), walaupun spasi, tanda baca, atau format harga berbeda.
- Rekap PDF order memiliki tabel **Produksi PO** dan tabel **Ready Stock** yang terpisah.
- Tidak ada perubahan Apps Script, struktur data, transaksi, maupun alur PayPal.

Cabang tampilan baru yang dibuat dari v2.10.0. Folder/deployment v2.10.0 tetap menjadi versi stabil dan tidak diubah. Backend Google Apps Script tetap kompatibel dengan v2.10.0.

CMS pribadi untuk mengelola preorder kaos per batch di Vercel.

## Prinsip aman

- V1 Batch 1–3 hanya dibaca.
- Form dan Sheet Batch 4 hanya dibaca.
- Keuangan tidak diambil otomatis dari Form. Ledger lama hanya dibaca ketika admin menjalankan import.
- Formula dan Apps Script shipping lama tidak disentuh.
- Semua input baru masuk ke satu spreadsheet baru bernama `BQQT PO Master`.
- Form Batch 5 dan seterusnya memakai tab respons baru di Master yang sama.

## Fitur

- Dashboard batch, order, item, dan keuangan.
- Tombol tambah di tengah bersifat kontekstual: Order membuka input order, Keuangan membuka transaksi, dan Batch PO membuka generator batch. Dari halaman lain tombol ini menampilkan menu aksi cepat.
- Mode terang dan gelap tersimpan di perangkat tanpa mengubah data atau koneksi Google.
- Tabel Order dan Keuangan berubah menjadi kartu ringkas di layar HP, sedangkan tampilan desktop tetap memakai tabel lengkap.
- Arsip lama dibaca dari V1 lalu dipisahkan otomatis berdasarkan warna baris Shipment: kuning Batch 1, oranye Batch 2, oranye muda Batch 3, dan biru muda Batch 3 Susulan.
- Order & Shipment menampilkan tabel terpisah per batch, lengkap dengan tag batch kecil, dengan batch terbaru selalu paling atas.
- Batch 4 langsung aktif dalam mode hybrid aman.
- Koreksi order lama disimpan sebagai override tanpa mengubah sumber.
- Input manual satu buyer dengan banyak artikel, size, dan quantity.
- Dropdown artikel mengikuti produk pada batch aktif.
- Tombol Sync membaca pilihan Artikel dan Size terbaru dari Form Batch 4 lalu menambahkan produk baru ke dropdown manual tanpa mengubah Form maupun produk lama.
- Generate Google Form baru per batch dari template Batch 4, lengkap dengan tombol Edit Form untuk mengganti foto artikel sebelum aktif.
- Semua respons batch baru masuk ke satu Master.
- Transaksi baru tetap diinput manual per batch.
- Import seluruh tab `Transaksi` lama mulai No. 1 dengan preview dan repair aman tanpa duplikasi.
- Angka IDR dibaca dari nilai numerik asli, bukan teks tampilan `Rp160.000`.
- Filter keuangan Semua, Historis 1–3, dan per batch.
- Batch transaksi hasil import bisa dikoreksi dari dashboard.
- Transaksi keuangan manual bisa dikoreksi dari dashboard.
- Transaksi historis hasil import Batch 1–3 bisa diedit langsung dari PayPal Audit maupun ledger, termasuk dari HP.
- Koreksi historis diberi tanda `KOREKSI CMS` di Master dan tidak ditimpa saat import lama dijalankan ulang.
- Report keuangan lengkap: pendapatan, biaya produksi, operasional, refund, profit, modal, hutang, dan PayPal Audit.
- Kurs USD ke IDR bisa diedit dari CMS dan disimpan di Master.
- Bukti transfer buyer dibaca dari kolom `Upload Proof of Payment` tanpa mengubah Form Response.
- Bukti transfer tampil di Order & Shipment serta transaksi keuangan yang tertaut/cocok dengan buyer.
- `Catatan Form` dan `Note Shipment` dipisahkan. Note Shipment dapat diisi manual untuk order Form maupun order manual.
- Note Shipment lama dibaca dari kolom `NOTE` pada tab `Shipment`, sedangkan koreksi baru disimpan aman di Master.
- Input order, transaksi, import, kurs, dan generate batch memakai popup agar halaman dashboard tetap rapi.
- Tampilan dipadatkan tanpa blok tutorial panjang; seluruh popup berada di tengah dengan sudut rounded.
- Menu Aktivitas mencatat order, keuangan, import, batch, dan perubahan sistem di `CMS_ACTIVITY_LOG`.
- Snapshot memakai cache singkat dan pembacaan Sheet yang dipadatkan agar login beberapa perangkat tidak menunggu lama.
- Request Google memiliki timeout dan tombol retry; dashboard tidak lagi berhenti di loading tanpa pesan.
- Mode mobile memakai snapshot awal ringan. Arsip order dan ledger keuangan baru dimuat saat menunya dibuka, sehingga login dan Overview tidak menunggu seluruh data lama.
- Payload awal disimpan dalam cache lebih lama, aset aplikasi memakai cache perangkat, dan tabel batch di luar layar tidak dirender penuh sampai dibutuhkan.
- Bukti transfer dan label pengiriman dibuka lewat popup internal dengan tombol download.
- Preview file memuat gambar dan PDF melalui URL lokal sementara, lengkap dengan status loading, pesan error, buka penuh, dan fallback download. Same-origin framing tetap terlindungi dari website luar.
- Label dapat dipilih per order lalu digabung menjadi satu PDF, atau seluruh label batch diunduh sekaligus.
- Order yang belum memiliki PDF dari Shipment lama mendapat label 80 mm otomatis dari data CMS.
- Label otomatis memakai layout hitam-putih dengan tabel buyer dan item agar tajam serta hemat untuk printer thermal.
- Checklist `Ongkir Lunas` tersimpan terpisah di `CMS_ORDER_CHECKS`, sehingga aman untuk order Form maupun manual.
- Bisa dipasang ke Home Screen iPhone sebagai PWA fullscreen dengan ikon dan splash screen.
- Web Push memberi notifikasi order Form maupun input manual saat dashboard sedang tertutup.
- Badge ikon dan tap notifikasi langsung membuka Order & Shipment tanpa membocorkan data buyer di Lock Screen.
- Recap order per batch dapat diunduh sebagai PDF berisi tabel artikel per size dan total produksi, detail buyer, item ready stock, note, dan penanda koreksi CMS.
- Keuangan dapat difilter per rentang tanggal lalu diunduh sebagai PDF ledger untuk pengecekan dan koreksi data.
- Report saldo IDR dan USD tetap dipisah.
- Login admin server-side untuk deployment Vercel.
- Login dibatasi lima percobaan, konfigurasi tanpa secret gagal tertutup, dan response memakai security headers.

## Cara pasang

Baca [INSTALL_BAHASA_BAYI.md](./INSTALL_BAHASA_BAYI.md). Panduan itu menjelaskan pemasangan sampai Batch 4 siap dipakai, input manual multi-artikel, koreksi aman, keuangan manual, dan generate Batch 5.

## Environment Variables

```text
ADMIN_USERNAME=
ADMIN_PASSWORD=
SESSION_SECRET=
APPS_SCRIPT_URL=
APPS_SCRIPT_SECRET=
```

## Jalankan lokal

```bash
npm install
cp .env.example .env.local
npm run dev
```

Tanpa koneksi Apps Script, dashboard memakai data demo anonim.

## Catatan shipping

Shipping automation lama tetap bekerja di file lama/Batch 4 dan tidak diubah. Jika PDF lama tersedia, CMS memakainya. Jika belum ada, CMS membuat label 80 mm secara otomatis ketika tombol **Buat label**, preview, atau download batch ditekan.
