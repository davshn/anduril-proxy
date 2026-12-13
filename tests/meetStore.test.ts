import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))

const { keepTranscript } = await import('../src/main/adapters/meetStore')

let dir = ''
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('keepTranscript', () => {
  it('writes the transcript without replacing an earlier one', () => {
    dir = join(mkdtempSync(join(tmpdir(), 'meet-keep-')), 'meet-transcripts')
    const first = keepTranscript(dir, '2026-12-13 0900 Plan.md', 'uno')
    const second = keepTranscript(dir, '2026-12-13 0900 Plan.md', 'dos')
    expect(first).toBe(join(dir, '2026-12-13 0900 Plan.md'))
    expect(second).toBe(join(dir, '2026-12-13 0900 Plan (2).md'))
    expect(readFileSync(first, 'utf8')).toBe('uno')
    expect(readFileSync(second, 'utf8')).toBe('dos')
  })

  it('keeps a name with folders in it inside the folder', () => {
    dir = join(mkdtempSync(join(tmpdir(), 'meet-keep-')), 'meet-transcripts')
    expect(keepTranscript(dir, '../../evil.md', 'x')).toBe(join(dir, 'evil.md'))
  })
})
