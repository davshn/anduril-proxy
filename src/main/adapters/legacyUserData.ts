import { existsSync, readdirSync, renameSync, rmdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The folder the app kept its data in while it was named narsil-proxy, next to the current one. */
export const LEGACY_USER_DATA = 'narsil-proxy'

export type LegacyMove = { kind: 'moved' } | { kind: 'none' } | { kind: 'failed'; error: unknown }

function isEmptyDir(path: string): boolean {
  return readdirSync(path).length === 0
}

/**
 * Brings the data of the former narsil-proxy folder into `userData`, once: only while `userData`
 * is missing or empty and the former folder exists. A single rename, so the accounts, secrets,
 * rules and lists move whole or not at all. Must run before anything opens `userData`.
 */
export function moveLegacyUserData(userData: string): LegacyMove {
  const legacy = join(dirname(userData), LEGACY_USER_DATA)
  if (legacy === userData || !existsSync(legacy)) return { kind: 'none' }
  try {
    if (existsSync(userData)) {
      if (!isEmptyDir(userData)) return { kind: 'none' }
      rmdirSync(userData)
    }
    renameSync(legacy, userData)
    return { kind: 'moved' }
  } catch (error) {
    return { kind: 'failed', error }
  }
}
