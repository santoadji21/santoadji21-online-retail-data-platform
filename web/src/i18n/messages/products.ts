import { defineMessages } from '../core'

export const messages = defineMessages({
  id: {
    empty: 'Belum ada data produk untuk periode ini',
    shareOfRevenue: '{pct} dari revenue',
    together: 'Sering dibeli bersama',
    togetherEmpty: 'Belum cukup pembelian bersama untuk produk ini pada rentang ini.',
    togetherItem: '{orders} pesanan bersama, confidence {pct}',
    togetherToggle: 'Tampilkan produk yang sering dibeli bersama {name}',
    serviceNote: 'Kode ongkir/biaya/voucher disembunyikan dari daftar produk',
  },
  en: {
    empty: 'No product data for this period yet',
    shareOfRevenue: '{pct} of revenue',
    together: 'Often bought together',
    togetherEmpty: 'Not enough co-purchases for this product in this range.',
    togetherItem: '{orders} orders together, confidence {pct}',
    togetherToggle: 'Show products often bought together with {name}',
    serviceNote: 'Shipping/fee/voucher codes are hidden from the product list',
  },
})
