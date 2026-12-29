<script setup>
import { computed, ref, watch } from 'vue'
import { api } from '../../../api.js'
import { STATUS, addDays, dayChip, hour, lastDay, longDate, mondayOf, monthYear, shiftMonth, shortDate, shortName, wibDate } from '../../../format.js'
import { store } from '../../../store.js'

const props = defineProps({ courts: { type: Array, required: true } })
const VIEWS = { day: 'Harian', week: 'Mingguan', month: 'Bulanan' }
const view = ref('day')
const date = ref(wibDate(store.now))
const courtId = ref(props.courts[0].id)
const data = ref(null)
const error = ref('')

const range = computed(() => {
  if (view.value === 'day') return [date.value, date.value]
  if (view.value === 'week') return [mondayOf(date.value), addDays(mondayOf(date.value), 6)]
  const m = date.value.slice(0, 7)
  return [`${m}-01`, `${m}-${lastDay(m)}`]
})
const title = computed(() => ({
  day: longDate(date.value), week: `${shortDate(range.value[0])} – ${shortDate(range.value[1])}`, month: monthYear(date.value.slice(0, 7)),
}[view.value]))

watch(range, async ([from, to]) => {
  try {
    const result = await api(`/calendar?from=${from}&to=${to}`)
    if (from !== range.value[0] || to !== range.value[1]) return
    data.value = result
    error.value = ''
  } catch (err) { error.value = err.message }
}, { immediate: true })

function move(n) {
  if (view.value === 'month') date.value = `${shiftMonth(date.value.slice(0, 7), n)}-01`
  else date.value = addDays(date.value, view.value === 'week' ? n * 7 : n)
}
const ready = computed(() => data.value?.days[0]?.date === range.value[0] && data.value.days.at(-1).date === range.value[1])

// Kolom harian adalah lapangan; kolom mingguan adalah tanggal untuk satu lapangan.
const columns = computed(() => {
  if (!ready.value) return []
  if (view.value === 'day')
    return data.value.days[0].courts.map((c) => ({ key: c.courtId, head: data.value.courts.find((x) => x.id === c.courtId).name, slots: c.slots }))
  return data.value.days.map((d) => ({ key: d.date, head: dayChip(d.date), slots: d.courts.find((c) => c.courtId === courtId.value)?.slots ?? [] }))
})
const text = (s) => {
  if (s.state === 'booked') return `${shortName(s.booker)} · ${s.nik} · ${s.department} · ${s.sport}`
  return { available: 'Kosong', past: '–', not_open: 'Belum dibuka' }[s.state] ?? s.label
}
const hint = (s) => (s.state === 'booked' ? `${s.code} · ${s.booker} · ${s.nik} · ${s.sport} · ${STATUS[s.status][0]}` : undefined)

const weeks = computed(() => {
  if (view.value !== 'month' || !ready.value) return []
  const pad = (new Date(`${range.value[0]}T00:00:00Z`).getUTCDay() + 6) % 7
  return [...Array(pad).fill(null), ...data.value.days.map((d) => {
    const slots = d.courts.filter((c) => c.courtId === courtId.value).flatMap((c) => c.slots)
    const count = (...states) => slots.filter((s) => states.includes(s.state)).length
    return { date: d.date, booked: count('booked'), total: slots.length - count('community', 'blocked'), blocked: count('blocked') }
  })]
})
</script>

<template>
  <section class="card">
    <div class="row between">
      <div class="row">
        <button class="btn small" type="button" aria-label="Sebelumnya" @click="move(-1)">‹</button>
        <button class="btn small" type="button" @click="date = wibDate(store.now)">Hari ini</button>
        <button class="btn small" type="button" aria-label="Berikutnya" @click="move(1)">›</button>
        <h2 class="card-title">{{ title }}</h2>
      </div>
      <div class="row">
        <select v-if="view !== 'day'" v-model="courtId" class="input court" aria-label="Lapangan">
          <option v-for="c in courts.filter((x) => x.active)" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <button v-for="(label, key) in VIEWS" :key="key" type="button" class="chip" :class="{ active: view === key }" :aria-pressed="view === key" @click="view = key">{{ label }}</button>
      </div>
    </div>
    <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
    <div v-if="view !== 'month' && columns.length" class="table-wrap">
      <div class="grid" :class="{ week: view === 'week' }" :style="{ '--courts': columns.length }">
        <div class="time">Jam</div>
        <div v-for="c in columns" :key="c.key" class="head">{{ c.head }}</div>
        <template v-for="(s, i) in columns[0].slots" :key="s.hour">
          <div class="time">{{ hour(s.hour) }}</div>
          <div v-for="c in columns" :key="c.key" class="slot" :class="[c.slots[i].state, { staff: c.slots[i].state === 'booked' }]" :title="hint(c.slots[i])">{{ text(c.slots[i]) }}</div>
        </template>
      </div>
    </div>
    <div v-else-if="weeks.length" class="month">
      <div v-for="d in ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']" :key="d" class="head">{{ d }}</div>
      <template v-for="(d, i) in weeks" :key="i">
        <div v-if="!d" />
        <button v-else type="button" class="cell" @click="date = d.date; view = 'day'">
          <b>{{ Number(d.date.slice(8)) }}</b>
          <span class="bar"><i :style="{ width: `${d.total ? (d.booked / d.total) * 100 : 0}%` }" /></span>
          <small>{{ d.booked }} / {{ d.total }}<template v-if="d.blocked"> · {{ d.blocked }} ditutup</template></small>
        </button>
      </template>
    </div>
    <p v-else-if="!error" class="empty">Memuat jadwal…</p>
  </section>
</template>

<style scoped>
.slot.staff { white-space: normal; }
.court { width: auto; padding: 5px 8px; font-size: 12px; }
.grid.week { min-width: 720px; }
.month { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.month .head { text-align: center; font-size: 11px; font-weight: 600; }
.cell { border: 1px solid var(--line); border-radius: 5px; background: #fff; padding: 8px; display: flex; flex-direction: column; gap: 6px; text-align: left; min-width: 0; }
.cell:hover { border-color: var(--brand-light); }
.cell small { font-size: 10px; color: var(--muted); }
</style>
