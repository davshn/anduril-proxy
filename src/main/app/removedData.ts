import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Secrets of the mail and calendar accounts, the app registrations and the Claude triage key, all removed. */
const REMOVED_SECRETS = new Set(['anthropic-key', 'accounts', 'google-client', 'google-tokens', 'microsoft-client', 'microsoft-cache'])
const REMOVED_SECRET_PREFIXES = ['google-tokens.', 'microsoft-account.']
const REMOVED_FILES = ['rules.json']
/** A secret file, or the half-written copy SecureStore leaves when it crashes mid-write. */
const SECRET_FILE = /^(.+)\.bin(?:\.\d+\.[0-9a-f-]+\.tmp)?$/i

const removedSecret = (name: string): boolean =>
  REMOVED_SECRETS.has(name) || REMOVED_SECRET_PREFIXES.some((prefix) => name.startsWith(prefix) && name.length > prefix.length)

/** Deletes one file; false when it is missing or cannot be deleted, such as a folder. */
function remove(path: string): boolean {
  try {
    rmSync(path)
    return true
  } catch {
    return false
  }
}

/** The entries of a folder, or none when it is missing or cannot be read. */
function entries(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

/**
 * Deletes what the removed mail and calendar integrations left in `userData`: their encrypted
 * secrets and the rules file. A file that cannot be deleted is skipped, so it never stops the
 * others. Returns the deleted paths, relative to `userData`.
 */
export function purgeRemovedData(userData: string): string[] {
  const deleted: string[] = []
  const secrets = join(userData, 'secrets')
  for (const file of entries(secrets)) {
    const name = SECRET_FILE.exec(file)?.[1]
    if (name && removedSecret(name) && remove(join(secrets, file))) deleted.push(`secrets/${file}`)
  }
  for (const file of REMOVED_FILES) {
    if (remove(join(userData, file))) deleted.push(file)
  }
  return deleted
}
