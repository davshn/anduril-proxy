import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Meeting, NodStatus, PendingTask, PendingTaskInput, TaskStatus } from '@shared/types'
import {
  MAIL_FILE,
  MEETINGS_FILE,
  NOD_FOLDER,
  REQUESTS_FILE,
  TASKS_FILE,
  parseMeetings,
  parseRequests,
  renderTasks,
  type TaskRequest
} from '../domain/nodVault'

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

export interface NodSyncDeps {
  git: GitRunner
  /** Anduril's own clone of the vault. It is rebuilt from the remote, so it may be deleted. */
  dir: string
  config: NodConfigRepository
  state: NodStateRepository
  tasks: NodTasks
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
      problems.push(...this.applyRequests(this.read(REQUESTS_FILE) ?? ''))
    } catch (error) {
      problems.push(message(error))
    }

    try {
      await this.pushTasks()
    } catch (error) {
      problems.push(`No se pudieron subir los pendientes: ${message(error)}`)
    }

    return this.publish({
      repoUrl: config.repoUrl,
      lastSync: (this.deps.now?.() ?? new Date()).toISOString(),
      ...(summaryText !== null ? { summary: { text: summaryText.slice(0, MAX_SUMMARY), ...(updatedAt ? { updatedAt } : {}) } } : {}),
      ...(problems.length > 0 ? { error: problems.join(' ') } : {})
    })
  }

  private publishMeetings(): void {
    const text = this.read(MEETINGS_FILE)
    this.deps.meetingsChanged(text === null ? [] : parseMeetings(text))
  }

  /** A link in the vault could point outside the clone: its files are only read and written when they are not links. */
  private plainFile(file: string): string | null {
    const path = join(this.deps.dir, file)
    for (const part of [join(this.deps.dir, NOD_FOLDER), path]) {
      if (existsSync(part) && lstatSync(part).isSymbolicLink()) return null
    }
    return path
  }

  private read(file: string): string | null {
    try {
      const path = this.plainFile(file)
      return path !== null && existsSync(path) ? readFileSync(path, 'utf8') : null
    } catch {
      return null
    }
  }

  /** Applies each request not applied before. A request that fails is not tried again. */
  private applyRequests(text: string): string[] {
    const applied = this.deps.state.load()
    const done = new Set(applied)
    // Also once when Nod wrote the same id twice in the file.
    const fresh = parseRequests(text).filter((request) => !done.has(request.id) && done.add(request.id))
    if (fresh.length === 0) return []
    const problems: string[] = []
    for (const request of fresh) {
      try {
        this.apply(request)
      } catch (error) {
        problems.push(`Pedido ${request.id}: ${message(error)}`)
      }
      applied.push(request.id)
    }
    this.deps.state.save(applied.slice(-MAX_APPLIED))
    this.deps.tasksChanged(this.deps.tasks.list())
    return problems
  }

  private apply(request: TaskRequest): void {
    const { tasks } = this.deps
    if (request.kind === 'create') tasks.save({ name: request.name, project: request.project, description: request.description })
    else if (request.kind === 'edit')
      tasks.save({ id: request.taskId, name: request.name, project: request.project, description: request.description })
    else tasks.setStatus(request.taskId, request.status)
  }

  /** Writes `Nod/Pendientes.md` when the tasks changed, commits it, and pushes what is not pushed. */
  private async pushTasks(): Promise<void> {
    const { git, dir } = this.deps
    const text = renderTasks(this.deps.tasks.list())
    const existing = this.read(TASKS_FILE)
    if (existing === null || !sameText(existing, text)) {
      const path = this.plainFile(TASKS_FILE)
      if (path === null) throw new Error(`${TASKS_FILE} es un enlace a otro lugar; Anduril no escribe ahí.`)
      mkdirSync(join(dir, NOD_FOLDER), { recursive: true })
      writeFileSync(path, text)
    }
    if ((await git(['status', '--porcelain', '--', TASKS_FILE], dir)).trim()) {
      await git(['add', '--', TASKS_FILE], dir)
      await git([...COMMIT_IDENTITY, 'commit', '-m', 'Update Pendientes', '--', TASKS_FILE], dir)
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

  private publish(status: NodStatus): NodStatus {
    this.current = status
    this.deps.changed(status)
    return status
  }
}
