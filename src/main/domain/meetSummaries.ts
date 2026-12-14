import type { SharedSnapshot, SummaryAsk, SummaryAskInput, SummaryAskWhat } from '@shared/types'
import { NOD_FOLDER, REQUESTS_FILE } from './nodVault'

/** Written only by Nod, one file per transcript, with the transcript's file name. */
export const SUMMARIES_FOLDER = `${NOD_FOLDER}/Resumenes`
/** Written only by Anduril: what the user asks Nod to do with a summary, once each. */
export const ASKS_FILE = `${NOD_FOLDER}/Solicitudes.md`
export const MAX_SUMMARIES = 10
const MAX_RECIPIENTS = 10
const MAX_ADDRESS = 254

const NAME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})(\d{2}) ([^|\r\n]+)\.md$/

/** The title and local start of the call a summary is about, from `<YYYY-MM-DD HHMM> <title>.md`; null for another file. */
export function summaryInfo(name: string): { title: string; start: string } | null {
  const match = NAME.exec(name)
  if (!match) return null
  const [y, m, d, h, min] = match.slice(1, 6).map(Number) as [number, number, number, number, number]
  if (h > 23 || min > 59) return null
  const start = new Date(y, m - 1, d, h, min)
  // Date rolls 2026-02-30 over to March: refuse a date that does not exist.
  if (start.getFullYear() !== y || start.getMonth() !== m - 1 || start.getDate() !== d) return null
  return { title: match[6]!.trim(), start: start.toISOString() }
}

/** The names of the most recent summaries among a folder's files, newest first. */
export function latestSummaryFiles(names: readonly string[]): string[] {
  return names
    .filter((name) => summaryInfo(name) !== null)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, MAX_SUMMARIES)
}

const ADDRESS = /^[^\s@,;|<>]+@[^\s@,;|<>]+\.[^\s@,;|<>]+$/

export interface AskContext {
  /** The summaries on screen: a request is only about one of them. */
  files: readonly string[]
  shared: SharedSnapshot | null
}

/** A request as the vault takes it, or an error that says what to fix. */
export function checkAsk(input: SummaryAskInput, context: AskContext): SummaryAskWhat {
  if (!context.files.includes(input.file)) throw new Error('Ese resumen ya no está en el vault.')
  if (input.kind === 'mail') {
    const to = input.to.split(/[\s,;]+/).filter(Boolean)
    if (to.length === 0) throw new Error('Escribe al menos un correo.')
    if (to.length > MAX_RECIPIENTS) throw new Error(`A lo sumo ${MAX_RECIPIENTS} correos.`)
    const wrong = to.find((address) => address.length > MAX_ADDRESS || !ADDRESS.test(address))
    if (wrong !== undefined) throw new Error(`"${wrong.slice(0, 80)}" no es un correo.`)
    return { kind: 'mail', file: input.file, to }
  }
  if (input.listId === undefined) return { kind: 'tasks', file: input.file }
  const { shared } = context
  if (!shared) throw new Error('Inicia sesión en las listas compartidas para pedir tareas de una lista.')
  if (!shared.lists.some((list) => list.id === input.listId && list.accepted))
    throw new Error('Esa lista compartida no existe o no la aceptaste.')
  const assignee = input.assignee?.trim() ?? ''
  if (!assignee) return { kind: 'tasks', file: input.file, listId: input.listId }
  if (!shared.members.some((member) => member.listId === input.listId && member.email === assignee && member.acceptedAt !== null))
    throw new Error(`${assignee.slice(0, 80)} no es miembro de esa lista o no aceptó la invitación.`)
  return { kind: 'tasks', file: input.file, listId: input.listId, assignee }
}

const ASK_ID = /^[\w.-]{1,64}$/
const PREFIX = `${SUMMARIES_FOLDER}/`

/** Reads `Nod/Solicitudes.md` back. A line it cannot read is skipped. */
export function parseAsks(text: string): SummaryAsk[] {
  const asks: SummaryAsk[] = []
  for (const line of text.split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line)?.[1]
    if (item === undefined) continue
    const [id = '', at = '', kind = '', path = '', ...rest] = item.split('|').map((field) => field.trim())
    if (!ASK_ID.test(id) || Number.isNaN(Date.parse(at)) || !path.startsWith(PREFIX)) continue
    const file = path.slice(PREFIX.length)
    if (summaryInfo(file) === null) continue
    if (kind === 'correo') {
      const to = (rest[0] ?? '').split(/[\s,]+/).filter(Boolean)
      if (to.length > 0) asks.push({ id, at, file, kind: 'mail', to })
    } else if (kind === 'pendientes') {
      const [target = '', listId = '', assignee = ''] = rest
      if (target === 'mias') asks.push({ id, at, file, kind: 'tasks' })
      else if (target === 'compartida' && listId) asks.push({ id, at, file, kind: 'tasks', listId, ...(assignee ? { assignee } : {}) })
    }
  }
  return asks
}

function askLine(ask: SummaryAsk): string {
  const head = `- ${ask.id} | ${ask.at} | ${ask.kind === 'mail' ? 'correo' : 'pendientes'} | ${PREFIX}${ask.file}`
  if (ask.kind === 'mail') return `${head} | ${ask.to.join(', ')}`
  return ask.listId === undefined ? `${head} | mias` : `${head} | compartida | ${ask.listId} | ${ask.assignee ?? ''}`.trimEnd()
}

/** Writes `Nod/Solicitudes.md`: what the user asked Nod to do with a call's summary, oldest first. */
export function renderAsks(asks: readonly SummaryAsk[]): string {
  return [
    '# Solicitudes',
    '',
    `Lo escribe Anduril (${ASKS_FILE}). No lo edites. Cada línea es algo que el usuario le pide a Nod hacer una sola vez, con un id que no se repite.`,
    '',
    'Cada línea: id | cuándo | qué | resumen | detalles.',
    'correo: envía ese resumen por correo a las direcciones de los detalles.',
    `pendientes | mias: saca las tareas de ese resumen y créalas para el usuario en ${REQUESTS_FILE}.`,
    `pendientes | compartida | lista | asignado: créalas en esa lista compartida, a cargo de esa persona si hay una, en ${REQUESTS_FILE}.`,
    '',
    ...asks.map(askLine),
    ''
  ].join('\n')
}
