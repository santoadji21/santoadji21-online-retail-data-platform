# Rencana: Ekspor CSV, Excel, dan PDF

Branch: `aji/export` (dari `main` sesudah PR #2). Status: rencana, belum ada kode.

## Tujuan

Pengguna dapat mengunduh tabel yang sedang tampil di dashboard sebagai CSV, Excel (`.xlsx`), dan PDF, lengkap dengan filter, periode, dan catatan data parsial yang berlaku saat itu.

## Ruang lingkup

**Masuk (tahap 1, sisi web):** tabel dari halaman Produk, Negara, Pelanggan (pelanggan baru/returning dan retensi), dan Pipeline & DQ. Tahap 2 menambah Overview (produk teratas, negara) dan Katalog Data.

**Tidak masuk:** ekspor grafik sebagai gambar, penjadwalan ekspor, ekspor data per pelanggan (Customer ID tidak pernah diekspor), dan ekspor besar lewat server (lihat "Keputusan terbuka").

## Keputusan rancangan

| Hal | Pilihan | Alasan |
|---|---|---|
| Tempat membuat berkas | Di browser, dari data yang sudah dimuat halaman | Hasil sama persis dengan yang dilihat pengguna, termasuk filter; tanpa mengubah API Go |
| Muat pustaka | `import()` dinamis saat tombol dipakai | Chunk utama web sudah besar (peringatan > 500 kB); ekspor tidak boleh menambahnya |
| CSV | Tulis sendiri (RFC 4180), UTF-8 dengan BOM, pemisah koma, angka mentah dengan titik desimal | Excel Indonesia membaca BOM dengan benar; angka tidak ikut format bahasa UI |
| Excel | `exceljs` 4.4.0 | Mendukung format angka, lebar kolom, freeze pane, dan beberapa sheet. `xlsx` di npm (0.18.5) tidak dipakai karena sudah tidak dirawat di sana |
| PDF | `jspdf` 4.2.1 + `jspdf-autotable` 5.0.9 | Cocok untuk tabel; halaman landscape bila kolom banyak |
| PDF tampilan (opsional) | `@zumer/snapdom` 3.10.0 + `jspdf` | Menangkap grafik dan kartu seperti di layar; hasilnya gambar, jadi teksnya tidak bisa diseleksi. Dipakai hanya bila percobaan pada tugas 3b berhasil |
| Bahasa kepala kolom | Mengikuti bahasa UI (id/en) | Konsisten dengan yang dilihat pengguna |
| Uang | Tetap string desimal dari API; di Excel diubah ke angka dengan format `£#,##0.00` | `NUMERIC(14,2)` muat dalam double, tanpa pembulatan |

## Bentuk data bersama

Setiap halaman menyediakan satu adaptor yang menghasilkan struktur yang sama, dan ketiga format membacanya:

```ts
interface ExportTable {
  title: string                       // judul tabel, mengikuti bahasa UI
  filename: string                    // retail-<dataset>-<from>_<to>
  meta: { label: string; value: string }[]   // filter, periode, mata uang, dibuat pada, catatan parsial
  columns: { key: string; header: string; type: 'text' | 'integer' | 'money' | 'percent' | 'date' }[]
  rows: Record<string, string | number | null>[]
}
```

Isi `meta` selalu memuat: rentang data (2009-12-01 sampai 2011-12-09), mata uang GBP, filter aktif, dan catatan bila periode parsial. CSV hanya berisi tabel. `meta` ditampilkan di sheet "Info" pada Excel dan di kepala halaman pada PDF.

## Tugas

Tiap tugas berdiri sendiri dan diuji sebelum lanjut.

1. **Inti dan CSV** (`web/src/lib/export/types.ts`, `csv.ts`, `filename.ts`)
   - Penulis CSV: kutip koma, tanda kutip, dan baris baru; BOM; akhir baris `\r\n`.
   - Penjaga rumus: sel teks yang diawali `=`, `+`, `-`, `@` diberi awalan `'` supaya tidak dijalankan Excel.
   - Tes: kutip ganda, baris baru dalam sel, nilai `null`, awalan rumus, BOM, nama berkas.
2. **Excel** (`xlsx.ts`)
   - Sheet "Data" (kepala tebal, freeze baris pertama, lebar kolom otomatis, format angka per tipe) dan sheet "Info" (isi `meta`).
   - Tes: tulis lalu baca ulang dengan `exceljs`; angka tetap angka, bukan teks; format uang benar.
3. **PDF** (`pdf.ts`)
   - Judul, ringkasan `meta`, tabel `autoTable`, nomor halaman, kaki halaman berisi rentang data dan mata uang. Landscape bila kolom > 6.
   - Tes: hasil diawali `%PDF`, jumlah halaman wajar untuk 50 baris, teks judul ada.
3b. **PDF Tampilan dengan snapdom (opsional, mulai dari percobaan)** (`web/src/lib/export/snapshotPdf.ts`)
   - Percobaan dulu, sebelum membuat fitur: pasang `@zumer/snapdom` 3.10.0, tangkap satu kartu berisi grafik ECharts (terang dan gelap), lalu periksa dua hal: canvas grafik tertangkap utuh dan warna dari token tema benar. Ukur waktu tangkap pada halaman penuh dan ukuran paketnya.
   - Bila hasilnya baik: tangkap elemen yang dipilih menjadi canvas, masukkan ke `jsPDF` dengan `addImage`, bagi menjadi beberapa halaman bila lebih tinggi dari satu halaman, tambahkan judul, filter, dan kaki halaman yang sama dengan PDF tabel.
   - Bila hasilnya buruk (grafik kosong, warna salah, atau terlalu lambat): berhenti di sini dan catat alasannya di bagian "Risiko". PDF Tabel tetap menjadi satu-satunya PDF.
   - Menu ekspor menampilkan dua pilihan PDF yang jelas bedanya: "PDF (tabel)" dan "PDF (tampilan halaman)".
   - Tes: PDF diawali `%PDF`, jumlah halaman sesuai tinggi elemen, dan snapdom dimuat dinamis (tidak masuk chunk utama).

4. **Komponen `ExportMenu`** (`web/src/components/export/ExportMenu.tsx`)
   - Tombol menu Chakra dengan tiga pilihan, `import()` dinamis per format, status memuat, nonaktif bila tidak ada baris, pesan galat bila gagal.
   - Teks id/en di `web/src/i18n/messages/export.ts`; ikon dari `@tabler/icons-react`; fokus dan label ARIA.
   - Tes: render, tiga pilihan, nonaktif saat kosong, dua bahasa.
5. **Adaptor per halaman** (`web/src/lib/export/adapters/*.ts`, lalu dipasang di halamannya)
   - Produk: 50 baris, kolom kode, deskripsi, unit, revenue, pesanan, pelanggan, porsi, penanda pembelian massal.
   - Negara: tabel perbandingan sesuai urutan dan filter benua yang aktif.
   - Pelanggan: pelanggan baru dan returning per periode; retensi per negara.
   - Pipeline & DQ: 15 cek (nama, status, nilai harapan, nilai aktual) dan riwayat run.
   - Tes per adaptor: jumlah baris dan kolom, urutan, filter ikut, tidak ada `customerId`.
6. **Penutup**
   - Cek di browser (1440 px dan 390 px, terang dan gelap, id dan en), buka hasil di Excel dan penampil PDF.
   - Ukur ukuran chunk sebelum dan sesudah (`npm run build`) dan pastikan chunk utama tidak membesar.
   - Perbarui README dan halaman Docs; catat batas yang diketahui di CLAUDE.md.

## Kriteria selesai

- Tiga format dapat diunduh dari keempat halaman, dan isinya cocok dengan tabel di layar (jumlah baris dan total revenue).
- CSV terbuka benar di Excel (karakter dan angka), tanpa rumus yang ikut dijalankan.
- Chunk utama tidak bertambah; pustaka ekspor hanya dimuat saat dipakai.
- Tidak ada Customer ID di berkas mana pun.
- `npx tsc --noEmit` bersih dan seluruh tes web lulus.

## Risiko dan catatan

- Ekspor hanya mencakup data yang sudah dimuat halaman. Produk dibatasi 50 baris karena API memang mengembalikan sebanyak itu.
- Ukuran `exceljs` belum diukur. Pengukurannya dilakukan pada tugas 2, dan bila terlalu besar pustakanya diganti yang lebih ringan.
- PDF tabel tidak memuat grafik. Grafik hanya ada di PDF tampilan (tugas 3b), dan itu bergantung pada hasil percobaan snapdom.
- Snapdom belum pernah dicoba di proyek ini. Paket belum dikemas sekitar 814 kB, dan perilakunya pada canvas ECharts, token tema, serta halaman panjang masih perlu dibuktikan.
- Font PDF bawaan tidak memuat semua karakter; nama produk dengan karakter khusus perlu dicek.

## Keputusan terbuka

1. Ekspor di browser saja (rencana ini), atau juga lewat server Go untuk data besar?
2. Halaman mana saja yang masuk tahap 1? Usulan: Produk, Negara, Pelanggan, Pipeline & DQ.
3. Pustaka Excel: `exceljs` (lengkap) atau yang lebih ringan seperti `write-excel-file` (fitur lebih sedikit)?
