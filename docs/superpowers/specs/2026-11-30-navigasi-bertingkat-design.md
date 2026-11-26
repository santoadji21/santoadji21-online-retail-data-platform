# Navigasi bertingkat (kerangka)

Navbar atas hanya memuat lima item dan akan membengkak bila halaman Produk, Pelanggan, Kalender, dan Katalog Data ditambah (9 item).
Rancangan ini mengganti satu baris datar dengan **kelompok menu di navbar** dan **tab di dalam kelompok**. Disetujui pemilik
dalam percakapan (2026-11-30); irisan ini hanya kerangkanya, tanpa halaman baru.

## Struktur
| Navbar | Tab | Rute (tidak berubah) |
|---|---|---|
| Dashboard | Overview, Analytics | `/`, `/analytics` |
| Jelajahi | Negara (nanti Produk, Pelanggan) | `/countries` |
| Data | Pipeline & DQ (nanti Katalog Data, Kalender) | `/pipeline` |
| Docs | tanpa tab (punya sidebar sendiri) | `/docs/*` |

## Keputusan
- Tiap tab tetap **rute sendiri**: tautan lama, query string filter, halaman yang dimuat malas, dan tes yang ada tidak berubah.
  Overview dan Analytics sengaja dua tab, bukan satu halaman: filter negara berlaku di Overview tetapi diabaikan di keranjang belanja.
- Item navbar menuju tab pertama kelompok, membawa query string filter (kecuali Docs). Aktif bila rute saat ini milik kelompok itu.
- Bilah tab tampil di atas isi halaman hanya bila kelompok punya >= 2 tab (kelompok satu-tab tidak menampilkan satu tab tunggal).
- Satu sumber kebenaran: `web/src/app/nav.ts` (kelompok, tab, pencocokan rute). Menambah halaman = menambah satu entri di sana.
- Tanpa sidebar kiri: mengambil lebar grafik dan bilah filter Overview.

## Bukan tujuan
Halaman Produk, Pelanggan, Kalender, Katalog Data; klaster dan churn (irisan berikutnya, tiap irisan punya rancangan sendiri).

## Bukti
Tes navigasi (urutan, aria-current, query string filter, bilah tab) lulus, typecheck bersih, dicek di browser (desktop, 390 px, gelap/terang).
