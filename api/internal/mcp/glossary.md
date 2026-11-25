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

## Yang tidak tersedia lewat konektor ini
- Klaster negara K-Means (dihitung di browser, bukan di mart).
- Segmen RFM per negara (skor RFM bersifat global).
- Data tingkat pelanggan atau baris: tidak ada Customer ID, hanya angka agregat.

## Cara menjawab
- Sebut asal data: rentang tanggal, penanda parsial, dan mata uang GBP.
- Bila tool tidak mengembalikan data, katakan tidak tahu; jangan menebak.
