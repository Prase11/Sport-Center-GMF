<script setup>
import { monthYear, shiftMonth } from '../format.js'
const month = defineModel({ type: String, required: true })
</script>

<template>
  <div class="row">
    <button class="btn small" type="button" aria-label="Bulan sebelumnya" @click="month = shiftMonth(month, -1)">‹</button>
    <strong class="label">{{ monthYear(month) }}</strong>
    <button class="btn small" type="button" aria-label="Bulan berikutnya" @click="month = shiftMonth(month, 1)">›</button>
  </div>
</template>

<style scoped>.label { min-width: 130px; text-align: center; font-weight: 600; }</style>
