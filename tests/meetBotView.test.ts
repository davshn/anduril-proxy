import { describe, expect, it } from 'vitest'
import { botLine, canSendBot } from '../src/renderer/src/components/meetBotView'
import type { Meeting } from '../src/shared/types'

const meeting: Meeting = {
  id: 'nod:1',
  accountId: 'nod',
  title: 'Plan',
  start: '2026-12-13T14:00:00.000Z',
  end: '2026-12-13T15:00:00.000Z',
  link: 'https://meet.google.com/yrd-jpvt-kgo'
}

describe('canSendBot', () => {
  it('offers the bot for a Google Meet call until fifteen minutes after it ends', () => {
    expect(canSendBot(meeting, new Date('2026-12-13T13:00:00Z'))).toBe(true)
    expect(canSendBot(meeting, new Date('2026-12-13T15:14:59Z'))).toBe(true)
    expect(canSendBot(meeting, new Date('2026-12-13T15:15:00Z'))).toBe(false)
  })

  it('does not offer it for other links or none', () => {
    const now = new Date('2026-12-13T14:00:00Z')
    expect(canSendBot({ ...meeting, link: 'https://zoom.us/j/1' }, now)).toBe(false)
    expect(canSendBot({ ...meeting, link: 'https://meet.google.com.evil.example/yrd-jpvt-kgo' }, now)).toBe(false)
    expect(canSendBot({ ...meeting, link: undefined }, now)).toBe(false)
  })
})

describe('botLine', () => {
  it('says what the bot is doing in which meeting', () => {
    const base = { meetingId: 'nod:1', title: 'Plan' }
    expect(botLine({ phase: 'joining', ...base })).toEqual({ text: 'Anduril está entrando a «Plan»…', error: false })
    expect(botLine({ phase: 'waiting', ...base })).toEqual({ text: 'Anduril espera que lo admitan en «Plan».', error: false })
    expect(botLine({ phase: 'recording', ...base, chunks: 3 })).toEqual({ text: 'Anduril está grabando «Plan».', error: false })
    expect(botLine({ phase: 'saving', ...base })).toEqual({ text: 'Anduril está escribiendo la transcripción de «Plan»…', error: false })
  })

  it('shows how the last call went, and nothing before the first', () => {
    expect(botLine({ phase: 'idle', message: 'Transcripción guardada en x.md.' })).toEqual({
      text: 'Transcripción guardada en x.md.',
      error: false
    })
    expect(botLine({ phase: 'idle', error: true, message: 'No dejaron entrar a Anduril.' })).toEqual({
      text: 'No dejaron entrar a Anduril.',
      error: true
    })
    expect(botLine({ phase: 'idle' })).toBeNull()
  })
})
