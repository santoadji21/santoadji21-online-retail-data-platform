export interface CountryRow {
  country: string
  revenue: string
  orders: number
  customers: number
  sharePct: number
  yoyPct: number | null
}

export interface ProductRow {
  stockCode: string
  description: string
  units: number
  revenue: string
  /** Porsi terhadap total revenue seluruh jendela (semua produk), bukan hanya delapan yang tampil. */
  sharePct: number
}

export interface KpiYoyData {
  revenuePct: number | null
  ordersPct: number | null
  customersPct: number | null
  avgOrderValuePct: number | null
}

export interface KpisData {
  revenue: string
  orders: number
  units: number
  customers: number
  avgOrderValue: string | null
  dataFrom: string
  dataTo: string
  isPartial: boolean
  yoy: KpiYoyData
}
