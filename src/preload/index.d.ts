import type { AndurilApi } from '../shared/types'

declare global {
  interface Window {
    anduril: AndurilApi
  }
}

export {}
