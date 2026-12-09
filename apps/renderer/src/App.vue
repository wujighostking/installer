<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="app-layout">
    <header class="app-header">
      <RouterLink class="nav-link" to="/">
        已安装应用
      </RouterLink>
      <RouterLink class="nav-link" to="/setting">
        设置
      </RouterLink>
    </header>
    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.app-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.app-header {
  display: flex;
  gap: 20px;
  align-items: center;
  height: 56px;
  padding: 0 24px;
  border-bottom: 1px solid var(--el-border-color);
}

.nav-link {
  color: var(--el-text-color-regular);
  font-size: 15px;
  text-decoration: none;
}

.nav-link.router-link-active {
  color: var(--el-color-primary);
  font-weight: 600;
}

.app-main {
  flex: 1;
  overflow: auto;
  padding: 24px;
}
</style>
