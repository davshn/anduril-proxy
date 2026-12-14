import type { Meeting, MeetBotStatus } from '@shared/types'

const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\/|\?|$)/i
/** The bot can still be sent this long after a meeting's end, as long as it would stay in a call that runs over. */
const AFTER_END_MS = 3 * 60 * 60_000

export function canSendBot(meeting: Meeting, now: Date): boolean {
  if (!meeting.link || !MEET_LINK.test(meeting.link)) return false
  return now.getTime() < new Date(meeting.end).getTime() + AFTER_END_MS
}

/** The line above the meetings: what the bot is doing, or how its last call went. */
export function botLine(status: MeetBotStatus): { text: string; error: boolean } | null {
  const title = `«${status.title ?? ''}»`
  switch (status.phase) {
    case 'joining':
      return { text: `Anduril está entrando a ${title}…`, error: false }
    case 'waiting':
      return { text: `Anduril espera que lo admitan en ${title}.`, error: false }
    case 'recording':
      return { text: `Anduril está grabando ${title}.`, error: false }
    case 'saving':
      return { text: `Anduril está escribiendo la transcripción de ${title}…`, error: false }
    case 'idle':
      return status.message ? { text: status.message, error: status.error === true } : null
  }
}
