# installer

Vue 3 + Electron 的桌面安装器，采用 Turborepo + pnpm workspace 的 monorepo 结构，支持跨平台（macOS / Windows / Linux）扫描、导出、导入并静默安装本机应用。

## 项目结构

```
installer/
├── apps/
│   ├── installer/            # Electron 主进程 + preload（加载 renderer 子包）
│   │   └── src/
│   │       ├── main/         # 主进程入口、IPC 处理、扫描、安装
│   │       └── preload/      # 通过 contextBridge 暴露 window.api
│   └── renderer/             # Vue 3 前端（纯前端子包）
│       └── src/
│           ├── views/        # 页面组件
│           ├── router/       # 路由
│           └── stores/       # Pinia store
├── packages/
│   └── shared/               # 跨进程共享的类型与常量
└── scripts/                  # 构建辅助脚本
```

## 功能说明

### 1. 扫描已安装应用

按当前平台扫描本机已安装的应用，返回统一的应用列表（名称、版本、标识、安装路径、下载地址）。

- **macOS**：扫描 `/Applications` 与用户应用目录，读取 `Info.plist` 获取名称、版本、bundle id；优先通过 Homebrew cask、其次通过 Mac App Store 查询下载地址；过滤 `com.apple.` 开头的系统预装应用。
- **Windows**：通过 PowerShell 读取注册表卸载信息（`HKLM` 与 `HKCU`）。
- **Linux**：解析 `~/.local/share/applications` 等目录下的 `.desktop` 文件，隐藏项自动排除。

### 2. 导出应用设置

将勾选的应用列表导出为 JSON 文件（含导出时间），通过系统保存对话框选择路径。

### 3. 导入应用设置

从 JSON 文件导入应用列表，兼容 `{ apps: [...] }` 与裸数组两种格式。

### 4. 安装应用

对导入的应用，选择安装包后按平台静默安装：

- **macOS**：支持 `.app`（拷贝到 `/Applications`）、`.dmg`（挂载后取出 `.app`/`.pkg`）、`.pkg`（安装到系统位置）、`.zip`（解压后安装 `.app`）；无权限时通过 `osascript` 提权重试。
- **Windows**：支持 `.msi`（`msiexec` 静默安装）、`.exe`（NSIS `/S` 静默安装）与 `.zip`（解压到安装路径，通过 PowerShell `Expand-Archive`）。
- **Linux**：支持 `.deb` 与 `.rpm`（通过 `pkexec` 提权安装）。

## 技术栈

- **前端**：Vue 3 + TypeScript + Vite + Pinia + Vue Router + Element Plus
- **桌面**：Electron + electron-vite + electron-builder
- **工程化**：Turborepo + pnpm workspace（catalog 统一管理依赖版本）+ ESLint + commitlint + simple-git-hooks + lint-staged

## 快速开始

环境要求：Node.js >= 20，pnpm 11.x。

```bash
# 安装依赖
pnpm install

# 本地开发（Electron 主进程 + renderer dev server）
pnpm dev

# 类型检查 / 代码规范
pnpm typecheck
pnpm lint

# 构建（含 renderer 静态资源拷贝）
pnpm build

# 打包为可分发的安装包
pnpm make
```

## IPC 接口

主进程与渲染进程之间的通信通过 `@installer/shared` 中定义的 `IPC_CHANNELS` 统一管理，`preload` 通过 `contextBridge` 暴露 `window.api`：

| 方法                        | 说明                 |
| --------------------------- | -------------------- |
| `scanInstalledApps()`       | 扫描本机已安装应用   |
| `exportInstalledApps(apps)` | 导出应用设置为 JSON  |
| `importInstalledApps()`     | 从 JSON 导入应用列表 |
| `installApp(app)`           | 安装单个应用         |
