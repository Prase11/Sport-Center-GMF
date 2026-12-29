<script setup>
import { onMounted, ref } from 'vue'

// Dipasang dengan v-if; memakai <dialog> bawaan browser untuk fokus dan tombol Esc.
defineProps({
  title: { type: String, required: true },
  confirm: { type: String, default: '' },
  cancel: { type: String, default: 'Kembali' },
  busy: Boolean,
  error: { type: String, default: '' },
})
const emit = defineEmits(['close', 'confirm'])
const el = ref()
onMounted(() => el.value.showModal())
</script>

<template>
  <dialog ref="el" class="dialog" :aria-label="title" @close="emit('close')" @cancel="busy && $event.preventDefault()">
    <form @submit.prevent="!busy && emit('confirm')">
      <h2>{{ title }}</h2>
      <slot />
      <div v-if="error" class="alert bad" role="alert">{{ error }}</div>
      <div class="row">
        <button class="btn" type="button" :disabled="busy" @click="el.close()">{{ cancel }}</button>
        <button v-if="confirm" class="btn primary" type="submit" :disabled="busy">{{ busy ? 'Memproses…' : confirm }}</button>
      </div>
    </form>
  </dialog>
</template>
