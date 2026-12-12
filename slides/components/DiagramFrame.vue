<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

// Diagram interaktif dalam slide, dengan tombol untuk membukanya selebar layar (modal). Esc atau klik latar menutup.
const props = withDefaults(defineProps<{ src: string; height?: number; scale?: number; lang?: 'id' | 'en' }>(), { height: 400, scale: 0.6, lang: 'id' })
const label = props.lang === 'en' ? { open: 'Fullscreen ⤢', close: 'Close ✕ (Esc)' } : { open: 'Layar penuh ⤢', close: 'Tutup ✕ (Esc)' }
const open = ref(false)
const onKey = (e: KeyboardEvent) => {
  if (open.value && e.key === 'Escape') {
    e.stopPropagation()
    open.value = false
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div class="relative overflow-hidden rounded border" :style="{ height: props.height + 'px' }">
    <iframe :src="props.src" :style="{ width: (100 / props.scale).toFixed(2) + '%', height: Math.round(props.height / props.scale) + 'px', transform: 'scale(' + props.scale + ')', transformOrigin: 'top left', border: 0 }" />
    <button class="df-btn" type="button" @click="open = true">{{ label.open }}</button>
  </div>
  <Teleport to="body">
    <div v-if="open" class="df-modal" role="dialog" aria-modal="true" @click.self="open = false">
      <button class="df-close" type="button" @click="open = false">{{ label.close }}</button>
      <iframe :src="props.src" class="df-full" />
    </div>
  </Teleport>
</template>

<style scoped>
.df-btn, .df-close {
  position: absolute; z-index: 2; top: 8px; left: 8px; padding: 4px 12px; border-radius: 999px; border: 0; cursor: pointer;
  background: #bd93f9; color: #282a36; font-weight: 600; font-size: 12px;
}
.df-modal { position: fixed; inset: 0; z-index: 9999; background: rgba(20, 21, 28, 0.92); padding: 3vh 3vw; }
.df-close { position: fixed; top: 1.2vh; left: auto; right: 1.5vw; }
.df-full { width: 100%; height: 100%; border: 0; border-radius: 12px; background: #0b0f1a; }
</style>
