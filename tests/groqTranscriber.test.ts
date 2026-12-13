import { describe, expect, it } from 'vitest'
import { GROQ_TRANSCRIPTIONS_URL, GroqTranscriber } from '../src/main/adapters/groqTranscriber'

interface Call {
  url: string
  init: RequestInit
}

function fakeFetch(...responses: Array<Response | Error>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  return {
    calls,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      const next = responses.shift()
      if (!next) throw new Error('unexpected call')
      if (next instanceof Error) throw next
      return next
    }) as unknown as typeof fetch
  }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

const waits: number[] = []
const wait = async (ms: number): Promise<void> => {
  waits.push(ms)
}
const audio = new Uint8Array([1, 2, 3])

describe('GroqTranscriber', () => {
  it('sends the chunk to Groq in Spanish with the key and returns its text', async () => {
    const { fetch, calls } = fakeFetch(json(200, { text: ' Hola. ' }))
    const text = await new GroqTranscriber(() => 'gsk_test', fetch, wait).transcribe(audio)
    expect(text).toBe('Hola.')
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(GROQ_TRANSCRIPTIONS_URL)
    expect(calls[0]!.init.method).toBe('POST')
    expect(new Headers(calls[0]!.init.headers).get('authorization')).toBe('Bearer gsk_test')
    const form = calls[0]!.init.body as FormData
    expect(form.get('model')).toBe('whisper-large-v3-turbo')
    expect(form.get('language')).toBe('es')
    expect(form.get('response_format')).toBe('json')
    const file = form.get('file') as File
    expect(file.type).toBe('audio/webm')
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio)
  })

  it('fails without calling Groq when there is no key', async () => {
    const { fetch, calls } = fakeFetch()
    await expect(new GroqTranscriber(() => null, fetch, wait).transcribe(audio)).rejects.toThrow('Falta la clave de Groq en Ajustes.')
    expect(calls).toHaveLength(0)
  })

  it('retries once after a rate limit, waiting what Groq asks for', async () => {
    waits.length = 0
    const { fetch, calls } = fakeFetch(json(429, { error: { message: 'slow down' } }, { 'retry-after': '7' }), json(200, { text: 'Sí.' }))
    await expect(new GroqTranscriber(() => 'k', fetch, wait).transcribe(audio)).resolves.toBe('Sí.')
    expect(calls).toHaveLength(2)
    expect(waits).toEqual([7000])
  })

  it('retries once after a network error or a server error, then gives up', async () => {
    waits.length = 0
    const { fetch, calls } = fakeFetch(new Error('offline'), json(503, {}))
    await expect(new GroqTranscriber(() => 'k', fetch, wait).transcribe(audio)).rejects.toThrow('Groq respondió 503.')
    expect(calls).toHaveLength(2)
    expect(waits).toEqual([2000])
  })

  it('never waits more than 20 seconds for a retry', async () => {
    waits.length = 0
    const { fetch } = fakeFetch(json(429, {}, { 'retry-after': '3600' }), json(200, { text: 'ok' }))
    await new GroqTranscriber(() => 'k', fetch, wait).transcribe(audio)
    expect(waits).toEqual([20_000])
  })

  it('does not retry a rejected key', async () => {
    const { fetch, calls } = fakeFetch(json(401, { error: { message: 'Invalid API Key' } }))
    await expect(new GroqTranscriber(() => 'k', fetch, wait).transcribe(audio)).rejects.toThrow(
      'Groq rechazó la clave. Revísala en Ajustes.'
    )
    expect(calls).toHaveLength(1)
  })
})
