# Catatan data dan batasan (glosarium konektor retail-bi)

Baca ini sebelum menjawab. Semua angka berasal dari API BI yang sama dengan dashboard.

## Mata uang dan rentang data
- Semua uang dalam GBP (£), mata uang sumber dataset UCI Online Retail II. Tidak ada konversi kurs.
- Data hanya mencakup 2009-12-01 sampai 2011-12-09. Periode di tepi rentang bersifat parsial
  (minggu atau bulan yang belum penuh); sebut penandanya, jangan disembunyikan.
- Kalender retail mengikuti tahun retail NRF 4-5-4: TR 2009, TR 2010, dan TR 2011. Jangan campur
  dengan tahun fiskal berbasis bulan.

## Prakiraan, RFM, dan filter
- Prakiraan sisa tahun hanya punya satu tahun basis (TR 2010). Itu perkiraan dengan pita lebar,
  bukan janji atau target.
- Segmen RFM bersifat statis dan tidak terpengaruh filter tanggal atau negara.
- `countrySummary` mengabaikan filter `countries`; tool berbasis countrySummary membaca semua negara lalu
  menyaring sendiri; `get_country_profile` memakai filter negara pada KPI, tren, dan produk.
- Mart keranjang (`get_basket_pairs`, `get_product_companions`) juga mengabaikan filter `countries`.
- Negara dengan kurang dari 10 pelanggan dianggap tipis: angkanya rapuh, sebut penandanya.

## Pelanggan baru, returning, dan negara pelanggan
- Pelanggan baru = pelanggan yang order pertamanya jatuh di periode itu; returning = pelanggan yang sudah
  pernah membeli sebelum periode itu dan membeli lagi di periode itu (`get_new_customers`).
- Negara pelanggan = negara transaksi pertama pelanggan. Pelanggan yang membeli di dua negara dihitung di
  tepat satu negara, tidak ganda.
- Tidak ada baris untuk periode atau negara tanpa pelanggan baru maupun returning: baris yang tidak ada
  berarti 0, bukan data hilang.
- `customers` per negara di `get_top_countries`/`list_countries` menghitung pelanggan yang bertransaksi di negara itu
  dalam jendela, sedangkan `get_country_retention` memakai negara transaksi pertama; seluruh data: France 93 vs 91,
  Spain 38 vs 36. Keduanya benar, definisinya berbeda.
- "Unspecified" adalah negara semu dari data sumber, bukan negara nyata.
- 2009-12 mencakup pelanggan yang pertama terlihat pada hari pertama data (2009-12-01); mereka bisa saja
  sudah pelanggan lama sebelum data dimulai, jadi "baru" di bulan itu terlalu tinggi.
- Returning tidak dapat dijumlahkan antar baris atau antar grain (returning kuartal adalah hitungan
  pelanggan unik di kuartal, bukan jumlah returning bulanan).

## Periode kalender dan perbandingan
- Periode kalender (`compare_periods`) adalah dua jendela tanggal yang dipilih pemanggil; bukan
  tahun retail. Produk yang hanya ada di satu jendela punya rank kosong dan persen perubahan kosong
  bila nilai A = 0. Urutan diff, pct, dan rank_change memakai perubahan absolut.
- `bulkDriven` pada produk: satu invoice menyumbang >= 50% dari total unit produk itu. Revenue produk
  semacam itu bergantung pada satu pesanan besar; baca bersama jumlah order, bukan sebagai tren.

## Retensi dan penolakan
- Retensi statis (`get_country_retention`): rasio pelanggan berulang dan segmen RFM per negara dari
  potret RFM global, tidak terpengaruh filter tanggal; sensor kanan berlaku (pelanggan terbaru belum
  sempat membeli ulang).
- Penolakan per alasan (`get_rejects_by_reason`): rincian hanya ada untuk run yang merekamnya. Run lama
  tanpa rincian ditandai "belum direkam". Satu run tanpa penolakan tampak sama dengan "belum direkam".

## Churn dan klaster pelanggan
- Churn (`get_churn_overview`): tidak ada pesanan dalam 90 hari sesudah tanggal potret. Pita LOW/MEDIUM/HIGH
  berasal dari probabilitas model; itu perkiraan, bukan kepastian per pelanggan. Metrik (AUC, presisi,
  recall) diukur pada potret uji yang lebih akhir dari data latih; data hanya sekitar 2 tahun dan tersensor
  di kanan, dan churn sesudah Oktober tinggi karena musim Natal.
- Klaster pelanggan (`get_customer_clusters`): K-Means dengan k dipilih silhouette. Label klaster berasal dari
  aturan atas rata-rata klaster, bukan temuan model. Klaster negara (K-Means di browser) tetap tidak tersedia.

## Yang tidak tersedia lewat konektor ini
- Klaster negara K-Means (dihitung di browser, bukan di mart) dan insight negara.
- Data tingkat pelanggan atau baris: tidak ada Customer ID, hanya angka agregat.

## Cara menjawab
- Sebut asal data: rentang tanggal, penanda parsial, dan mata uang GBP.
- Bila tool tidak mengembalikan data, katakan tidak tahu; jangan menebak.
