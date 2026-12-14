import { describe, expect, it } from 'vitest'
import { MeetBot, type CallEvent, type MeetBotDeps } from '../src/main/app/meetBot'
import type { Transcriber } from '../src/main/adapters/groqTranscriber'
import { TRANSCRIPTS_FOLDER } from '../src/main/domain/meetNotes'
import type { Meeting, MeetBotStatus } from '../src/shared/types'

const local = (h: number, min: number, s = 0): Date => new Date(2026, 11, 13, h, min, s)

const MEETING: Meeting = {
  id: 'nod:1',
  accountId: 'nod',
  title: 'Plan del mes',
  start: local(9, 0).toISOString(),
  end: local(10, 0).toISOString(),
  link: 'https://meet.google.com/yrd-jpvt-kgo?authuser=0'
}

function setup(options: { ready?: string | null; transcribe?: Transcriber['transcribe']; existing?: string[]; onLeave?: () => void } = {}) {
  let now = local(8, 59)
  let emit: (event: CallEvent) => void = () => {}
  const joins: Array<{ url: string; name: string }> = []
  let leaves = 0
  const saved: Array<{ file: string; text: string }> = []
  const kept: Array<{ name: string; text: string }> = []
  const statuses: MeetBotStatus[] = []
  const existing = new Set(options.existing ?? [])
  const deps: MeetBotDeps = {
    caller: {
      join(url, name, onEvent) {
        joins.push({ url, name })
        emit = onEvent
        return {
          leave: async () => {
            leaves++
            options.onLeave?.()
          }
        }
      }
    },
    transcriber: { transcribe: options.transcribe ?? (async (audio) => `texto ${audio[0]}`) },
    vault: {
      async save(fileFor, text) {
        let copy = 1
        while (existing.has(fileFor(copy))) copy++
        const file = fileFor(copy)
        saved.push({ file, text })
        return file
      }
    },
    keepLocal: (name, text) => {
      kept.push({ name, text })
      return `C:/anduril/meet-transcripts/${name}`
    },
    ready: () => options.ready ?? null,
    botName: () => 'Anduril',
    now: () => now,
    statusChanged: (status) => statuses.push(status)
  }
  const bot = new MeetBot(deps)
  return {
    bot,
    joins,
    saved,
    kept,
    statuses,
    leaves: () => leaves,
    emit: (event: CallEvent) => emit(event),
    at: (date: Date) => {
      now = date
    }
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('MeetBot', () => {
  it('joins the call with the canonical link and the bot name, and reports each phase', async () => {
    const t = setup()
    expect(t.bot.start(MEETING)).toEqual({ ok: true })
    expect(t.joins).toEqual([{ url: 'https://meet.google.com/yrd-jpvt-kgo', name: 'Anduril' }])
    expect(t.bot.status()).toMatchObject({ phase: 'joining', meetingId: 'nod:1', title: 'Plan del mes' })
    t.emit({ kind: 'waiting' })
    expect(t.bot.status().phase).toBe('waiting')
    t.emit({ kind: 'joined' })
    expect(t.bot.status()).toMatchObject({ phase: 'recording', chunks: 0 })
    expect(t.statuses.map((s) => s.phase)).toEqual(['joining', 'waiting', 'recording'])
  })

  it('transcribes every chunk and writes the transcript in order when the call ends', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.at(local(9, 1))
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'audio', chunk: new Uint8Array([2]) })
    expect(t.bot.status().chunks).toBe(2)
    t.at(local(9, 2))
    t.emit({ kind: 'ended', reason: 'left' })
    await settle()
    expect(t.leaves()).toBe(1)
    expect(t.saved).toHaveLength(1)
    expect(t.saved[0]!.file).toBe(`${TRANSCRIPTS_FOLDER}/2026-12-13 0900 Plan del mes.md`)
    expect(t.saved[0]!.text).toContain('- Enlace: https://meet.google.com/yrd-jpvt-kgo\n- Grabado: 09:01-09:02')
    expect(t.saved[0]!.text).toContain('[00:00] texto 1\n[00:30] texto 2\n')
    expect(t.bot.status()).toEqual({
      phase: 'idle',
      message: `Transcripción guardada en ${TRANSCRIPTS_FOLDER}/2026-12-13 0900 Plan del mes.md.`
    })
  })

  it('keeps a chunk Groq could not transcribe as a gap and says why', async () => {
    const t = setup({
      transcribe: async (audio) => {
        if (audio[0] === 2) throw new Error('Groq respondió 503.')
        return 'bien'
      }
    })
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'audio', chunk: new Uint8Array([2]) })
    await t.bot.stop()
    expect(t.saved[0]!.text).toContain('[00:00] bien\n[00:30] [sin transcribir]\n')
    expect(t.bot.status().message).toContain('Algunas partes no se transcribieron: Groq respondió 503.')
  })

  it('numbers a second recording of the same meeting instead of overwriting the first', async () => {
    const t = setup({ existing: [`${TRANSCRIPTS_FOLDER}/2026-12-13 0900 Plan del mes.md`] })
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    await t.bot.stop()
    expect(t.saved[0]!.file).toBe(`${TRANSCRIPTS_FOLDER}/2026-12-13 0900 Plan del mes (2).md`)
  })

  it('leaves after two minutes alone, and not before', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.at(local(9, 5))
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'participants', count: 1 })
    t.at(local(9, 6, 59))
    t.bot.tick()
    expect(t.leaves()).toBe(0)
    t.emit({ kind: 'participants', count: 3 })
    t.at(local(9, 8))
    t.bot.tick()
    expect(t.leaves()).toBe(0)
    t.emit({ kind: 'participants', count: 1 })
    t.at(local(9, 10))
    t.bot.tick()
    await settle()
    expect(t.leaves()).toBe(1)
    expect(t.saved).toHaveLength(1)
  })

  it("stays past the meeting's end while other people are in the call", async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'participants', count: 2 })
    t.at(local(10, 15))
    t.bot.tick()
    t.at(local(12, 59, 59))
    t.bot.tick()
    await settle()
    expect(t.leaves()).toBe(0)
    expect(t.saved).toHaveLength(0)
  })

  it('leaves three hours after the meeting should have ended, even with people in the call', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'participants', count: 2 })
    t.at(local(13, 0))
    t.bot.tick()
    await settle()
    expect(t.leaves()).toBe(1)
    expect(t.saved).toHaveLength(1)
  })

  it('still leaves after two minutes alone once the meeting ran over', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    t.emit({ kind: 'participants', count: 2 })
    t.at(local(11, 0))
    t.emit({ kind: 'participants', count: 1 })
    t.at(local(11, 1, 59))
    t.bot.tick()
    expect(t.leaves()).toBe(0)
    t.at(local(11, 2))
    t.bot.tick()
    await settle()
    expect(t.leaves()).toBe(1)
  })

  it('gives up when nobody admits it in ten minutes, and writes nothing', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'waiting' })
    t.at(local(9, 9))
    t.bot.tick()
    await settle()
    expect(t.leaves()).toBe(1)
    expect(t.saved).toHaveLength(0)
    expect(t.bot.status()).toEqual({ phase: 'idle', error: true, message: 'Nadie admitió a Anduril en 10 minutos.' })
  })

  it('reports a refused entry and writes nothing', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'ended', reason: 'denied' })
    await settle()
    expect(t.saved).toHaveLength(0)
    expect(t.bot.status()).toEqual({ phase: 'idle', error: true, message: 'No dejaron entrar a Anduril.' })
  })

  it('reports a failure of the call window with its message', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'ended', reason: 'failed', message: 'Meet no mostró el botón para unirse.' })
    await settle()
    expect(t.bot.status()).toEqual({ phase: 'idle', error: true, message: 'Meet no mostró el botón para unirse.' })
  })

  it('keeps the last piece of audio the window hands over while it leaves', async () => {
    const t = setup({ onLeave: () => t.emit({ kind: 'audio', chunk: new Uint8Array([7]) }) })
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    await t.bot.stop()
    expect(t.saved[0]!.text).toContain('[00:00] texto 1\n[00:30] texto 7\n')
  })

  it('makes a second stop wait until the transcript is saved', async () => {
    let release: () => void = () => {}
    const t = setup()
    const bot = new MeetBot({
      ...(t.bot as unknown as { deps: MeetBotDeps }).deps,
      vault: { save: () => new Promise<string>((resolve) => (release = () => resolve('Nod/Transcripciones/x.md'))) }
    })
    bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    const first = bot.stop()
    let secondDone = false
    const second = bot.stop().then(() => (secondDone = true))
    await settle()
    expect(bot.status().phase).toBe('saving')
    expect(secondDone).toBe(false)
    release()
    await Promise.all([first, second])
    expect(bot.status()).toEqual({ phase: 'idle', message: 'Transcripción guardada en Nod/Transcripciones/x.md.' })
  })

  it('ignores events once the call is over', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    await t.bot.stop()
    t.emit({ kind: 'audio', chunk: new Uint8Array([9]) })
    t.emit({ kind: 'ended', reason: 'left' })
    await settle()
    expect(t.saved).toHaveLength(1)
    expect(t.leaves()).toBe(1)
    expect(t.bot.status().phase).toBe('idle')
  })

  it('refuses a second call, a meeting without a Meet link, and a bot that is not ready', () => {
    const t = setup()
    expect(t.bot.start({ ...MEETING, link: 'https://zoom.us/j/1' })).toEqual({
      ok: false,
      error: 'Esa reunión no tiene enlace de Google Meet.'
    })
    expect(t.bot.start({ ...MEETING, link: undefined })).toEqual({ ok: false, error: 'Esa reunión no tiene enlace de Google Meet.' })
    expect(t.bot.start(MEETING)).toEqual({ ok: true })
    expect(t.bot.start({ ...MEETING, id: 'nod:2' })).toEqual({ ok: false, error: 'Anduril ya está en otra reunión.' })
    expect(t.joins).toHaveLength(1)
    const notReady = setup({ ready: 'Falta la clave de Groq en Ajustes.' })
    expect(notReady.bot.start(MEETING)).toEqual({ ok: false, error: 'Falta la clave de Groq en Ajustes.' })
    expect(notReady.joins).toHaveLength(0)
  })

  it('keeps a local copy when the vault cannot take the transcript', async () => {
    const t = setup()
    const bot = new MeetBot({
      ...(t.bot as unknown as { deps: MeetBotDeps }).deps,
      vault: {
        save: async () => {
          throw new Error('git falló')
        }
      }
    })
    bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    await bot.stop()
    expect(t.kept).toHaveLength(1)
    expect(t.kept[0]!.name).toBe('2026-12-13 0900 Plan del mes.md')
    expect(t.kept[0]!.text).toContain('[00:00] texto 1')
    expect(bot.status()).toEqual({
      phase: 'idle',
      error: true,
      message:
        'No se pudo guardar la transcripción en el vault: git falló. Quedó en C:/anduril/meet-transcripts/2026-12-13 0900 Plan del mes.md.'
    })
  })

  it('says so when not even the local copy can be written', async () => {
    const t = setup()
    const bot = new MeetBot({
      ...(t.bot as unknown as { deps: MeetBotDeps }).deps,
      vault: {
        save: async () => {
          throw new Error('git falló')
        }
      },
      keepLocal: () => {
        throw new Error('disco lleno')
      }
    })
    bot.start(MEETING)
    t.emit({ kind: 'joined' })
    t.emit({ kind: 'audio', chunk: new Uint8Array([1]) })
    await bot.stop()
    expect(bot.status()).toEqual({ phase: 'idle', error: true, message: 'No se pudo guardar la transcripción: git falló' })
  })

  it('writes nothing when it recorded nothing, and says why', async () => {
    const t = setup()
    t.bot.start(MEETING)
    t.emit({ kind: 'joined' })
    await t.bot.stop()
    expect(t.saved).toHaveLength(0)
    expect(t.bot.status()).toEqual({ phase: 'idle', message: 'Anduril no grabó nada en «Plan del mes».' })
    const failed = setup()
    failed.bot.start(MEETING)
    failed.emit({ kind: 'joined' })
    failed.emit({ kind: 'ended', reason: 'failed', message: 'No se pudo grabar la reunión: sin sonido' })
    await settle()
    expect(failed.saved).toHaveLength(0)
    expect(failed.bot.status()).toEqual({ phase: 'idle', error: true, message: 'No se pudo grabar la reunión: sin sonido' })
  })
})
