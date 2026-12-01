import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** The folder the app kept its data in while it was named narsil-proxy, next to the current one. */
export const LEGACY_USER_DATA = 'narsil-proxy'

/** What the app itself keeps in userData; anything else there is Chromium's and can be rebuilt. */
const APP_DATA = ['secrets', 'tasks.json', 'rules.json', 'shared.json', 'shared-cache.json']

export type LegacyMove = { kind: 'moved' } | { kind: 'none' } | { kind: 'failed'; error: unknown }

/**
 * Brings the data of the former narsil-proxy folder into `userData`, once: only while `userData`
 * holds none of the app's own data and the former folder exists. Chromium's leftovers in
 * `userData` are cleared first, then a single rename moves the accounts, secrets, rules and lists
 * whole or not at all. Must run before anything opens `userData`.
 */
export function moveLegacyUserData(userData: string): LegacyMove {
  const legacy = join(dirname(userData), LEGACY_USER_DATA)
  if (legacy === userData || !existsSync(legacy)) return { kind: 'none' }
  try {
    if (existsSync(userData)) {
      if (readdirSync(userData).some((entry) => APP_DATA.includes(entry))) return { kind: 'none' }
      rmSync(userData, { recursive: true })
    }
    renameSync(legacy, userData)
    return { kind: 'moved' }
  } catch (error) {
    return { kind: 'failed', error }
  }
}
