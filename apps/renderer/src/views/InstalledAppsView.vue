<script setup lang="ts">
import type { InstalledApp } from '@installer/shared'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onMounted, ref } from 'vue'

const loading = ref(false)
const exporting = ref(false)
const importing = ref(false)
const error = ref('')
const keyword = ref('')
const apps = ref<InstalledApp[]>([])
const selectedApps = ref<InstalledApp[]>([])
const tableRef = ref<{
  clearSelection: () => void
  toggleAllSelection: () => void
}>()

const filteredApps = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw)
    return apps.value
  return apps.value.filter((app) => {
    return [
      app.name,
      app.id,
      app.version,
      app.path,
    ]
      .some(value => value.toLowerCase().includes(kw))
  })
})

async function scan(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await window.api.scanInstalledApps()
    if (result.success) {
      apps.value = result.data
      await selectAllRows()
    }
    else {
      error.value = result.error
    }
  }
  catch (e) {
    error.value = e instanceof Error
      ? e.message
      : String(e)
  }
  finally {
    loading.value = false
  }
}

function handleSelectionChange(selection: InstalledApp[]): void {
  selectedApps.value = selection
}

async function selectAllRows(): Promise<void> {
  await nextTick()
  tableRef.value?.clearSelection()
  tableRef.value?.toggleAllSelection()
}

async function exportApps(): Promise<void> {
  if (selectedApps.value.length === 0) {
    ElMessage.warning('请先勾选要导出的应用')
    return
  }
  exporting.value = true
  try {
    const result = await window.api.exportInstalledApps(selectedApps.value)
    if (result.success) {
      if (result.data.exported)
        ElMessage.success(`已导出：${result.data.filePath}`)
      else
        ElMessage.info('已取消导出')
    }
    else {
      ElMessage.error(result.error)
    }
  }
  catch (e) {
    ElMessage.error(e instanceof Error
      ? e.message
      : String(e))
  }
  finally {
    exporting.value = false
  }
}

async function importApps(): Promise<void> {
  importing.value = true
  try {
    const importResult = await window.api.importInstalledApps()
    if (!importResult.success) {
      ElMessage.error(importResult.error)
      return
    }
    if (!importResult.data.imported) {
      ElMessage.info('已取消导入')
      return
    }

    const imported = importResult.data.apps
    apps.value = imported
    await selectAllRows()
    ElMessage.success(`已导入 ${imported.length} 个应用：${importResult.data.filePath}`)

    const downloadable = imported.filter(app => app.downloadUrl)
    if (downloadable.length === 0) {
      ElMessage.warning('导入的应用中没有可用的下载地址')
      return
    }

    const dlResult = await window.api.downloadInstallers(imported)
    if (!dlResult.success) {
      ElMessage.error(dlResult.error)
      return
    }
    if (dlResult.data.canceled) {
      ElMessage.info('已取消下载')
      return
    }

    const data = dlResult.data
    if (data.failed.length > 0) {
      ElMessage.warning(`下载完成：成功 ${data.succeeded}/${data.total} 个，失败 ${data.failed.length} 个`)
      console.warn('下载失败项：', data.failed)
    }
    else {
      ElMessage.success(`已下载 ${data.succeeded} 个安装包到 ${data.directory}`)
    }
  }
  catch (e) {
    ElMessage.error(e instanceof Error
      ? e.message
      : String(e))
  }
  finally {
    importing.value = false
  }
}

onMounted(() => {
  scan()
})
</script>

<template>
  <div class="installed-apps">
    <div class="toolbar">
      <div>
        <h2 class="title">
          已安装应用
        </h2>
        <span class="count">共 {{ filteredApps.length }} 个</span>
      </div>
      <div class="toolbar-actions">
        <el-input
          v-model="keyword"
          placeholder="搜索名称 / 标识 / 版本 / 路径"
          clearable
          class="search"
        />
        <el-button type="primary" :loading="importing" @click="importApps">
          导入并下载
        </el-button>
        <el-button :loading="exporting" @click="exportApps">
          导出应用设置
        </el-button>
        <el-button :loading="loading" @click="scan">
          重新扫描
        </el-button>
      </div>
    </div>

    <el-alert
      v-if="error"
      :title="`扫描失败：${error}`"
      type="error"
      show-icon
      :closable="false"
      class="error"
    />

    <el-table
      ref="tableRef"
      :data="filteredApps"
      border
      stripe
      :empty-text="loading ? '正在扫描本机已安装应用…' : '未扫描到应用'"
      class="table"
      @selection-change="handleSelectionChange"
    >
      <el-table-column type="selection" width="55" align="center" />
      <el-table-column type="index" label="#" width="60" align="center" />
      <el-table-column prop="name" label="名称" min-width="180" show-overflow-tooltip />
      <el-table-column prop="version" label="版本" width="120" show-overflow-tooltip />
      <el-table-column prop="id" label="标识" min-width="200" show-overflow-tooltip />
      <el-table-column prop="path" label="安装路径" min-width="280" show-overflow-tooltip />
    </el-table>
  </div>
</template>

<style scoped>
.installed-apps {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title {
  margin: 0;
}

.count {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.search {
  width: 280px;
}

.error {
  width: 100%;
}

.table {
  width: 100%;
}
</style>
