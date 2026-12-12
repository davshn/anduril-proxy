import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { purgeRemovedData } from '../src/main/app/removedData'

let userData: string

const write = (path: string): void => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, 'x')
}

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), 'anduril-removed-'))
})

afterEach(() => {
  rmSync(userData, { recursive: true, force: true })
})

describe('purgeRemovedData', () => {
  it('deletes the secrets and rules of the removed mail and calendar integrations', () => {
    const removed = [
      'anthropic-key',
      'accounts',
      'google-client',
      'google-tokens',
      'google-tokens.legacy-google',
      'google-tokens.4f1c',
      'microsoft-client',
      'microsoft-cache',
      'microsoft-account.9a2b'
    ]
    for (const name of removed) write(join(userData, 'secrets', `${name}.bin`))
    write(join(userData, 'rules.json'))

    const deleted = purgeRemovedData(userData)

    expect(readdirSync(join(userData, 'secrets'))).toEqual([])
    expect(existsSync(join(userData, 'rules.json'))).toBe(false)
    expect(deleted.sort()).toEqual([...removed.map((name) => `secrets/${name}.bin`), 'rules.json'].sort())
  })

  it('keeps the shared-lists session, tasks, shared lists and Nod data', () => {
    const kept = [
      join('secrets', 'shared-session.bin'),
      'tasks.json',
      'shared.json',
      'shared-cache.json',
      'nod.json',
      'nod-state.json',
      join('nod-vault', 'Nod', 'Pendientes.md')
    ]
    for (const path of kept) write(join(userData, path))
    write(join(userData, 'secrets', 'google-tokens.1.bin'))

    purgeRemovedData(userData)

    for (const path of kept) expect(existsSync(join(userData, path)), path).toBe(true)
    expect(existsSync(join(userData, 'secrets', 'google-tokens.1.bin'))).toBe(false)
  })

  it('does nothing when there is nothing to delete', () => {
    expect(purgeRemovedData(userData)).toEqual([])
    expect(purgeRemovedData(join(userData, 'missing'))).toEqual([])
  })

  it('deletes the half-written copies a crash left of a removed secret', () => {
    write(join(userData, 'secrets', 'google-tokens.a1.bin.123.4f1c.tmp'))
    write(join(userData, 'secrets', 'shared-session.bin.123.9a2b.tmp'))

    expect(purgeRemovedData(userData)).toEqual(['secrets/google-tokens.a1.bin.123.4f1c.tmp'])
    expect(readdirSync(join(userData, 'secrets'))).toEqual(['shared-session.bin.123.9a2b.tmp'])
  })

  it('still deletes the rest when the secrets folder cannot be read', () => {
    write(join(userData, 'secrets'))
    write(join(userData, 'rules.json'))

    expect(purgeRemovedData(userData)).toEqual(['rules.json'])
    expect(existsSync(join(userData, 'rules.json'))).toBe(false)
  })

  it('goes on with the other files when one cannot be deleted', () => {
    mkdirSync(join(userData, 'secrets', 'accounts.bin'), { recursive: true })
    write(join(userData, 'secrets', 'anthropic-key.bin'))
    write(join(userData, 'rules.json'))

    expect(purgeRemovedData(userData).sort()).toEqual(['rules.json', 'secrets/anthropic-key.bin'])
    expect(existsSync(join(userData, 'secrets', 'anthropic-key.bin'))).toBe(false)
  })

  it('never deletes a secret whose name only looks like a removed one', () => {
    write(join(userData, 'secrets', 'accounts-backup.bin'))
    write(join(userData, 'secrets', 'google-tokens..bin'))
    write(join(userData, 'secrets', 'microsoft-account..bin'))
    write(join(userData, 'secrets', 'shared-session.bin'))

    expect(purgeRemovedData(userData)).toEqual([])
    expect(readdirSync(join(userData, 'secrets')).sort()).toEqual([
      'accounts-backup.bin',
      'google-tokens..bin',
      'microsoft-account..bin',
      'shared-session.bin'
    ])
  })
})
