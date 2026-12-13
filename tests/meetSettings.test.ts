import { describe, expect, it } from 'vitest'
import { DEFAULT_BOT_NAME, MeetSettings, type MeetConfig } from '../src/main/app/meetSettings'

const KEY = `gsk_${'a1B2'.repeat(13)}`

function setup(initial: { key?: string; config?: MeetConfig } = {}) {
  const secrets = new Map<string, string>(initial.key ? [['groq-key', initial.key]] : [])
  let config: MeetConfig | null = initial.config ?? null
  const settings = new MeetSettings({
    secrets: {
      get: (name) => secrets.get(name) ?? null,
      set: (name, value) => void secrets.set(name, value),
      delete: (name) => void secrets.delete(name)
    },
    config: { load: () => config, save: (next) => (config = next) }
  })
  return { settings, secrets, config: () => config }
}

describe('MeetSettings', () => {
  it('starts with no key and the default bot name', () => {
    const { settings } = setup()
    expect(settings.view()).toEqual({ hasGroqKey: false, botName: DEFAULT_BOT_NAME })
    expect(settings.groqKey()).toBeNull()
    expect(settings.botName()).toBe('Anduril')
  })

  it('stores the Groq key as a secret and never shows it back', () => {
    const { settings, secrets } = setup()
    expect(settings.setGroqKey(`  ${KEY}\n`)).toEqual({ hasGroqKey: true, botName: 'Anduril' })
    expect(secrets.get('groq-key')).toBe(KEY)
    expect(settings.groqKey()).toBe(KEY)
    expect(JSON.stringify(settings.view())).not.toContain('gsk_')
  })

  it('removes the key with null', () => {
    const { settings, secrets } = setup({ key: KEY })
    expect(settings.setGroqKey(null).hasGroqKey).toBe(false)
    expect(secrets.has('groq-key')).toBe(false)
  })

  it('refuses what is not a Groq key and keeps the one it had', () => {
    const { settings } = setup({ key: KEY })
    for (const bad of ['', 'sk-abc', 'gsk_short', `gsk_${'a'.repeat(30)} b`, `gsk_${'a'.repeat(300)}`]) {
      expect(() => settings.setGroqKey(bad)).toThrow('La clave de Groq empieza con gsk_ y no lleva espacios.')
    }
    expect(settings.groqKey()).toBe(KEY)
  })

  it('saves the bot name on one line, and goes back to the default when blank', () => {
    const { settings, config } = setup()
    expect(settings.setBotName('  Notas \n de David ').botName).toBe('Notas de David')
    expect(config()).toEqual({ botName: 'Notas de David' })
    expect(settings.setBotName('   ').botName).toBe('Anduril')
    expect(config()).toBeNull()
  })

  it('refuses a bot name longer than 40 characters', () => {
    const { settings } = setup({ config: { botName: 'Notas' } })
    expect(() => settings.setBotName('x'.repeat(41))).toThrow('El nombre del bot puede tener hasta 40 caracteres.')
    expect(settings.botName()).toBe('Notas')
  })
})
