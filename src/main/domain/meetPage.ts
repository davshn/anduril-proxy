/** What the bot reads from the Google Meet page every few seconds. */
export interface MeetPage {
  /** The first line of each visible button; icon buttons show their icon name, such as `call_end`. */
  buttons: string[]
  nameInput: boolean
  nameValue: string
  /** The start of the page's visible text. */
  text: string
  /** People with a tile in the call, the bot included; 0 when Meet shows none. */
  participants: number
}

export interface JoinProgress {
  guest: boolean
  typed: boolean
  asked: boolean
  joined: boolean
}

export type MeetStep =
  | { kind: 'guest' }
  | { kind: 'type' }
  | { kind: 'ask'; label: string }
  | { kind: 'in-call' }
  | { kind: 'ended'; removed: boolean }
  | { kind: 'refused'; asked: boolean }
  | { kind: 'wait' }

const HANG_UP = 'call_end'
const GUEST = /^(continuar como invitad|continue as (a )?guest)/i
const JOIN = /^(pedir unirse|solicitar unirse|unirse ahora|unirse|ask to join|join now|join)$/i
const REFUSED = /(rechaz\S* tu solicitud|no puedes unirte|no se puede unir|denied your request|can['’]t join|cannot join)/i
const REMOVED = /(te quitó|te sacó|te eliminó|removed you|been removed)/i

/** Electron's user agent, with the tokens a real Chrome does not send (Electron's and the app's) taken out. */
export function chromeUserAgent(userAgent: string): string {
  return userAgent.replace(/ (?!(?:AppleWebKit|Chrome|Safari)\/)[^\s()/]+\/\S+/g, '')
}

/** What the bot does next on the Meet page, given what it already did. */
export function nextStep(page: MeetPage, progress: JoinProgress): MeetStep {
  if (page.buttons.includes(HANG_UP)) return { kind: 'in-call' }
  if (progress.joined) return { kind: 'ended', removed: REMOVED.test(page.text) }
  if (REFUSED.test(page.text)) return { kind: 'refused', asked: progress.asked }
  if (!progress.guest && page.buttons.some((label) => GUEST.test(label))) return { kind: 'guest' }
  if (page.nameInput && !page.nameValue) return progress.typed ? { kind: 'wait' } : { kind: 'type' }
  if (progress.asked) return { kind: 'wait' }
  const label = page.buttons.find((button) => JOIN.test(button))
  return label ? { kind: 'ask', label } : { kind: 'wait' }
}
