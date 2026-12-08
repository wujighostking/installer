/// <reference types="vite/client" />

import type { DesktopApi } from '@installer/shared'

declare global {
  interface Window {
    api: DesktopApi
  }
}

export {}
