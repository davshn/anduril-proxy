import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SecretName } from '../src/main/adapters/secureStore'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const env = vi.hoisted(() => ({ userData: '', encryption: true }))

// A reversible stand-in for DPAPI: anything without the prefix fails to decrypt, like a damaged file.
vi.mock('electron', () => ({
  app: { getPath: () => env.userData },
  safeStorage: {
    isEncryptionAvailable: () => env.encryption,
    encryptString: (value: string) => Buffer.from(`enc:${value}`),
    decryptString: (data: Buffer) => {
      const text = data.toString()
      if (!text.startsWith('enc:')) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.')
      return text.slice(4)
    }
  }
}))

const { SecureStore } = await import('../src/main/adapters/secureStore')

const root = mkdtempSync(join(tmpdir(), 'anduril-securestore-'))
let count = 0

beforeEach(() => {
  env.userData = join(root, String(count++))
  env.encryption = true
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const secretsDir = (): string => join(env.userData, 'secrets')

describe('SecureStore', () => {
  it('round-trips a secret and leaves no temporary file behind after an atomic write', () => {
    const store = new SecureStore()
    store.set('shared-session', '[1]')
    store.set('shared-session', '[2]')

    expect(store.get('shared-session')).toBe('[2]')
    expect(store.getStrict('shared-session')).toBe('[2]')
    expect(readdirSync(secretsDir())).toEqual(['shared-session.bin'])
  })

  it('reads a secret that cannot be decrypted as null leniently and as an error strictly', () => {
    const store = new SecureStore()
    store.set('shared-session', '[]')
    writeFileSync(join(secretsDir(), 'shared-session.bin'), 'garbage')

    expect(store.get('shared-session')).toBeNull()
    expect(() => store.getStrict('shared-session')).toThrow(new Error('No se pudo descifrar el secreto shared-session.'))
  })

  it('reads a missing secret as null even strictly', () => {
    expect(new SecureStore().getStrict('shared-session')).toBeNull()
  })

  it('refuses a strict read of an existing secret when encryption is unavailable', () => {
    const store = new SecureStore()
    store.set('shared-session', '[]')
    env.encryption = false

    expect(store.get('shared-session')).toBeNull()
    expect(() => store.getStrict('shared-session')).toThrow('El cifrado del sistema no está disponible')
  })

  it('validates every name', () => {
    const store = new SecureStore()
    expect(() => store.getStrict('../x' as SecretName)).toThrow('Invalid secret name')
    expect(() => store.set('a/x' as SecretName, '{}')).toThrow('Invalid secret name')
  })
})
