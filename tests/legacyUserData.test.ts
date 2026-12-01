import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { moveLegacyUserData, type Rename } from '../src/main/adapters/legacyUserData'

const root = mkdtempSync(join(tmpdir(), 'anduril-legacy-'))
let appData = ''
let count = 0

beforeEach(() => {
  appData = join(root, String(count++))
  mkdirSync(appData)
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const legacy = (): string => join(appData, 'narsil-proxy')
const current = (): string => join(appData, 'anduril-proxy')

function seedLegacy(): void {
  mkdirSync(join(legacy(), 'secrets'), { recursive: true })
  writeFileSync(join(legacy(), 'secrets', 'anthropic-key'), 'sealed')
  writeFileSync(join(legacy(), 'tasks.json'), '[]')
}

describe('moveLegacyUserData', () => {
  it('moves the whole narsil-proxy folder into a missing userData folder', () => {
    seedLegacy()

    expect(moveLegacyUserData(current())).toEqual({ kind: 'moved' })

    expect(existsSync(legacy())).toBe(false)
    expect(readFileSync(join(current(), 'secrets', 'anthropic-key'), 'utf8')).toBe('sealed')
    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('[]')
  })

  it('moves it into an empty userData folder', () => {
    seedLegacy()
    mkdirSync(current())

    expect(moveLegacyUserData(current())).toEqual({ kind: 'moved' })

    expect(existsSync(legacy())).toBe(false)
    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('[]')
  })

  it('moves it over a userData folder that holds only what Chromium made', () => {
    seedLegacy()
    mkdirSync(join(current(), 'GPUCache'), { recursive: true })
    writeFileSync(join(current(), 'Local State'), '{}')

    expect(moveLegacyUserData(current())).toEqual({ kind: 'moved' })

    expect(existsSync(legacy())).toBe(false)
    expect(existsSync(join(current(), 'GPUCache'))).toBe(false)
    expect(readFileSync(join(current(), 'secrets', 'anthropic-key'), 'utf8')).toBe('sealed')
  })

  it('leaves both folders alone once userData holds data', () => {
    seedLegacy()
    mkdirSync(current())
    writeFileSync(join(current(), 'tasks.json'), '["kept"]')

    expect(moveLegacyUserData(current())).toEqual({ kind: 'kept', legacy: legacy() })

    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('["kept"]')
    expect(readFileSync(join(legacy(), 'tasks.json'), 'utf8')).toBe('[]')
  })

  it('does nothing when there is no narsil-proxy folder', () => {
    expect(moveLegacyUserData(current())).toEqual({ kind: 'none' })

    expect(existsSync(current())).toBe(false)
  })

  it('does nothing when userData is the narsil-proxy folder itself', () => {
    seedLegacy()

    expect(moveLegacyUserData(legacy())).toEqual({ kind: 'none' })

    expect(existsSync(join(legacy(), 'tasks.json'))).toBe(true)
  })

  it('reports a failed move and keeps the data where it was', () => {
    seedLegacy()
    // A file in the way of the target: neither missing nor an empty folder, so the rename cannot happen.
    writeFileSync(current(), '')

    const result = moveLegacyUserData(current())

    expect(result.kind).toBe('failed')
    expect(readFileSync(join(legacy(), 'tasks.json'), 'utf8')).toBe('[]')
  })

  it('puts the Chromium leftovers back when the move fails, so neither folder changes', () => {
    seedLegacy()
    mkdirSync(join(current(), 'GPUCache'), { recursive: true })
    const locked: Rename = (from, to) => {
      if (from === legacy()) throw Object.assign(new Error('locked by Narsil'), { code: 'EPERM' })
      renameSync(from, to)
    }

    const result = moveLegacyUserData(current(), locked)

    expect(result.kind).toBe('failed')
    expect(existsSync(join(current(), 'GPUCache'))).toBe(true)
    expect(existsSync(`${current()}.before-narsil-move-${process.pid}`)).toBe(false)
    expect(readFileSync(join(legacy(), 'secrets', 'anthropic-key'), 'utf8')).toBe('sealed')
  })

  it('retries while Windows briefly holds the folder', () => {
    seedLegacy()
    let busy = 2
    const flaky: Rename = (from, to) => {
      if (from === legacy() && busy-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
      renameSync(from, to)
    }

    expect(moveLegacyUserData(current(), flaky)).toEqual({ kind: 'moved' })

    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('[]')
  })

  it('treats a folder another Anduril moved first as nothing to do', () => {
    seedLegacy()
    mkdirSync(join(current(), 'GPUCache'), { recursive: true })
    const raced: Rename = (from, to) => {
      if (from === legacy()) {
        renameSync(legacy(), current())
        throw Object.assign(new Error('gone'), { code: 'ENOENT' })
      }
      renameSync(from, to)
    }

    expect(moveLegacyUserData(current(), raced)).toEqual({ kind: 'none' })

    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('[]')
    expect(existsSync(`${current()}.before-narsil-move-${process.pid}`)).toBe(false)
  })

  it('never loses the data another Anduril moved in while this one was setting leftovers aside', () => {
    seedLegacy()
    mkdirSync(join(current(), 'GPUCache'), { recursive: true })
    let raced = false
    const late: Rename = (from, to) => {
      if (from === current() && !raced) {
        raced = true
        // The other instance sets its leftovers aside and moves the Narsil folder in first.
        renameSync(current(), join(appData, 'other-aside'))
        renameSync(legacy(), current())
      }
      renameSync(from, to)
    }

    expect(moveLegacyUserData(current(), late)).toEqual({ kind: 'none' })

    expect(readFileSync(join(current(), 'secrets', 'anthropic-key'), 'utf8')).toBe('sealed')
    expect(readFileSync(join(current(), 'tasks.json'), 'utf8')).toBe('[]')
    expect(existsSync(`${current()}.before-narsil-move-${process.pid}`)).toBe(false)
  })
})
