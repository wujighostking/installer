<script setup lang="ts">
import type { DownloadProgress, InstalledApp } from '@installer/shared'
import { ElMessage } from 'element-plus'
import { computed, onMounted, onUnmounted, ref } from 'vue'

const loading = ref(false)
const error = ref('')
const keyword = ref('')
const apps = ref<InstalledApp[]>([])
const downloading = ref<Record<string, DownloadProgress>>({})
const targetDir = ref('')

let unsubscribeProgress: (() => void) | undefined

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

function progressOf(app: InstalledApp): DownloadProgress | undefined {
  return downloading.value[app.id]
}

function isDownloading(app: InstalledApp): boolean {
  const phase = progressOf(app)?.phase
  return phase === 'starting' || phase === 'resolving' || phase === 'downloading'
}

function progressText(app: InstalledApp): string {
  const p = progressOf(app)
  if (!p)
    return ''
  if (p.phase === 'starting' || p.phase === 'resolving')
    return '解析下载源…'
  if (p.phase === 'downloading') {
    if (p.totalBytes) {
      const percent = Math.round((p.receivedBytes || 0) / p.totalBytes * 100)
      return `下载中 ${percent}%`
    }
    return '下载中…'
  }
  return ''
}

async function scan(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const result = await window.api.scanInstalledApps()
    if (result.success) {
      apps.value = result.data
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

async function chooseDir(): Promise<void> {
  const result = await window.api.chooseDirectory()
  if (!result.success) {
    ElMessage.error(result.error)
    return
  }
  targetDir.value = result.data ?? ''
  if (targetDir.value)
    ElMessage.success(`下载目录：${targetDir.value}`)
}

async function download(app: InstalledApp): Promise<void> {
  try {
    const result = await window.api.downloadInstaller({
      app,
      targetDir: targetDir.value || undefined,
    })
    if (result.success) {
      if (result.data.downloaded) {
        ElMessage.success(`安装包已保存：${result.data.filePath}`)
      }
      else {
        ElMessage.warning(result.data.message || '未找到可下载的安装包')
      }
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
    // 下载结束（成功 / 失败）后清除状态，按钮恢复原样
    const next = { ...downloading.value }
    delete next[app.id]
    downloading.value = next
  }
}

onMounted(() => {
  unsubscribeProgress = window.api.onDownloadProgress((progress) => {
    const next = { ...downloading.value }
    // 结束阶段直接清除，让按钮与进度文本立即恢复原状态
    if (progress.phase === 'done' || progress.phase === 'error') {
      delete next[progress.appId]
    }
    else {
      next[progress.appId] = progress
    }
    downloading.value = next
  })
  scan()
})

onUnmounted(() => {
  unsubscribeProgress?.()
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
        <el-button @click="chooseDir">
          {{ targetDir ? '更换目录' : '选择下载目录' }}
        </el-button>
        <el-button type="primary" :loading="loading" @click="scan">
          重新扫描
        </el-button>
      </div>
    </div>

    <el-alert
      :title="targetDir ? `安装包将下载到：${targetDir}` : '安装包将下载到系统默认下载文件夹'"
      type="info"
      show-icon
      :closable="false"
    />

    <el-alert
      v-if="error"
      :title="`扫描失败：${error}`"
      type="error"
      show-icon
      :closable="false"
      class="error"
    />

    <el-table
      :data="filteredApps"
      border
      stripe
      :empty-text="loading ? '正在扫描本机已安装应用…' : '未扫描到应用'"
      class="table"
    >
      <el-table-column type="index" label="#" width="60" align="center" />
      <el-table-column prop="name" label="名称" min-width="180" show-overflow-tooltip />
      <el-table-column prop="version" label="版本" width="120" show-overflow-tooltip />
      <el-table-column prop="id" label="标识" min-width="200" show-overflow-tooltip />
      <el-table-column prop="path" label="安装路径" min-width="280" show-overflow-tooltip />
      <el-table-column label="操作" width="160" align="center">
        <template #default="{ row }">
          <el-button
            size="small"
            type="primary"
            :loading="isDownloading(row as InstalledApp)"
            :disabled="isDownloading(row as InstalledApp)"
            @click="download(row as InstalledApp)"
          >
            {{ isDownloading(row as InstalledApp) ? '下载中…' : '下载安装包' }}
          </el-button>
          <div v-if="progressText(row as InstalledApp)" class="progress">
            {{ progressText(row as InstalledApp) }}
          </div>
        </template>
      </el-table-column>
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

.progress {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
