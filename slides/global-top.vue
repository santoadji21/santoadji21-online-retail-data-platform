<script setup lang="ts">
import { onMounted } from 'vue'
import { useNav } from '@slidev/client'

// ?lang=en atau ?lang=id di URL mengalihkan ke deck bahasa itu, di nomor slide yang sama.
// Dua deck jalan di dua port: en 25174, id 25175. Tanpa tombol, hanya parameter URL.
const DECKS = { en: '25174', id: '25175' } as const
type Lang = keyof typeof DECKS
const { currentPage } = useNav()

onMounted(() => {
  const want = new URLSearchParams(location.search).get('lang')
  if (want !== 'en' && want !== 'id') return
  const here = (Object.keys(DECKS) as Lang[]).find((l) => DECKS[l] === location.port)
  if (!here || here === want) return
  const prefix = location.pathname.startsWith('/presenter') ? '/presenter' : ''
  location.replace(`${location.protocol}//${location.hostname}:${DECKS[want]}${prefix}/${currentPage.value}`)
})
</script>

<template>
  <span hidden />
</template>
