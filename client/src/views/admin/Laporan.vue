<script setup>
import { computed, ref, watch } from 'vue'
import { api } from '../../api.js'
import MonthPicker from '../../components/MonthPicker.vue'
import { hour, number, wibDate } from '../../format.js'
import { store } from '../../store.js'

const month = ref(wibDate(store.now).slice(0, 7))
const report = ref(null)
const restrictions = ref([])
const error = ref('')
watch(month, async (wanted) => {
  try {
    const [r, list] = await Promise.all([api(`/staff/report?month=${wanted}`), api('/staff/restrictions')])
    if (wanted !== month.value) return
    report.value = r
    restrictions.value = list
    error.value = ''
  } catch (err) { error.value = err.message }
}, { immediate: true })

const pct = (n) => (n === null ? '–' : `${n}%`)
const peak = computed(() => Math.max(1, ...(report.value?.byHour.map((h) => h.booked) ?? [])))
const frozen = computed(() => restrictions.value.filter((r) => r.month === month.value && r.status === 'active'))
</script>

<template>
  <div class="row between">
    <MonthPicker v-model="month" />
    <a class="btn" :href="`/api/staff/export?month=${month}`" download>Export Excel</a>
  </div>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
  <template v-if="report">
    <div class="stats">
      <div class="card stat"><span class="card-title">Utilisasi</span><strong>{{ pct(report.rates.utilization) }}</strong><span class="note">{{ number(report.bookedSlots) }} dari {{ number(report.quota.capacity) }} slot</span></div>
      <div class="card stat"><span class="card-title">Check-in</span><strong>{{ pct(report.rates.checkIn) }}</strong><span class="note">{{ report.counts.checked_in }} booking dipakai</span></div>
      <div class="card stat"><span class="card-title">Pembatalan</span><strong>{{ pct(report.rates.cancellation) }}</strong><span class="note">{{ report.counts.cancelled_user }} pegawai, {{ report.counts.cancelled_admin }} admin</span></div>
      <div class="card stat"><span class="card-title">No-Show</span><strong>{{ pct(report.rates.noShow) }}</strong><span class="note">{{ report.counts.no_show }} dikonfirmasi, {{ report.counts.review }} diperiksa</span></div>
    </div>
    <div class="two">
      <div class="col">
        <section class="card">
          <h2 class="card-title">Utilisasi per lapangan</h2>
          <div v-for="c in report.byCourt" :key="c.id" class="bar-row wide"><b>{{ c.name }}</b><div class="bar"><i :style="{ width: `${c.rate ?? 0}%` }" /></div><span>{{ c.booked }} / {{ c.capacity }} slot</span></div>
        </section>
        <section class="card">
          <h2 class="card-title">Slot terpesan per jam</h2>
          <div v-for="h in report.byHour" :key="h.hour" class="bar-row"><b>{{ hour(h.hour) }}</b><div class="bar"><i :style="{ width: `${(h.booked / peak) * 100}%` }" /></div><span>{{ h.booked }} slot</span></div>
        </section>
        <section class="card">
          <h2 class="card-title">Pegawai yang dibekukan bulan ini</h2>
          <p v-if="!frozen.length" class="empty">Tidak ada pegawai yang dibekukan.</p>
          <div v-for="r in frozen" :key="r.id" class="kv"><span>{{ r.employee }} · {{ r.department }}</span><b>{{ r.code }}</b></div>
        </section>
      </div>
      <section class="card">
        <h2 class="card-title">Pemakaian per dinas</h2>
        <div v-for="d in report.quota.departments" :key="d.id" class="bar-row"><b>{{ d.code }}</b><div class="bar"><i :style="{ width: `${d.allocated ? (d.consumed / d.allocated) * 100 : 0}%` }" /></div><span>{{ d.consumed }} / {{ d.allocated }}</span></div>
      </section>
    </div>
  </template>
</template>

<style scoped>
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
.col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
@media (max-width: 1000px) { .two { grid-template-columns: 1fr; } }
</style>
