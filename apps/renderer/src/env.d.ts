/// <reference types="vite/client" />

import type { InstallerApi } from '@installer/shared'

declare global {
  interface Window {
    api: InstallerApi
  }
}

export {}
