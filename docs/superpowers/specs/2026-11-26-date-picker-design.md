# Date picker kalender retail (desain pemilik "Retail Date Picker Minimal") — Desain

Status: disetujui pemilik untuk diimplementasikan ("implementasi dulu ini date pickernya"). Sumber desain: proyek Claude Design `5f95206a-d0da-4d8f-b095-bcf811a5dc21`, berkas `Retail Date Picker Minimal.dc.html` + `retailCalendar.js` (+ `retailCalendar.tests.js`); salinan referensi ada di `docs/design/date-picker/`. Keputusan bertanda **[keputusan saya]** dibuat tanpa jawaban pemilik per butir dan bisa dikoreksi.

## Maksud

Mengganti dua `<input type="date">` bawaan di filter bar Overview dengan pemilih rentang berbasis kalender retail (minggu Minggu–Sabtu, bulan 4-5-4, kuartal 13 minggu, tahun 52/53 minggu), supaya rentang bisa dipilih per hari, minggu, bulan retail, kuartal, atau tahun fiskal, dengan nomor minggu terlihat.

## Tujuan

- Popover dengan sidebar (Bulanan/Tahunan, pola 4-4-5/4-5-4/5-4-4), tombol Minggu, pilihan tahun fiskal, dua panel bulan berdampingan dengan kolom nomor minggu, kotak tanggal mulai/akhir, Batal/Terapkan, sesuai prototipe.
- Mesin kalender murni TypeScript (`web/src/lib/retailCalendar.ts`) yang cocok dengan `marts.dim_retail_calendar` untuk data nyata (pola 4-5-4): awal/akhir tahun retail, batas bulan/periode, tahun 53 minggu.
- Hasil Terapkan masuk ke store filter sebagai `from`/`to` ISO (URL tetap `from=`/`to=`); aturan lama tetap: rentang yang sama dengan batas data menjadi "tanpa rentang", `from <= to`.

## Bukan tujuan

- Banyak rentang terpisah (multi-range) di API: filter `SalesFilter` hanya satu `from`/`to`.
- Mengubah pola kalender data di dbt (`var retail_calendar.pattern`); pola di picker hanya mengubah batas bulan yang tampil.
- Perbandingan YoY dari `getYoYComparisonRange` (aturan 364 hari milik API tetap yang berlaku).

## Keputusan

1. **[keputusan saya] Satu rentang kontigu.** Klik pertama menetapkan jangkar, klik kedua menetapkan ujung (rentang = hull); klik minggu/bulan/kuartal/tahun memilih unitnya (atau memperluas hull dari jangkar). Shift/Ctrl/Cmd tidak menambah rentang terpisah. Biaya bila salah: tambahkan dukungan multi-range di API dan store.
2. **[keputusan saya] Batas data.** Hari di luar `[dataFrom, dataTo]` (2009-12-01..2011-12-09) dinonaktifkan (tidak bisa diklik, `aria-disabled`); tahun fiskal yang bisa dipilih hanya yang beririsan dengan data (FY2009–FY2011); navigasi bulan dibatasi. Unit yang sebagian di luar data (mis. FY2009 mulai 2009-02-01) terpilih terpotong ke batas data.
3. **[keputusan saya] Terjemahan Indonesia**: Bulanan/Tahunan, Pola, Minggu, Batal, Terapkan, hari `Min Sen Sel Rab Kam Jum Sab`, nama bulan Indonesia (nama bulan fiskal dari indeks, bukan teks Inggris), judul "Februari (4 mgg) · TF 2010" setara prototipe. Prototipe berbahasa Inggris; teks proyek berbahasa Indonesia.
4. **[keputusan saya] Warna dari token Chakra**, bukan hex prototipe: tepi terpilih `accent.solid`, dalam rentang `accent.subtle`, akhir pekan `bg.subtle`, garis `border.subtle`, teks redup `fg.muted`. Font ikut tema (bukan Inter Tight).
5. **[keputusan saya] Pola default 4-5-4** (sama dengan dbt). Mengganti pola hanya mengubah batas bulan di picker.
6. **Aksesibilitas**: dialog dengan fokus terkurung dan Escape menutup; tiap hari tombol dengan `aria-label` tanggal lengkap dan status terpilih; tombol minggu/bulan/kuartal berlabel; hari nonaktif `disabled`; fokus kembali ke pemicu saat ditutup. Di layar sempit (< 640 px) satu panel bulan dan sidebar menjadi tab atas, tanpa scroll horizontal.
7. `DateRangePicker` lama (input native) dan tesnya dihapus setelah diganti; tombol "Hapus rentang" tetap di filter bar bila rentang diatur.

## Yang diserahkan ke pembangun

Struktur komponen, jumlah berkas, detail animasi, navigasi panah antar-hari (nilai tambah), format teks pemicu ("1 Des 2009 – 9 Des 2011" atau "Seluruh data").

## Belum terbukti pada saat penulisan

Kecocokan mesin dengan `dim_retail_calendar` (dibuktikan oleh tes lintas-cek pada implementasi), tampilan di browser, dan kegunaan di ponsel.
