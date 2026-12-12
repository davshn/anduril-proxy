import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Secrets of the mail and calendar accounts, the app registrations and the Claude triage key, all removed. */
const REMOVED_SECRETS = new Set(['anthropic-key', 'accounts', 'google-client', 'google-tokens', 'microsoft-client', 'microsoft-cache'])
const REMOVED_SECRET_PREFIXES = ['google-tokens.', 'microsoft-account.']
const REMOVED_FILES = ['rules.json']
const SECRET_EXTENSION = '.bin'

const removedSecret = (name: string): boolean =>
  REMOVED_SECRETS.has(name) || REMOVED_SECRET_PREFIXES.some((prefix) => name.startsWith(prefix) && name.length > prefix.length)

/**
 * Deletes what the removed mail and calendar integrations left in `userData`: their encrypted
 * secrets and the rules file. Returns the deleted paths, relative to `userData`.
 */
export function purgeRemovedData(userData: string): string[] {
  const deleted: string[] = []
  const secrets = join(userData, 'secrets')
  if (existsSync(secrets)) {
    for (const file of readdirSync(secrets)) {
      if (!file.endsWith(SECRET_EXTENSION) || !removedSecret(file.slice(0, -SECRET_EXTENSION.length))) continue
      rmSync(join(secrets, file), { force: true })
      deleted.push(`secrets/${file}`)
    }
  }
  for (const file of REMOVED_FILES) {
    const path = join(userData, file)
    if (!existsSync(path)) continue
    rmSync(path, { force: true })
    deleted.push(file)
  }
  return deleted
}
