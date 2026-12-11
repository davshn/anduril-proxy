import { createHash } from 'node:crypto'
import { TASK_STATUSES, type Meeting, type PendingTask, type TaskStatus } from '@shared/types'

/** The vault folder Nod and Anduril share. The robot's notes live in `Anduril/`, never here. */
export const NOD_FOLDER = 'Nod'
/** Written only by Nod, rewritten every day. */
export const MAIL_FILE = `${NOD_FOLDER}/Correo.md`
/** Written only by Nod, rewritten every day. */
export const MEETINGS_FILE = `${NOD_FOLDER}/Reuniones.md`
/** Written only by Nod: task changes for Anduril to apply once each. */
export const REQUESTS_FILE = `${NOD_FOLDER}/Pedidos.md`
/** Written only by Anduril: the tasks as they are now, for Nod to read. */
export const TASKS_FILE = `${NOD_FOLDER}/Pendientes.md`

/** The `accountId` of every meeting read from the vault. No account id has this form. */
export const NOD_SOURCE = 'nod'

const MAX_TITLE = 200
const MAX_LOCATION = 200
const MAX_LINK = 2000

export type TaskRequest =
  | { id: string; kind: 'create'; name: string; project: string; description: string }
  | { id: string; kind: 'edit'; taskId: string; name: string; project: string; description: string }
  | { id: string; kind: 'status'; taskId: string; status: TaskStatus }

/** `- ` or `* ` list items, the only lines Nod's files carry data on. */
function listItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => /^\s*[-*]\s+(.*)$/.exec(line)?.[1]?.trim())
    .filter((item): item is string => item !== undefined && item !== '')
}

function fields(item: string): string[] {
  return item.split('|').map((field) => field.trim())
}

function localTime(date: string, hour: string, minute: string): Date | null {
  const [y, m, d] = date.split('-').map(Number)
  const h = Number(hour)
  const min = Number(minute)
  if (h > 23 || min > 59) return null
  const value = new Date(y!, m! - 1, d!, h, min)
  // Date rolls 2026-02-30 over to March: refuse a date that does not exist.
  if (value.getFullYear() !== y || value.getMonth() !== m! - 1 || value.getDate() !== d) return null
  return value
}

function httpsLink(value: string): string | undefined {
  if (!value || value.length > MAX_LINK) return undefined
  try {
    return new URL(value).protocol === 'https:' ? value : undefined
  } catch {
    return undefined
  }
}

const MEETING = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/

/**
 * Reads `Nod/Reuniones.md`: `- YYYY-MM-DD HH:MM-HH:MM | title | link | location`, in local time.
 * A line it cannot read is skipped, so one mistake never hides the other meetings.
 */
export function parseMeetings(text: string): Meeting[] {
  const meetings = new Map<string, Meeting>()
  for (const item of listItems(text)) {
    const [when = '', title = '', link = '', ...rest] = fields(item)
    const match = MEETING.exec(when)
    if (!match || !title || title.length > MAX_TITLE) continue
    const [, date = '', startH = '', startM = '', endH = '', endM = ''] = match
    const start = localTime(date, startH, startM)
    const end = localTime(date, endH, endM)
    if (!start || !end) continue
    // An end at or before the start is the next day: 23:30-00:30.
    if (end <= start) end.setDate(end.getDate() + 1)
    const location = rest.join(' | ').trim().slice(0, MAX_LOCATION)
    const id = `${NOD_SOURCE}:${createHash('sha256').update(`${start.toISOString()}|${title}`).digest('hex').slice(0, 16)}`
    const safeLink = httpsLink(link)
    meetings.set(id, {
      id,
      accountId: NOD_SOURCE,
      title,
      start: start.toISOString(),
      end: end.toISOString(),
      ...(safeLink ? { link: safeLink } : {}),
      ...(location ? { location } : {})
    })
  }
  return [...meetings.values()]
}

const REQUEST_ID = /^[\w.-]{1,64}$/
const STATUSES = new Set<string>(TASK_STATUSES)

/**
 * Reads `Nod/Pedidos.md`, one request per line with an id Nod never reuses:
 * `- <id> | nueva | name | project | description`,
 * `- <id> | editar | <task id> | name | project | description`,
 * `- <id> | estado | <task id> | <status>`. A line it cannot read is skipped.
 */
export function parseRequests(text: string): TaskRequest[] {
  const requests: TaskRequest[] = []
  for (const item of listItems(text)) {
    const [id = '', kind = '', ...rest] = fields(item)
    if (!REQUEST_ID.test(id)) continue
    if (kind === 'nueva') {
      const [name = '', project = '', ...description] = rest
      if (name) requests.push({ id, kind: 'create', name, project, description: description.join(' | ') })
    } else if (kind === 'editar') {
      const [taskId = '', name = '', project = '', ...description] = rest
      if (taskId && name) requests.push({ id, kind: 'edit', taskId, name, project, description: description.join(' | ') })
    } else if (kind === 'estado') {
      const [taskId = '', status = ''] = rest
      if (taskId && STATUSES.has(status)) requests.push({ id, kind: 'status', taskId, status: status as TaskStatus })
    }
  }
  return requests
}

const oneLine = (value: string): string => value.replace(/\s*\r?\n\s*/g, ' ').trim()

/** Writes `Nod/Pendientes.md`: the same tasks always give the same text, so git sees no change. */
export function renderTasks(tasks: readonly PendingTask[]): string {
  const lines = tasks.map(
    (task) => `- ${task.id} | ${task.status} | ${oneLine(task.name)} | ${oneLine(task.project)} | ${oneLine(task.description)}`
  )
  return [
    '# Pendientes',
    '',
    `Lo escribe Anduril. No lo edites: para crear o cambiar tareas, escribe en ${REQUESTS_FILE}.`,
    '',
    'Cada línea: id | estado | nombre | proyecto | descripción. Estados: todo, started, in-progress, paused, done.',
    '',
    ...lines,
    ''
  ].join('\n')
}
