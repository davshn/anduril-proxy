import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type {
  Meeting,
  MeetingSummary,
  NodStatus,
  PendingTask,
  PendingTaskInput,
  SharedAction,
  SharedActionResult,
  SharedState,
  SummaryAskInput,
  SummaryAskWhat,
  TaskStatus
} from '@shared/types'
import { ASKS_FILE, SUMMARIES_FOLDER, checkAsk, latestSummaryFiles, parseAsks, renderAsks, summaryInfo } from '../domain/meetSummaries'
import {
  MAIL_FILE,
  MEETINGS_FILE,
  NOD_FOLDER,
  REQUESTS_FILE,
  SHARED_FILE,
  TASKS_FILE,
  parseMeetings,
  parseRequests,
  renderShared,
  renderTasks,
  type TaskRequest
} from '../domain/nodVault'
import { sharedTaskInput, type SharedTaskMessages } from './sharedTaskInput'

/** Runs `git <args>` in `cwd` and returns its output; throws with git's message when it fails. */
export type GitRunner = (args: string[], cwd: string) => Promise<string>

export interface NodConfig {
  repoUrl: string
}

export interface NodConfigRepository {
  load(): NodConfig | null
  save(config: NodConfig | null): void
}

/** The ids of the requests already applied, so each one changes the tasks only once. */
export interface NodStateRepository {
  load(): string[]
  save(applied: string[]): void
}

export interface NodTasks {
  list(): PendingTask[]
  save(input: PendingTaskInput): PendingTask[]
  setStatus(id: string, status: TaskStatus): PendingTask[]
}

/** The shared lists, through the same changes the screens and Claude use. */
export interface NodShared {
  state(): SharedState
  apply(action: SharedAction): Promise<SharedActionResult>
}

export interface NodSyncDeps {
  git: GitRunner
  /** Anduril's own clone of the vault. It is rebuilt from the remote, so it may be deleted. */
  dir: string
  config: NodConfigRepository
  state: NodStateRepository
  tasks: NodTasks
  shared?: NodShared
  meetingsChanged(meetings: Meeting[]): void
  tasksChanged(tasks: PendingTask[]): void
  changed(status: NodStatus): void
  intervalMs?: number
  now?: () => Date
}

export const NOD_POLL_MS = 2 * 60_000
/** Nod rewrites the summary daily; past this it is not a summary any more. */
const MAX_SUMMARY = 200_000
/** Enough for years of requests; the oldest ids go first. */
const MAX_APPLIED = 5000
const COMMIT_IDENTITY = ['-c', 'user.name=Anduril', '-c', 'user.email=anduril@localhost']
/** The files Anduril writes for Nod to read. */
const WRITTEN = [TASKS_FILE, SHARED_FILE]
const MAX_TRANSCRIPT_COPIES = 50
/** A summary is a short text; past this it is cut. */
const MAX_CALL_SUMMARY = 20_000
/** The oldest requests leave the file first. */
const MAX_ASKS = 200
const NO_VAULT = 'El vault de Nod no está configurado.'

interface QueuedAsk {
  ask: SummaryAskWhat
  resolve: () => void
  reject: (error: Error) => void
}

interface QueuedTranscript {
  fileFor: (copy: number) => string
  text: string
  resolve: (file: string) => void
  reject: (error: Error) => void
}

const SHARED_MESSAGES: SharedTaskMessages = {
  unknownTask: `Esa tarea compartida no existe. Mira los ids en ${SHARED_FILE}.`,
  unknownList: `Esa lista compartida no existe o no la aceptaste. Mira los ids en ${SHARED_FILE}.`,
  needsListAndName: 'Una tarea compartida nueva necesita lista y nombre.',
  ambiguousAssignee: (query, people) => `Más de un miembro coincide con "${query}": ${people}.`,
  unknownAssignee: (list, query, people) =>
    `Ningún miembro de "${list}" que aceptó la invitación coincide con "${query}". Miembros: ${people}.`
}
const NO_SHARED_SESSION = 'Anduril no tiene sesión en las listas compartidas; lo aplicará cuando la tenga.'

/** A shared request that could not reach the lists: it stays in Pedidos.md and runs on a later sync. */
class TryLater extends Error {}

const REPO_URL = /^(https:\/\/[^\s]+|git@[\w.-]+:[\w./~-]+)$/

export function checkRepoUrl(url: string): string {
  const trimmed = url.trim()
  if (!REPO_URL.test(trimmed)) throw new Error('Escribe la dirección del repositorio, como https://github.com/usuario/anduril-notes.git.')
  // The address is stored as plain text and shown in Ajustes: a token in it would leak there.
  if (trimmed.startsWith('https://')) {
    const parsed = URL.canParse(trimmed) ? new URL(trimmed) : null
    if (!parsed || parsed.username || parsed.password)
      throw new Error('Escribe la dirección sin usuario ni token: Git usa las credenciales que ya guardaste.')
  }
  return trimmed
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const sameText = (a: string, b: string): boolean => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')

/**
 * Keeps Anduril's clone of the vault in step with GitHub: reads what Nod wrote (the mail summary,
 * the meetings, the task requests) and writes the tasks back for Nod to read.
 */
export class NodSync {
  private current: NodStatus
  private running: Promise<NodStatus> | null = null
  private again: Promise<NodStatus> | null = null
  private timer: NodeJS.Timeout | null = null
  private transcripts: QueuedTranscript[] = []
  private asks: QueuedAsk[] = []

  constructor(private readonly deps: NodSyncDeps) {
    this.current = { repoUrl: deps.config.load()?.repoUrl ?? null }
  }

  status(): NodStatus {
    return this.current
  }

  start(): void {
    if (this.timer) return
    void this.refresh()
    this.timer = setInterval(() => void this.refresh(), this.deps.intervalMs ?? NOD_POLL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Sets the vault's remote, or turns the vault off with null, then syncs. */
  async setRepo(url: string | null): Promise<NodStatus> {
    const repoUrl = url === null ? null : checkRepoUrl(url)
    // Wait for the running sync and the one queued after it: they may be writing into the clone.
    while (this.running || this.again) await (this.again ?? this.running)?.catch(() => undefined)
    if (repoUrl !== this.deps.config.load()?.repoUrl) {
      rmSync(this.deps.dir, { recursive: true, force: true })
      this.deps.config.save(repoUrl === null ? null : { repoUrl })
    }
    return await this.refresh()
  }

  /**
   * Writes a call transcript to the first free `fileFor(copy)` in the vault, commits it and pushes it
   * with the next sync. Resolves with the file once it is committed.
   */
  saveTranscript(fileFor: (copy: number) => string, text: string): Promise<string> {
    if (!this.deps.config.load()) return Promise.reject(new Error(NO_VAULT))
    const saved = new Promise<string>((resolve, reject) => this.transcripts.push({ fileFor, text, resolve, reject }))
    void this.refresh()
    return saved
  }

  /**
   * Asks Nod to mail a call's summary or turn it into tasks: adds a line to `Nod/Solicitudes.md`,
   * commits it and pushes it. Resolves with the status once the request is in the file.
   */
  async askNod(input: SummaryAskInput): Promise<NodStatus> {
    if (!this.deps.config.load()) throw new Error(NO_VAULT)
    const ask = checkAsk(input, {
      files: (this.current.summaries ?? []).map((summary) => summary.file),
      shared: this.deps.shared?.state().snapshot ?? null
    })
    const written = new Promise<void>((resolve, reject) => this.asks.push({ ask, resolve, reject }))
    const [, status] = await Promise.all([written, this.refresh()])
    return status
  }

  /** Syncs now. A call during a sync runs one more after it, so a task edited meanwhile is pushed. */
  refresh(): Promise<NodStatus> {
    if (this.running) {
      this.again ??= this.running.then(() => {
        this.again = null
        return this.refresh()
      })
      return this.again
    }
    this.running = this.sync().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async sync(): Promise<NodStatus> {
    const config = this.deps.config.load()
    if (!config) {
      this.failQueued(new Error(NO_VAULT))
      if (this.current.repoUrl !== null || this.current.summary) this.deps.meetingsChanged([])
      return this.publish({ repoUrl: null })
    }
    const { git, dir } = this.deps
    const problems: string[] = []
    try {
      if (existsSync(join(dir, '.git'))) {
        // A pull can take a while, or hang until it times out: remind of what is already here.
        this.publishMeetings()
      } else {
        // What a failed or cut-short clone left behind would make git refuse to clone again.
        rmSync(dir, { recursive: true, force: true })
        mkdirSync(dirname(dir), { recursive: true })
        await git(['clone', '--', config.repoUrl, dir], dirname(dir))
      }
    } catch (error) {
      rmSync(join(dir, '.git'), { recursive: true, force: true })
      this.failQueued(new Error(`No se pudo clonar el vault: ${message(error)}`))
      return this.publish({ ...this.current, repoUrl: config.repoUrl, error: `No se pudo clonar el vault: ${message(error)}` })
    }
    try {
      await git(['pull', '--rebase'], dir)
    } catch (error) {
      await git(['rebase', '--abort'], dir).catch(() => undefined)
      problems.push(`No se pudo traer el vault: ${message(error)}`)
    }

    const summaryText = this.read(MAIL_FILE)
    const updatedAt = summaryText === null ? '' : (await git(['log', '-1', '--format=%cI', '--', MAIL_FILE], dir).catch(() => '')).trim()
    this.publishMeetings()
    try {
      problems.push(...(await this.applyRequests(this.read(REQUESTS_FILE) ?? '')))
    } catch (error) {
      problems.push(message(error))
    }

    await this.writeTranscripts()
    await this.writeAsks()
    try {
      await this.pushTasks()
    } catch (error) {
      problems.push(`No se pudieron subir los pendientes: ${message(error)}`)
    }

    return this.publish({
      repoUrl: config.repoUrl,
      lastSync: (this.deps.now?.() ?? new Date()).toISOString(),
      ...(summaryText !== null ? { summary: { text: summaryText.slice(0, MAX_SUMMARY), ...(updatedAt ? { updatedAt } : {}) } } : {}),
      ...this.readSummaries(),
      ...(problems.length > 0 ? { error: problems.join(' ') } : {})
    })
  }

  /** Nod's latest call summaries and what Anduril asked of Nod about them, as the clone holds them now. */
  private readSummaries(): Pick<NodStatus, 'summaries' | 'asks'> {
    const folder = this.plainFile(SUMMARIES_FOLDER)
    let names: string[] = []
    try {
      if (folder !== null && existsSync(folder)) names = readdirSync(folder)
    } catch {
      // Not a folder: Nod has no summaries here.
    }
    const summaries = latestSummaryFiles(names).flatMap((file): MeetingSummary[] => {
      const info = summaryInfo(file)
      const text = this.read(`${SUMMARIES_FOLDER}/${file}`)
      return info === null || text === null ? [] : [{ file, ...info, text: text.slice(0, MAX_CALL_SUMMARY) }]
    })
    const asks = parseAsks(this.read(ASKS_FILE) ?? '')
    return { ...(summaries.length > 0 ? { summaries } : {}), ...(asks.length > 0 ? { asks } : {}) }
  }

  private publishMeetings(): void {
    const text = this.read(MEETINGS_FILE)
    this.deps.meetingsChanged(text === null ? [] : parseMeetings(text))
  }

  /** A link in the vault could point outside the clone: its files are only read and written when no part of their path is a link. */
  private plainFile(file: string): string | null {
    const parts = file.split('/')
    for (let depth = 1; depth <= parts.length; depth++) {
      const part = join(this.deps.dir, ...parts.slice(0, depth))
      if (existsSync(part) && lstatSync(part).isSymbolicLink()) return null
    }
    return join(this.deps.dir, file)
  }

  /** Writes and commits each queued transcript; the push that follows sends them. */
  private async writeTranscripts(): Promise<void> {
    const { git, dir } = this.deps
    for (const item of this.transcripts.splice(0)) {
      try {
        let file = item.fileFor(1)
        for (let copy = 2; ; copy++) {
          const path = this.plainFile(file)
          if (path === null) throw new Error(`${file} es un enlace a otro lugar; Anduril no escribe ahí.`)
          if (!existsSync(path)) break
          if (copy > MAX_TRANSCRIPT_COPIES) throw new Error(`Ya hay ${MAX_TRANSCRIPT_COPIES} transcripciones de esa reunión.`)
          file = item.fileFor(copy)
        }
        const path = join(dir, file)
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, item.text, { flag: 'wx' })
        await git(['add', '--', file], dir)
        await git([...COMMIT_IDENTITY, 'commit', '-m', 'Add a call transcript', '--', file], dir)
        item.resolve(file)
      } catch (error) {
        item.reject(error instanceof Error ? error : new Error(String(error)))
      }
    }
  }

  /** Adds the queued requests to `Nod/Solicitudes.md` and commits it; the push that follows sends it. */
  private async writeAsks(): Promise<void> {
    const queued = this.asks.splice(0)
    if (queued.length === 0) return
    const { git, dir } = this.deps
    try {
      const at = this.deps.now?.() ?? new Date()
      const asks = parseAsks(this.read(ASKS_FILE) ?? '')
      const used = new Set(asks.map((ask) => ask.id))
      for (const { ask } of queued) {
        let id = ''
        for (let n = asks.length + 1; !id || used.has(id); n++) id = `s-${at.getTime().toString(36)}-${n}`
        used.add(id)
        asks.push({ ...ask, id, at: at.toISOString() })
      }
      this.write(ASKS_FILE, renderAsks(asks.slice(-MAX_ASKS)))
      await git(['add', '--', ASKS_FILE], dir)
      await git([...COMMIT_IDENTITY, 'commit', '-m', 'Add a request for Nod', '--', ASKS_FILE], dir)
      for (const item of queued) item.resolve()
    } catch (error) {
      for (const item of queued) item.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }

  private failQueued(error: Error): void {
    for (const item of this.transcripts.splice(0)) item.reject(error)
    for (const item of this.asks.splice(0)) item.reject(error)
  }

  private read(file: string): string | null {
    try {
      const path = this.plainFile(file)
      return path !== null && existsSync(path) ? readFileSync(path, 'utf8') : null
    } catch {
      return null
    }
  }

  /**
   * Applies each request not applied before. A request that fails is not tried again, except a
   * shared one that could not reach the lists, which waits for a later sync.
   */
  private async applyRequests(text: string): Promise<string[]> {
    const applied = this.deps.state.load()
    const done = new Set(applied)
    // Also once when Nod wrote the same id twice in the file.
    const fresh = parseRequests(text).filter((request) => !done.has(request.id) && done.add(request.id))
    if (fresh.length === 0) return []
    const problems: string[] = []
    let localChanged = false
    for (const request of fresh) {
      try {
        if (request.kind === 'create' || request.kind === 'edit' || request.kind === 'status') {
          localChanged = true
          this.apply(request)
        } else {
          await this.applyShared(request)
        }
      } catch (error) {
        problems.push(`Pedido ${request.id}: ${message(error)}`)
        if (error instanceof TryLater) continue
      }
      applied.push(request.id)
    }
    this.deps.state.save(applied.slice(-MAX_APPLIED))
    if (localChanged) this.deps.tasksChanged(this.deps.tasks.list())
    return problems
  }

  private apply(request: TaskRequest & { kind: 'create' | 'edit' | 'status' }): void {
    const { tasks } = this.deps
    if (request.kind === 'create') tasks.save({ name: request.name, project: request.project, description: request.description })
    else if (request.kind === 'edit')
      tasks.save({ id: request.taskId, name: request.name, project: request.project, description: request.description })
    else tasks.setStatus(request.taskId, request.status)
  }

  private async applyShared(request: TaskRequest & { kind: 'shared-create' | 'shared-edit' | 'shared-status' }): Promise<void> {
    const snapshot = this.deps.shared?.state().snapshot
    if (!this.deps.shared || !snapshot) throw new TryLater(NO_SHARED_SESSION)
    const action: SharedAction =
      request.kind === 'shared-status'
        ? { type: 'setTaskStatus', taskId: request.taskId, status: request.status }
        : {
            type: 'saveTask',
            task: sharedTaskInput(
              snapshot,
              request.kind === 'shared-create'
                ? { listId: request.listId, name: request.name, assignee: request.assignee, description: request.description }
                : { id: request.taskId, name: request.name, assignee: request.assignee, description: request.description },
              SHARED_MESSAGES
            )
          }
    const result = await this.deps.shared.apply(action)
    if (result.ok) return
    const error = result.error ?? 'No se guardó el cambio.'
    throw result.retry ? new TryLater(error) : new Error(error)
  }

  /**
   * Writes `Nod/Pendientes.md` and `Nod/Compartidas.md` when they changed, commits them, and
   * pushes what is not pushed.
   */
  private async pushTasks(): Promise<void> {
    const { git, dir } = this.deps
    this.write(TASKS_FILE, renderTasks(this.deps.tasks.list()))
    this.write(SHARED_FILE, renderShared(this.deps.shared?.state().snapshot ?? null))
    if ((await git(['status', '--porcelain', '--', ...WRITTEN], dir)).trim()) {
      await git(['add', '--', ...WRITTEN], dir)
      await git([...COMMIT_IDENTITY, 'commit', '-m', 'Update Pendientes', '--', ...WRITTEN], dir)
    }
    let unpushed: number
    try {
      unpushed = Number((await git(['rev-list', '--count', '@{u}..HEAD'], dir)).trim())
    } catch {
      // A clone of an empty vault has no upstream yet: the first push sets it.
      await git(['push', '-u', 'origin', 'HEAD'], dir)
      return
    }
    if (unpushed === 0) return
    try {
      await git(['push'], dir)
    } catch {
      // GitHub moved on since the pull (notes-sync pushed): take its commits and push once more.
      try {
        await git(['pull', '--rebase'], dir)
      } catch (error) {
        await git(['rebase', '--abort'], dir).catch(() => undefined)
        throw error
      }
      await git(['push'], dir)
    }
  }

  private write(file: string, text: string): void {
    const existing = this.read(file)
    if (existing !== null && sameText(existing, text)) return
    const path = this.plainFile(file)
    if (path === null) throw new Error(`${file} es un enlace a otro lugar; Anduril no escribe ahí.`)
    mkdirSync(join(this.deps.dir, NOD_FOLDER), { recursive: true })
    writeFileSync(path, text)
  }

  private publish(status: NodStatus): NodStatus {
    this.current = status
    this.deps.changed(status)
    return status
  }
}
