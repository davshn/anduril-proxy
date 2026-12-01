import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The folder the app kept its data in while it was named narsil-proxy, next to the current one. */
export const LEGACY_USER_DATA = 'narsil-proxy'

/** What the app itself keeps in userData; anything else there is Chromium's and can be rebuilt. */
const APP_DATA = ['secrets', 'tasks.json', 'rules.json', 'shared.json', 'shared-cache.json']

/** Errors Windows gives for a moment while an antivirus or the indexer holds a handle in the folder. */
const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY'])
const RETRIES = 5
const RETRY_MS = 100

export type LegacyMove =
  | { kind: 'moved' }
  | { kind: 'none' }
  /** The former folder stays where it is because userData already holds the app's data. */
  | { kind: 'kept'; legacy: string }
  | { kind: 'failed'; error: unknown }

export type Rename = (from: string, to: string) => void

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code
}

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function renameWithRetry(from: string, to: string, rename: Rename): void {
  for (let attempt = 0; ; attempt++) {
    try {
      rename(from, to)
      return
    } catch (error) {
      const code = errorCode(error)
      if (attempt >= RETRIES || code === undefined || !TRANSIENT.has(code)) throw error
      pause(RETRY_MS)
    }
  }
}

function removeQuietly(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    // A leftover Chromium folder next to userData is harmless.
  }
}

/**
 * Brings the data of the former narsil-proxy folder into `userData`, once: only while `userData`
 * holds none of the app's own data and the former folder exists. Chromium's leftovers in
 * `userData` are set aside, then a single rename moves the accounts, secrets, rules and lists
 * whole or not at all. When that rename fails, the leftovers go back, so neither folder changes.
 * Must run before anything opens `userData`.
 */
export function moveLegacyUserData(userData: string, rename: Rename = renameSync): LegacyMove {
  const legacy = join(dirname(userData), LEGACY_USER_DATA)
  if (legacy === userData || !existsSync(legacy)) return { kind: 'none' }
  const aside = `${userData}.before-narsil-move`
  let setAside = false
  try {
    if (existsSync(userData)) {
      if (readdirSync(userData).some((entry) => APP_DATA.includes(entry))) return { kind: 'kept', legacy }
      removeQuietly(aside)
      renameWithRetry(userData, aside, rename)
      setAside = true
    }
    renameWithRetry(legacy, userData, rename)
  } catch (error) {
    // Another Anduril starting at the same moment moved the folder first.
    if (errorCode(error) === 'ENOENT' && !existsSync(legacy)) {
      if (setAside) removeQuietly(aside)
      return { kind: 'none' }
    }
    if (setAside) {
      try {
        rename(aside, userData)
      } catch {
        // userData is missing then, so the next start tries the move again.
      }
    }
    return { kind: 'failed', error }
  }
  if (setAside) removeQuietly(aside)
  return { kind: 'moved' }
}
