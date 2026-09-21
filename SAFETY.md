# Safety record

Project ini dibuat dengan aturan: sumber lama hanya dibaca, dan semua data baru ditulis ke `BQQT PO Master`.

## Yang tidak diubah

- `BQQT_Shipping_Automation (1).gs`
- `Form order - Batch 4 (Responses).xlsx`
- `Pre - Order Shirt Personal bqqt (Responses) (3).xlsx`
- `Keuangan_Personal_BQQT (1).xlsx`

Checksum sumber yang diperiksa saat project dibuat:

```text
7fd044b4ca231b92a834eb9363c3de29549685003a8087955c7548d70b916922  BQQT_Shipping_Automation (1).gs
3ae67bca4fc79ee955de736c607123b92afbc30f7c87bfab1fecac50ad2dd49c  Form order - Batch 4 (Responses).xlsx
93aba8e07f02da25496d393e1100825b9b18ac88bc805c64bcb8f54ac2dcfd88  Pre - Order Shirt Personal bqqt (Responses) (3).xlsx
da39599c18a951061a8ee2285535331b353719e68aebc6df449c5ca6447f0145  Keuangan_Personal_BQQT (1).xlsx
```

## Pemisahan data

- Legacy: `LEGACY_READ_ONLY`
- Data baru: `MASTER`
- Koreksi order lama disimpan di `CMS_ORDER_OVERRIDES`; baris asli tidak diubah.
- Google Form tidak pernah membuat transaksi keuangan.
- Sheet keuangan lama hanya dibaca saat admin menekan Preview/Import; sumber tidak pernah ditulis.
- Import memakai ID baris stabil sehingga baris yang sama tidak digandakan.
- Semua transaksi keuangan dibuat manual di `CMS_FINANCE`.
- Kurs laporan disimpan di `CMS_SETTINGS`, bukan di Sheet keuangan lama.
- Bukti transfer hanya dibaca dari kolom `Upload Proof of Payment`; file Drive dan Form Response tidak diubah.
- Status Form lama tidak diubah otomatis.
- Aktivasi dan penutupan otomatis hanya berlaku untuk Form baru hasil generate CMS.
