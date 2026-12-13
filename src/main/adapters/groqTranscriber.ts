export const GROQ_TRANSCRIPTIONS_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const MODEL = 'whisper-large-v3-turbo'
const LANGUAGE = 'es'
const RETRY_MS = 2000
const MAX_RETRY_MS = 20_000

/** Turns one recorded piece of a call into text. */
export interface Transcriber {
  transcribe(audio: Uint8Array): Promise<string>
}

class Retryable extends Error {
  constructor(
    message: string,
    readonly waitMs: number
  ) {
    super(message)
  }
}

function retryAfter(response: Response): number {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_MS) : RETRY_MS
}

/** Sends audio to Groq's Whisper in Spanish, retrying once when Groq is busy or out of reach. */
export class GroqTranscriber implements Transcriber {
  constructor(
    private readonly key: () => string | null,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  ) {}

  async transcribe(audio: Uint8Array): Promise<string> {
    const key = this.key()
    if (!key) throw new Error('Falta la clave de Groq en Ajustes.')
    try {
      return await this.once(key, audio)
    } catch (error) {
      if (!(error instanceof Retryable)) throw error
      await this.wait(error.waitMs)
      return this.once(key, audio).catch((retryError: unknown) => {
        throw retryError instanceof Retryable ? new Error(retryError.message) : retryError
      })
    }
  }

  private async once(key: string, audio: Uint8Array): Promise<string> {
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(audio)], { type: 'audio/webm' }), 'chunk.webm')
    form.append('model', MODEL)
    form.append('language', LANGUAGE)
    form.append('response_format', 'json')
    let response: Response
    try {
      response = await this.fetchFn(GROQ_TRANSCRIPTIONS_URL, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form })
    } catch {
      throw new Retryable('No se pudo llegar a Groq.', RETRY_MS)
    }
    if (response.status === 401 || response.status === 403) throw new Error('Groq rechazó la clave. Revísala en Ajustes.')
    if (response.status === 429 || response.status >= 500) throw new Retryable(`Groq respondió ${response.status}.`, retryAfter(response))
    if (!response.ok) throw new Error(`Groq respondió ${response.status}.`)
    const body = (await response.json()) as { text?: unknown }
    return typeof body.text === 'string' ? body.text.trim() : ''
  }
}
