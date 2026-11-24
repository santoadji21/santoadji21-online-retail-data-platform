import { defineMessages } from '../core'

export const messages = defineMessages({
  id: {
    loading: 'Memuat peta…',
    error: 'Peta gagal dimuat',
    groupLabel: 'Peta heksagon revenue per negara',
    svgLabel: 'Revenue per negara',
    cellTitle: '{name} · {value}',
    low: 'Rendah',
    high: 'Tinggi, revenue per negara',
    rankingLabel: '8 negara dengan revenue tertinggi',
  },
  en: {
    loading: 'Loading map…',
    error: 'Failed to load the map',
    groupLabel: 'Hexagon map of revenue by country',
    svgLabel: 'Revenue by country',
    cellTitle: '{name} · {value}',
    low: 'Low',
    high: 'High, revenue by country',
    rankingLabel: 'Top 8 countries by revenue',
  },
})
