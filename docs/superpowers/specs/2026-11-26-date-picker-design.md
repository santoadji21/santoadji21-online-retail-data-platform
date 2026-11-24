# Date picker kalender retail (desain pemilik "Retail Date Picker Minimal") — Desain

Status: **dibangun** (disetujui pemilik untuk diimplementasikan; "implementasi dulu ini date pickernya"). Sumber desain: proyek Claude Design `5f95206a-d0da-4d8f-b095-bcf811a5dc21`, berkas `Retail Date Picker Minimal.dc.html` + `retailCalendar.js` (+ `retailCalendar.tests.js`); salinan referensi ada di `docs/design/date-picker/`. Keputusan bertanda **[keputusan saya]** dibuat tanpa jawaban pemilik per butir dan bisa dikoreksi.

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

## Perubahan selama pembangunan

- **Chip tahun fiskal** = navigasi dan pilihan lengkap bila tidak ada jangkar; bila ada jangkar, menyelesaikan hull rentang.
- **Jangkar berupa unit** (minggu/bulan/kuartal/tahun) sudah merupakan pilihan lengkap (Terapkan aktif); jangkar satu hari butuh klik kedua.
- Kartu kuartal/bulan di luar data dinonaktifkan.
- Label **"TR/RY"** (Tahun Retail/Retail Year) menggantikan "TF/FY" supaya tidak tertukar dengan fiscal year April di `dim_date`.
- Token semantik baru `accent.contrast` (teks di atas `accent.solid`) karena `accent.fg` tidak terbaca di sana.
- Popover hanya dirender saat terbuka (tanpa animasi buka-tutup) karena jsdom.
- Roving tabindex dan navigasi panah; `aria-pressed` berasal dari pilihan terkomit, bukan hover.
- Pola dan mode minggu kembali ke bawaan setiap kali popover dibuka.
- Sorotan rentang memakai `accent.subtle` mengikuti desain: kontras non-teks rendah dan belum ada penanda non-warna.
- Mesin menolak tahun < 100.
- **Menu tahun kustom** (`datepicker/YearMenu.tsx`) menggantikan `<select>` bawaan: listbox bertoken tema ala menu Negara/RFM (select-only combobox; panah/Home/End, Enter/Spasi, Esc menutup menu saja, klik luar, `prefers-reduced-motion`).
- **Pola "Kalender"** (opsi pertama; bawaan tetap 4-5-4): tanpa pola ritel. Bulan = tanggal 1 sampai akhir bulan, tahun = 1 Jan-31 Des, minggu tetap Minggu-Sabtu hanya untuk grid. Kolom nomor minggu dan label TR disembunyikan (tahun diberi label 2010; ringkasan "2010: 365 hari"); hari di luar bulan dikosongkan; mode "Per minggu" memotong minggu ke bulan. Logika murni di `retailCalendar.ts` (`gregorianYear`, `gregorianMonthAt`, `daysInMonth`, `clipToBounds`, dll.) dengan tes termasuk Feb 2012 (29 hari). Indeks bulan memakai penyandian sama (`tahun*12+bulan0`); berpindah ke/dari Kalender mencari ulang bulan dari pertengahan bulan panel kiri.
- Panel dirapatkan (padding sidebar, tombol sidebar 32 px di desktop, jarak header/footer); 390 px tetap satu panel tanpa gulir horizontal.
- Mesin dilintas-cek dengan `dim_retail_calendar` untuk 36 periode 2009-2011; FY2012 (53 minggu) hanya terhadap batas dari pemilik karena dim berakhir 2012-01-28.

## Belum terbukti dan terbuka

Kotak tanggal di footer yang sempat membungkus ke dua baris pada 390 px sudah diperbaiki (diperiksa di browser: satu baris, 72×36 px). Kegunaan di ponsel selain itu, kontras sorotan rentang, dan FY2012 terhadap `dim_retail_calendar` belum dibuktikan.

## Belum terbukti pada saat penulisan (arsip)

Kecocokan mesin dengan `dim_retail_calendar` (dibuktikan oleh tes lintas-cek pada implementasi), tampilan di browser, dan kegunaan di ponsel.
