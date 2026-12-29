<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../../api.js'
import { addDays, countdown, dayChip, dayMonth, hour, hours, lastDay, longDate, longDateTime, mondayOf, monthName, shortDate, sportsOf, wibDate } from '../../format.js'
import { notify, store, syncClock } from '../../store.js'

const route = useRoute()
const router = useRouter()
const today = wibDate(store.now)
const settings = computed(() => store.me.settings)

const date = ref(store.draft?.date ?? today)
const week = ref(null)
const summary = ref(null)
const moving = ref(null) // booking lama saat pindah jadwal
const picked = ref(store.draft?.hours.length ? { courtId: store.draft.courtId, hours: [...store.draft.hours] } : null)
const error = ref('')
const sport = ref(store.draft?.sport ?? '')

const monday = computed(() => mondayOf(date.value))
const day = computed(() => week.value?.days.find((d) => d.date === date.value))
const month = computed(() => date.value.slice(0, 7))
const courts = computed(() => week.value?.courts ?? [])
const left = computed(() => (summary.value ? summary.value.quota.allocated - summary.value.quota.consumed : 0))

async function load() {
  const from = monday.value
  const wanted = month.value
  try {
    const [cal, sum] = await Promise.all([
      api(`/calendar?from=${from}&to=${addDays(from, 6)}`), api(`/my/summary?month=${wanted}`)])
    if (from !== monday.value || wanted !== month.value) return // pengguna sudah pindah tanggal
    syncClock(cal.serverNow)
    week.value = cal
    summary.value = sum
    error.value = ''
    dropLostSelection()
  } catch (err) { error.value = err.message }
}

const canPick = (slot) => slot.state === 'available' || Boolean(moving.value && slot.mine)
const slotOf = (courtId, h) => day.value?.courts.find((c) => c.courtId === courtId)?.slots.find((s) => s.hour === h)
function dropLostSelection() {
  if (!picked.value || !day.value) return
  if (picked.value.hours.some((h) => { const s = slotOf(picked.value.courtId, h); return !s || !canPick(s) })) {
    picked.value = null
    notify('Slot pilihanmu baru saja diambil. Pilih slot lain.', 'error')
  }
}

function pick(courtId, slot) {
  if (!canPick(slot)) return
  const h = slot.hour
  const cur = picked.value?.courtId === courtId ? picked.value.hours : []
  if (cur.includes(h)) {
    // Melepas jam di tengah akan memutus urutan, jadi hanya ujung yang dilepas.
    const rest = h === cur[0] ? cur.slice(1) : cur.slice(0, cur.indexOf(h))
    picked.value = rest.length ? { courtId, hours: rest } : null
  } else if (cur.length && cur.length < settings.value.maxSlots && (h === cur[0] - 1 || h === cur.at(-1) + 1)) {
    picked.value = { courtId, hours: [...cur, h].sort((a, b) => a - b) }
  } else picked.value = { courtId, hours: [h] }
}

// Jam yang sudah selesai dilipat supaya slot yang masih bisa dipesan langsung terlihat. Jam yang sedang berjalan tetap tampil.
const showPast = ref(false)
const ended = (h) => new Date(`${date.value}T00:00:00+07:00`).getTime() + (h + 1) * 3600_000 <= store.now
const endedCount = computed(() => day.value?.courts[0]?.slots.filter((s) => ended(s.hour)).length ?? 0)

const isPicked = (courtId, h) => picked.value?.courtId === courtId && picked.value.hours.includes(h)
const label = (courtId, slot) => {
  if (isPicked(courtId, slot.hour)) return 'Dipilih'
  if (slot.mine) return 'Booking saya'
  return { available: 'Tersedia', booked: 'Terisi', past: 'Lewat', not_open: 'Belum dibuka' }[slot.state] ?? slot.label
}

const blocker = computed(() => {
  const s = summary.value
  if (!s || moving.value) return null
  if (s.frozen) return `Hak booking Anda dibekukan untuk ${monthName(month.value)} karena No-Show. Alasannya ada di Booking Saya.`
  if (s.usedBooking) return `Jatah ${monthName(month.value)} sudah dipakai untuk booking ${s.usedBooking.code}. Lihat pilihannya di Booking Saya.`
  if (left.value <= 0) return `Kuota dinas ${store.me.department} untuk ${monthName(month.value)} sudah habis, jadi belum bisa booking walaupun slot masih kosong.`
  return null
})
const opensIn = computed(() => (day.value && !day.value.open ? new Date(day.value.opensAt).getTime() - store.now : 0))
watch(opensIn, (now, before) => { if (before > 0 && now <= 0) load() })

const windowInfo = computed(() => {
  if (!day.value) return { range: '–', text: '' }
  const start = settings.value.window2StartDay
  const name = dayMonth(`${month.value}-01`).split(' ')[1]
  const n = day.value.window
  const range = n === 1 ? `1–${start - 1} ${name}` : `${start}–${lastDay(month.value)} ${name}`
  const at = day.value.opensAt
  return { range, text: opensIn.value > 0 ? `Window ${n} dibuka ${dayMonth(wibDate(at))}` : `Window ${n} dibuka` }
})

function selectDate(d) {
  if (d === date.value) return
  picked.value = null
  date.value = d
}
function shiftWeek(n) {
  const target = addDays(monday.value, n * 7)
  selectDate(target < today ? today : target)
}
watch([monday, month], load)

const court = computed(() => courts.value.find((c) => c.id === picked.value?.courtId))
const sports = computed(() => sportsOf(court.value?.sports))
const chosenSport = computed(() => (sports.value.length === 1 ? sports.value[0] : sports.value.includes(sport.value) ? sport.value : ''))
function next() {
  store.draft = {
    ...picked.value, date: date.value, court: court.value.name, sport: chosenSport.value,
    quota: summary.value.quota, department: store.me.department,
    moving: moving.value && { id: moving.value.id, code: moving.value.code, slots: moving.value.end_hour - moving.value.start_hour },
  }
  router.push('/booking/konfirmasi')
}
function stopMoving() {
  moving.value = null
  picked.value = null
  store.draft = null
  router.replace('/booking')
}

let timer
onMounted(async () => {
  store.draft = null
  if (route.query.pindah) {
    try {
      const b = await api(`/my/bookings/${route.query.pindah}`)
      if (b.status === 'confirmed' && store.now <= new Date(b.cancel_until).getTime()) {
        moving.value = b
        sport.value ||= b.sport
        if (!picked.value) date.value = b.date
      } else notify('Booking ini sudah tidak bisa dipindah.', 'error')
    } catch (err) { notify(err.message, 'error') }
  }
  await load()
  timer = setInterval(() => { if (!document.hidden) load() }, 10_000)
})
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="row">
    <RouterLink class="btn primary" to="/booking" aria-current="page">Jadwal</RouterLink>
    <RouterLink class="btn" to="/booking/saya">Booking Saya</RouterLink>
  </div>

  <section class="card">
    <h2 class="card-title">Info booking</h2>
    <div class="info">
      <div class="info-item" style="--tone: #006298; --tone-soft: #e0eef5">
        <span class="dot" /><div><strong>{{ summary ? (summary.usedBooking || summary.frozen ? 0 : 1) : '–' }} kali</strong><small>Jatah {{ monthName(month) }}</small></div>
      </div>
      <div class="info-item" style="--tone: #00a5bd; --tone-soft: #ddf7fb">
        <span class="dot" /><div><strong>{{ summary ? `${left} / ${summary.quota.allocated}` : '–' }}</strong>
          <small>{{ summary && !summary.quota.locked ? 'Perkiraan kuota' : 'Sisa kuota' }} dinas {{ store.me.department }}</small></div>
      </div>
      <div class="info-item" style="--tone: #28a55f; --tone-soft: #e3f5ea">
        <span class="dot" /><div><strong>{{ windowInfo.range }}</strong><small>{{ windowInfo.text }}</small></div>
      </div>
      <div class="info-item" style="--tone: #b5651d; --tone-soft: #fff1e3">
        <span class="dot" /><div><strong>{{ settings.maxSlots }} jam</strong><small>Maksimal per booking</small></div>
      </div>
    </div>
  </section>

  <div v-if="moving" class="alert row between">
    <span>Memindahkan <b>{{ moving.code }}</b> ({{ shortDate(moving.date) }}, {{ hours(moving.start_hour, moving.end_hour) }}). Booking lama tetap berlaku sampai jadwal baru dikonfirmasi.</span>
    <button class="btn small" type="button" @click="stopMoving">Batal pindah</button>
  </div>
  <div v-if="blocker" class="alert warn">{{ blocker }}</div>
  <div v-if="error" class="alert bad" role="alert">{{ error }}</div>

  <div class="split">
    <section class="card grow calendar">
      <h2 class="card-title">Jadwal lapangan · {{ longDate(date) }}</h2>
      <div class="chips">
        <button class="chip" type="button" aria-label="Minggu sebelumnya" :disabled="monday <= today" @click="shiftWeek(-1)">‹</button>
        <button v-for="i in 7" :key="i" type="button" class="chip" :disabled="addDays(monday, i - 1) < today"
          :class="{ active: addDays(monday, i - 1) === date, closed: week?.days[i - 1] && !week.days[i - 1].open }"
          :aria-pressed="addDays(monday, i - 1) === date" @click="selectDate(addDays(monday, i - 1))">{{ dayChip(addDays(monday, i - 1)) }}</button>
        <button class="chip" type="button" aria-label="Minggu berikutnya" @click="shiftWeek(1)">›</button>
      </div>
      <div v-if="opensIn > 0" class="war" aria-live="off">
        <span>Window {{ day.window }} dibuka {{ longDateTime(day.opensAt) }} WIB</span>
        <strong>{{ countdown(opensIn) }}</strong>
      </div>
      <div v-if="day" class="grid" :style="{ '--courts': courts.length }">
        <div class="time">Jam</div>
        <div v-for="c in courts" :key="c.id" class="head">{{ c.name.startsWith('Multi') ? c.name : c.short_name }}</div>
        <button v-if="endedCount" type="button" class="past-toggle" :aria-expanded="showPast" @click="showPast = !showPast">
          {{ showPast ? 'Sembunyikan' : 'Tampilkan' }} {{ endedCount }} jam yang sudah lewat</button>
        <template v-for="(first, i) in day.courts[0]?.slots" :key="i">
          <template v-if="showPast || !ended(first.hour)">
          <div class="time">{{ hour(first.hour) }}</div>
          <button v-for="c in day.courts" :key="c.courtId" type="button" class="slot"
            :class="[c.slots[i].state, { taken: c.slots[i].booker, mine: c.slots[i].mine, selected: isPicked(c.courtId, c.slots[i].hour) }]"
            :disabled="!canPick(c.slots[i]) || Boolean(blocker)" :aria-pressed="isPicked(c.courtId, c.slots[i].hour)"
            :aria-label="`${courts.find((x) => x.id === c.courtId)?.name} ${hour(c.slots[i].hour)} ${label(c.courtId, c.slots[i])}${c.slots[i].booker ? `, ${c.slots[i].booker} ${c.slots[i].nik} ${c.slots[i].department} ${c.slots[i].sport}` : ''}`"
            @click="pick(c.courtId, c.slots[i])">
            <template v-if="c.slots[i].booker && !isPicked(c.courtId, c.slots[i].hour)">
              <b>{{ c.slots[i].booker }}</b><span>{{ c.slots[i].nik }} · {{ c.slots[i].department }}</span><span>{{ c.slots[i].sport }}</span>
            </template>
            <template v-else>{{ label(c.courtId, c.slots[i]) }}</template>
          </button>
          </template>
        </template>
      </div>
      <p v-else-if="!error" class="empty">Memuat jadwal…</p>
    </section>

    <aside class="card choice-card" :class="{ idle: !picked }">
      <h2 class="card-title">Pilihanmu</h2>
      <template v-if="picked && court">
        <p class="brief">{{ court.short_name }} · {{ shortDate(date) }} · {{ hours(picked.hours[0], picked.hours.at(-1) + 1) }}</p>
        <div class="kv"><span>Pemesan</span><b>{{ store.me.name }} - {{ store.me.nik }} - {{ store.me.department }}</b></div>
        <div class="kv"><span>Lapangan</span><b>{{ court.short_name }}</b></div>
        <div class="kv"><span>Tanggal</span><b>{{ shortDate(date) }}</b></div>
        <div class="kv"><span>Jam</span><b>{{ hours(picked.hours[0], picked.hours.at(-1) + 1) }}</b></div>
        <div class="kv"><span>Durasi</span><b>{{ picked.hours.length }} slot</b></div>
        <div class="kv"><span>Olahraga</span><b v-if="sports.length === 1">{{ sports[0] }}</b></div>
        <div v-if="sports.length > 1" class="chips" role="group" aria-label="Pilih olahraga">
          <button v-for="x in sports" :key="x" type="button" class="chip" :class="{ active: x === chosenSport }" :aria-pressed="x === chosenSport" @click="sport = x">{{ x }}</button>
        </div>
      </template>
      <p v-else class="note">Belum ada slot yang dipilih.</p>
      <p class="note">Klik maksimal {{ settings.maxSlots }} slot berurutan. Slot baru terkunci setelah booking dikonfirmasi.</p>
      <button class="btn primary block" type="button" :disabled="!picked || Boolean(blocker) || (sports.length > 1 && !chosenSport)" @click="next">{{ picked && sports.length > 1 && !chosenSport ? 'Pilih olahraga dulu' : 'Lanjut' }}</button>
    </aside>
  </div>
</template>

<style scoped>
.choice-card { width: 270px; }
.calendar { gap: 8px; }
.brief { display: none; font-weight: 600; }
.grid .slot { min-height: 54px; }
.slot.taken b { font-size: 13px; line-height: 16px; font-weight: 600; }
.past-toggle { grid-column: 1 / -1; border: 1px dashed #cfcdd7; border-radius: 4px; background: none; color: var(--brand); font-size: 12px; font-weight: 500; padding: 10px; }
.past-toggle:hover { border-color: var(--brand); }
.war { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: var(--brand-soft); color: #0b4a6e; border-radius: 6px; padding: 10px 14px; font-size: 12px; }
.war strong { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
@media (max-width: 760px) {
  .choice-card { position: sticky; bottom: 0; box-shadow: 0 -4px 18px #21293b26; }
  .choice-card.idle, .choice-card .note, .choice-card .card-title, .choice-card .kv { display: none; }
  .brief { display: block; }
  .slot.taken b { font-size: 12px; line-height: 14px; }
}
</style>
