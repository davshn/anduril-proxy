import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { petArtName } from '../src/renderer/src/components/petArt'

describe('petArtName', () => {
  it('animates with the loop and falls back to the still', () => {
    expect(petArtName(true)).toBe('anduril.webp')
    expect(petArtName(false)).toBe('anduril.png')
  })

  it('names only drawings that are bundled with the renderer', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/assets/anduril')
    for (const animated of [true, false]) {
      const name = petArtName(animated)
      expect(existsSync(join(dir, name)), name).toBe(true)
    }
  })
})
