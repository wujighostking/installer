<script setup lang="ts">
import type { AppInfo } from '@installer/shared'
import { storeToRefs } from 'pinia'
import { onMounted, ref } from 'vue'
import { useCounterStore } from '../stores/counter'

const appInfo = ref<AppInfo | null>(null)
const pong = ref('')

const counter = useCounterStore()
const { count, double } = storeToRefs(counter)

onMounted(async () => {
  appInfo.value = await window.api.getAppInfo()
  pong.value = await window.api.ping()
})
</script>

<template>
  <div class="app">
    <h1>Vue 3 + Electron + Turborepo</h1>

    <section class="card">
      <h2>应用信息（IPC）</h2>
      <p>名称：{{ appInfo?.name }}</p>
      <p>版本：{{ appInfo?.version }}</p>
      <p>平台：{{ appInfo?.platform }} / {{ appInfo?.arch }}</p>
      <p>ping：{{ pong }}</p>
    </section>

    <section class="card">
      <h2>Pinia 状态</h2>
      <p>count: {{ count }}，double: {{ double }}</p>
      <button @click="counter.increment">
        +1
      </button>
    </section>
  </div>
</template>

<style scoped>
.app {
  max-width: 720px;
  margin: 0 auto;
  padding: 32px 16px;
}

.card {
  margin-top: 20px;
  padding: 16px 20px;
  border: 1px solid #e2e2e2;
  border-radius: 10px;
}
</style>
