<script setup>
import { ref } from 'vue'
import { put } from '../../../api.js'
import Dialog from '../../../components/Dialog.vue'
import { notify } from '../../../store.js'

defineProps({ courts: { type: Array, required: true } })
const emit = defineEmits(['changed'])
const editing = ref(null)
const busy = ref(false)
const error = ref('')
async function save() {
  busy.value = true
  error.value = ''
  const { id, name, sports, active } = editing.value
  try {
    await put(`/admin/courts/${id}`, { name, sports, active })
    notify('Data lapangan disimpan.')
    editing.value = null
    emit('changed')
  } catch (err) { error.value = err.message } finally { busy.value = false }
}
</script>

<template>
  <section class="card">
    <h2 class="card-title">Lapangan</h2>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>Nama</th><th>Olahraga</th><th>Status</th><th /></tr></thead>
        <tbody><tr v-for="c in courts" :key="c.id">
          <td><b>{{ c.name }}</b></td><td>{{ c.sports }}</td><td><span class="badge" :class="{ ok: c.active }">{{ c.active ? 'Aktif' : 'Nonaktif' }}</span></td>
          <td class="actions"><button class="btn small" type="button" @click="editing = { ...c }; error = ''">Ubah</button></td>
        </tr></tbody>
      </table>
    </div>
  </section>
  <Dialog v-if="editing" title="Ubah lapangan" confirm="Simpan" :busy="busy" :error="error" @confirm="save" @close="editing = null">
    <label class="field">Nama<input v-model="editing.name" maxlength="60" required /></label>
    <label class="field">Olahraga<input v-model="editing.sports" maxlength="100" /></label>
    <label class="choice"><input v-model="editing.active" type="checkbox" /> Lapangan aktif dan bisa dipesan</label>
  </Dialog>
</template>
