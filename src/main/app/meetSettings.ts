import type { MeetSettingsView } from '@shared/types'

export const DEFAULT_BOT_NAME = 'Anduril'
export const MAX_BOT_NAME = 40
const GROQ_SECRET = 'groq-key'
const GROQ_KEY = /^gsk_[A-Za-z0-9]{20,200}$/

export interface MeetConfig {
  botName: string
}

export interface MeetSettingsDeps {
  secrets: {
    get(name: typeof GROQ_SECRET): string | null
    set(name: typeof GROQ_SECRET, value: string): void
    delete(name: typeof GROQ_SECRET): void
  }
  config: { load(): MeetConfig | null; save(config: MeetConfig | null): void }
}

/** The Groq key the bot transcribes with, kept as a secret, and the name it joins calls with. */
export class MeetSettings {
  constructor(private readonly deps: MeetSettingsDeps) {}

  view(): MeetSettingsView {
    return { hasGroqKey: this.groqKey() !== null, botName: this.botName() }
  }

  groqKey(): string | null {
    return this.deps.secrets.get(GROQ_SECRET)
  }

  botName(): string {
    return this.deps.config.load()?.botName ?? DEFAULT_BOT_NAME
  }

  /** Saves the key, or removes it with null. */
  setGroqKey(key: string | null): MeetSettingsView {
    if (key === null) {
      this.deps.secrets.delete(GROQ_SECRET)
      return this.view()
    }
    const trimmed = key.trim()
    if (!GROQ_KEY.test(trimmed)) throw new Error('La clave de Groq empieza con gsk_ y no lleva espacios.')
    this.deps.secrets.set(GROQ_SECRET, trimmed)
    return this.view()
  }

  /** Saves the name the bot shows in calls; a blank one goes back to the default. */
  setBotName(name: string): MeetSettingsView {
    const clean = name
      .replace(/\p{Cc}/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (clean.length > MAX_BOT_NAME) throw new Error(`El nombre del bot puede tener hasta ${MAX_BOT_NAME} caracteres.`)
    this.deps.config.save(clean && clean !== DEFAULT_BOT_NAME ? { botName: clean } : null)
    return this.view()
  }
}
