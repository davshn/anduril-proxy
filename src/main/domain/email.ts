import type { EmailSummary } from '@shared/types'

/** The subset of a Gmail API message (format=full) that Anduril reads. */
export interface GmailPartLike {
  mimeType?: string | null
  headers?: Array<{ name?: string | null; value?: string | null }> | null
  body?: { data?: string | null } | null
  parts?: GmailPartLike[] | null
}

export interface GmailMessageLike {
  id?: string | null
  threadId?: string | null
  snippet?: string | null
  internalDate?: string | null
  payload?: GmailPartLike | null
}

export interface ParsedEmail {
  summary: EmailSummary
  bodyText: string
  replyTo: string
  messageId?: string
  references?: string
}

function header(part: GmailPartLike | null | undefined, name: string): string | undefined {
  const wanted = name.toLowerCase()
  const found = part?.headers?.find((h) => h.name?.toLowerCase() === wanted)
  return found?.value ?? undefined
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data, 'base64url').toString('utf8')
}

function findPart(part: GmailPartLike | null | undefined, mimeType: string): GmailPartLike | undefined {
  if (!part) return undefined
  if (part.mimeType === mimeType && part.body?.data) return part
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType)
    if (found) return found
  }
  return undefined
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** Decodes a numeric entity; out-of-range values become U+FFFD instead of throwing. */
function codePoint(value: number): string {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '�'
}

/** Longest HTML body Anduril reads; the rest of a longer one is ignored. */
export const MAX_HTML_CHARS = 1_000_000

/** Longest sender, reply address or subject Anduril keeps. */
export const MAX_HEADER_CHARS = 2000

/**
 * Replaces style and script blocks with a space; a block that never closes is left for dropTags.
 * Email HTML comes from outside senders, so this and dropTags read the text once: a pattern that
 * rescans the rest of the body at every `<` would freeze Anduril on a crafted message.
 */
function dropBlocks(html: string): string {
  const opening = /<(style|script)/gi
  const neverCloses = new Set<string>()
  const out: string[] = []
  let at = 0
  for (let match = opening.exec(html); match; match = opening.exec(html)) {
    const name = (match[1] ?? '').toLowerCase()
    if (neverCloses.has(name)) continue
    const tagEnd = html.indexOf('>', opening.lastIndex)
    if (tagEnd < 0) break
    const closing = new RegExp(`</${name}>`, 'gi')
    closing.lastIndex = tagEnd + 1
    const closed = closing.exec(html)
    if (!closed) {
      // Nothing closes this block from here on, so no later search can find a closing tag either.
      neverCloses.add(name)
      continue
    }
    out.push(html.slice(at, match.index), ' ')
    at = closed.index + closed[0].length
    opening.lastIndex = at
  }
  out.push(html.slice(at))
  return out.join('')
}

/** Replaces every `<...>` with a space. A `<` that never closes and an empty `<>` stay as text. */
function dropTags(html: string): string {
  const out: string[] = []
  let at = 0
  while (at < html.length) {
    const open = html.indexOf('<', at)
    const close = open < 0 ? -1 : html.indexOf('>', open + 1)
    if (close < 0) break
    if (close === open + 1) {
      out.push(html.slice(at, close))
      at = close
      continue
    }
    out.push(html.slice(at, open), ' ')
    at = close + 1
  }
  out.push(html.slice(at))
  return out.join('')
}

export function htmlToText(html: string): string {
  return dropTags(dropBlocks(html.slice(0, MAX_HTML_CHARS)).replace(/<br\s*\/?>/gi, '\n'))
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) return codePoint(parseInt(entity.slice(2), 16))
      if (entity.startsWith('#')) return codePoint(parseInt(entity.slice(1), 10))
      return ENTITIES[entity.toLowerCase()] ?? match
    })
    .replace(/[ \t\u00a0]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
}

/** A header value cut to MAX_HEADER_CHARS, so no later pattern runs over an oversized one. */
export function boundedHeader(value: string): string {
  return value.slice(0, MAX_HEADER_CHARS)
}

/** Opens the message in Gmail on the web, signed in as `mailbox` even when several accounts are. */
export function gmailWebLink(id: string, mailbox: string): string {
  return `https://mail.google.com/mail/?authuser=${encodeURIComponent(mailbox)}#all/${encodeURIComponent(id)}`
}

/**
 * Maps a Gmail message to a ParsedEmail that belongs to `accountId`. With the account's
 * `mailbox` address the summary also links to the message in Gmail on the web.
 */
export function parseMessage(message: GmailMessageLike, accountId: string, mailbox?: string): ParsedEmail {
  const payload = message.payload
  const from = boundedHeader(header(payload, 'From') ?? '(Remitente desconocido)')
  const internal = Number(message.internalDate)

  const plain = findPart(payload, 'text/plain')
  const html = findPart(payload, 'text/html')
  let bodyText = ''
  if (plain?.body?.data) bodyText = decodeBase64Url(plain.body.data).trim()
  else if (html?.body?.data) bodyText = htmlToText(decodeBase64Url(html.body.data))

  const replyTo = boundedHeader(header(payload, 'Reply-To') ?? from)
  const parsed: ParsedEmail = {
    summary: {
      id: message.id ?? '',
      accountId,
      threadId: message.threadId ?? '',
      from,
      subject: boundedHeader(header(payload, 'Subject')?.trim() || '(Sin asunto)'),
      snippet: message.snippet ?? '',
      receivedAt: new Date(Number.isFinite(internal) && internal > 0 ? internal : Date.now()).toISOString(),
      replyTo
    },
    bodyText,
    replyTo
  }
  if (message.id && mailbox) parsed.summary.webLink = gmailWebLink(message.id, mailbox)
  const messageId = header(payload, 'Message-ID')
  const references = header(payload, 'References')
  if (messageId) parsed.messageId = messageId
  if (references) parsed.references = references
  return parsed
}

export function replySubject(subject: string): string {
  const trimmed = subject.trim()
  if (/^re:/i.test(trimmed)) return trimmed
  return trimmed ? `Re: ${trimmed}` : 'Re:'
}

export interface ReplyDraft {
  to: string
  subject: string
  body: string
  inReplyTo?: string
  references?: string
}

/** Removes CR/LF so a header value can never start a new header. */
function headerValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function encodeHeaderWord(value: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7f]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
}

/** Builds an RFC 2822 reply, base64url-encoded as the Gmail API `raw` field expects. */
export function buildReplyRaw(draft: ReplyDraft): string {
  const headers = [
    `To: ${headerValue(draft.to)}`,
    `Subject: ${encodeHeaderWord(headerValue(replySubject(draft.subject)))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64'
  ]
  if (draft.inReplyTo) {
    const inReplyTo = headerValue(draft.inReplyTo)
    const chain = [draft.references ? headerValue(draft.references) : '', inReplyTo].filter(Boolean).join(' ')
    headers.push(`In-Reply-To: ${inReplyTo}`, `References: ${chain}`)
  }
  const body = Buffer.from(draft.body, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n')
  return Buffer.from(`${headers.join('\r\n')}\r\n\r\n${body}`, 'utf8').toString('base64url')
}
