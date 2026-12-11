import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NodSync, type GitRunner, type NodConfig } from '../src/main/app/nodSync'
import { TaskList, type TasksRepository } from '../src/main/app/tasks'
import { MAIL_FILE, MEETINGS_FILE, REQUESTS_FILE, TASKS_FILE } from '../src/main/domain/nodVault'
import type { PendingTask } from '../src/shared/types'

const URL_A = 'https://github.com/user/anduril-notes.git'
const URL_B = 'git@github.com:user/other-vault.git'

/** A GitHub remote and the git commands NodSync runs against Anduril's clone of it. */
function fakeGit(dir: () => string) {
  const remote: Record<string, string> = {}
  const calls: string[][] = []
  const fail = { pull: false, pushOnce: false, clone: false, pullAfterPush: false, upstream: true }
  let pushRejected = false
  let committed: string | null = null
  let unpushed = 0
  const local = (file: string): string => join(dir(), file)
  const pullRemote = (): void => {
    for (const file of [MAIL_FILE, MEETINGS_FILE, REQUESTS_FILE]) {
      if (file in remote) {
        mkdirSync(dirname(local(file)), { recursive: true })
        writeFileSync(local(file), remote[file]!)
      } else if (existsSync(local(file))) rmSync(local(file))
    }
  }
  const git: GitRunner = async (args) => {
    calls.push(args)
    const command = [...args]
    while (command[0] === '-c') command.splice(0, 2)
    switch (command[0]) {
      case 'clone':
        if (fail.clone) {
          // A clone cut short leaves a partial .git behind.
          mkdirSync(join(command[3]!, '.git'), { recursive: true })
          throw new Error('Repository not found')
        }
        // Like git: a clone never goes into a folder that is not empty.
        if (existsSync(command[3]!) && readdirSync(command[3]!).length > 0) throw new Error('destination path already exists')
        mkdirSync(join(command[3]!, '.git'), { recursive: true })
        pullRemote()
        return ''
      case 'pull':
        if (fail.pull) throw new Error('CONFLICT')
        if (pushRejected && fail.pullAfterPush) throw new Error('CONFLICT after push')
        pullRemote()
        return ''
      case 'log':
        return '2026-12-11T07:00:00-05:00\n'
      case 'status': {
        const now = existsSync(local(TASKS_FILE)) ? readFileSync(local(TASKS_FILE), 'utf8') : null
        return now !== committed ? ` M ${TASKS_FILE}\n` : ''
      }
      case 'commit':
        committed = readFileSync(local(TASKS_FILE), 'utf8')
        unpushed += 1
        return ''
      case 'rev-list':
        if (!fail.upstream) throw new Error('no upstream configured')
        return `${unpushed}\n`
      case 'push':
        if (fail.pushOnce) {
          fail.pushOnce = false
          pushRejected = true
          throw new Error('rejected: fetch first')
        }
        remote[TASKS_FILE] = committed ?? ''
        unpushed = 0
        return ''
      default:
        return ''
    }
  }
  const ran = (name: string): string[][] => calls.filter((args) => args.includes(name))
  return { git, remote, calls, fail, ran }
}

class MemoryRepo implements TasksRepository {
  tasks: PendingTask[] = []
  load(): PendingTask[] {
    return this.tasks
  }
  save(tasks: PendingTask[]): void {
    this.tasks = tasks
  }
}

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nod-sync-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function setup(repoUrl: string | null = URL_A) {
  const dir = join(root, 'nod-vault')
  const remote = fakeGit(() => dir)
  let config: NodConfig | null = repoUrl ? { repoUrl } : null
  let applied: string[] = []
  let ids = 0
  const tasks = new TaskList(new MemoryRepo(), { newId: () => `t-${++ids}`, now: () => new Date('2026-12-11T10:00:00Z') })
  const deps = {
    git: remote.git,
    dir,
    config: { load: () => config, save: (next: NodConfig | null) => (config = next) },
    state: { load: () => [...applied], save: (next: string[]) => (applied = next) },
    tasks,
    meetingsChanged: vi.fn(),
    tasksChanged: vi.fn(),
    changed: vi.fn(),
    now: () => new Date('2026-12-11T12:00:00Z')
  }
  return { sync: new NodSync(deps), deps, remote, tasks, dir, applied: () => applied }
}

describe('NodSync', () => {
  it('does nothing while the vault is not set up', async () => {
    const { sync, remote, deps } = setup(null)
    expect(await sync.refresh()).toEqual({ repoUrl: null })
    expect(remote.calls).toEqual([])
    expect(deps.meetingsChanged).not.toHaveBeenCalled()
  })

  it("clones the vault and reads Nod's summary and meetings", async () => {
    const { sync, remote, deps } = setup()
    remote.remote[MAIL_FILE] = '# Correo de hoy\n\nTres correos importantes.'
    remote.remote[MEETINGS_FILE] = '- 2026-12-11 10:00-10:30 | Daily | https://meet.google.com/abc |'
    const status = await sync.refresh()
    expect(remote.ran('clone')).toEqual([['clone', '--', URL_A, deps.dir]])
    expect(status).toEqual({
      repoUrl: URL_A,
      lastSync: '2026-12-11T12:00:00.000Z',
      summary: { text: '# Correo de hoy\n\nTres correos importantes.', updatedAt: '2026-12-11T07:00:00-05:00' }
    })
    expect(deps.changed).toHaveBeenLastCalledWith(status)
    const meetings = deps.meetingsChanged.mock.lastCall?.[0]
    expect(meetings).toHaveLength(1)
    expect(meetings[0]).toMatchObject({ accountId: 'nod', title: 'Daily', link: 'https://meet.google.com/abc' })
  })

  it('shows no meetings when Nod has not written the file', async () => {
    const { sync, deps } = setup()
    await sync.refresh()
    expect(deps.meetingsChanged).toHaveBeenLastCalledWith([])
  })

  it('applies each request once, then writes, commits and pushes the tasks', async () => {
    const { sync, remote, deps, tasks } = setup()
    remote.remote[REQUESTS_FILE] = '- r1 | nueva | Llamar al banco | Personal | Antes de las 5\n- r2 | nueva | Comprar pan'
    await sync.refresh()
    remote.remote[REQUESTS_FILE] += '\n- r3 | estado | t-1 | done\n- r4 | editar | t-2 | Comprar pan integral | Casa |'
    await sync.refresh()
    await sync.refresh()

    expect(tasks.list()).toMatchObject([
      { id: 't-1', name: 'Llamar al banco', project: 'Personal', description: 'Antes de las 5', status: 'done' },
      { id: 't-2', name: 'Comprar pan integral', project: 'Casa', description: '', status: 'todo' }
    ])
    expect(deps.tasksChanged).toHaveBeenCalledTimes(2)
    expect(deps.tasksChanged).toHaveBeenLastCalledWith(tasks.list())
    const pushed = remote.remote[TASKS_FILE]!
    expect(pushed).toContain('- t-1 | done | Llamar al banco | Personal | Antes de las 5')
    expect(pushed).toContain('- t-2 | todo | Comprar pan integral | Casa | ')
    // One commit per sync that changed the tasks, none for the sync that changed nothing.
    expect(remote.ran('commit')).toHaveLength(2)
    expect(remote.ran('commit')[0]?.slice(0, 4)).toEqual(['-c', 'user.name=Anduril', '-c', 'user.email=anduril@localhost'])
    expect(remote.ran('push')).toHaveLength(2)
  })

  it('applies an id once even when Nod wrote it twice in the file', async () => {
    const { sync, remote, tasks } = setup()
    remote.remote[REQUESTS_FILE] = '- a1 | nueva | X | p | d\n- a1 | nueva | X | p | d\n- a1 | estado | t-1 | done'
    await sync.refresh()
    expect(tasks.list()).toMatchObject([{ id: 't-1', name: 'X', status: 'todo' }])
  })

  it('pushes the tasks the first time even with no requests, so Nod can read them', async () => {
    const { sync, remote } = setup()
    await sync.refresh()
    expect(remote.remote[TASKS_FILE]).toContain('# Pendientes')
  })

  it('skips a request that fails, reports it once and does not try it again', async () => {
    const { sync, remote, tasks } = setup()
    remote.remote[REQUESTS_FILE] = '- r1 | estado | no-existe | done\n- r2 | nueva | Sigue'
    const first = await sync.refresh()
    expect(first.error).toBe('Pedido r1: Esa tarea ya no existe.')
    expect(tasks.list().map((t) => t.name)).toEqual(['Sigue'])
    const second = await sync.refresh()
    expect(second.error).toBeUndefined()
    expect(tasks.list()).toHaveLength(1)
  })

  it('applies no request when it cannot tell which ones it applied, and still syncs the rest', async () => {
    const { sync, remote, deps, tasks } = setup()
    deps.state.load = () => {
      throw new Error('El archivo de pedidos de Nod está dañado.')
    }
    remote.remote[REQUESTS_FILE] = '- r1 | nueva | Duplicada'
    remote.remote[MAIL_FILE] = 'Resumen'
    const status = await sync.refresh()
    expect(status.error).toBe('El archivo de pedidos de Nod está dañado.')
    expect(status.summary?.text).toBe('Resumen')
    expect(tasks.list()).toEqual([])
  })

  it('reads the files it has when GitHub cannot be reached, and says so', async () => {
    const { sync, remote, deps } = setup()
    remote.remote[MEETINGS_FILE] = '- 2026-12-11 10:00-10:30 | Daily'
    await sync.refresh()
    remote.fail.pull = true
    const status = await sync.refresh()
    expect(remote.ran('--abort')).toHaveLength(1)
    expect(status.error).toBe('No se pudo traer el vault: CONFLICT')
    expect(deps.meetingsChanged.mock.lastCall?.[0]).toHaveLength(1)
  })

  it('shows the meetings it already has while a slow pull is still running', async () => {
    const { sync, remote, deps } = setup()
    remote.remote[MEETINGS_FILE] = '- 2026-12-11 10:00-10:30 | Daily'
    await sync.refresh()
    deps.meetingsChanged.mockClear()
    let release = (): void => undefined
    const slow = remote.git
    deps.git = async (args, cwd) => {
      if (args[0] === 'pull') await new Promise<void>((resolve) => (release = resolve))
      return slow(args, cwd)
    }
    const slowSync = new NodSync(deps)
    const running = slowSync.refresh()
    await vi.waitFor(() => expect(deps.meetingsChanged).toHaveBeenCalledWith([expect.objectContaining({ title: 'Daily' })]))
    release()
    await running
  })

  it('takes the new commits and pushes again when GitHub moved on', async () => {
    const { sync, remote } = setup()
    remote.fail.pushOnce = true
    const status = await sync.refresh()
    expect(status.error).toBeUndefined()
    expect(remote.ran('push')).toHaveLength(2)
    expect(remote.remote[TASKS_FILE]).toContain('# Pendientes')
  })

  it('aborts the rebase when the pull after a rejected push fails', async () => {
    const { sync, remote } = setup()
    await sync.refresh()
    remote.remote[REQUESTS_FILE] = '- r1 | nueva | X'
    remote.fail.pushOnce = true
    remote.fail.pullAfterPush = true
    const status = await sync.refresh()
    expect(status.error).toBe('No se pudieron subir los pendientes: CONFLICT after push')
    expect(remote.ran('--abort')).toHaveLength(1)
  })

  it('pushes and sets the upstream when the clone of an empty vault has none', async () => {
    const { sync, remote } = setup()
    remote.fail.upstream = false
    const status = await sync.refresh()
    expect(status.error).toBeUndefined()
    expect(remote.ran('push')).toEqual([['push', '-u', 'origin', 'HEAD']])
  })

  it('clones again over a folder a failed clone left behind', async () => {
    const { sync, dir } = setup()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'half-cloned'), '')
    const status = await sync.refresh()
    expect(status.error).toBeUndefined()
    expect(existsSync(join(dir, '.git'))).toBe(true)
  })

  it('clones on the next sync after a clone was cut short', async () => {
    const { sync, remote, dir } = setup()
    remote.fail.clone = true
    await sync.refresh()
    remote.fail.clone = false
    const status = await sync.refresh()
    expect(status.error).toBeUndefined()
    expect(remote.ran('clone')).toHaveLength(2)
    expect(existsSync(join(dir, '.git'))).toBe(true)
  })

  it('says why the clone failed and keeps the vault set up', async () => {
    const { sync, remote } = setup()
    remote.fail.clone = true
    const status = await sync.refresh()
    expect(status).toEqual({ repoUrl: URL_A, error: 'No se pudo clonar el vault: Repository not found' })
  })

  it('refuses an address that is not a repository', async () => {
    const { sync, remote } = setup(null)
    await expect(sync.setRepo('--upload-pack=evil')).rejects.toThrow('Escribe la dirección del repositorio')
    await expect(sync.setRepo('C:\\vault')).rejects.toThrow('Escribe la dirección del repositorio')
    await expect(sync.setRepo('https://user:ghp_secret@github.com/user/vault.git')).rejects.toThrow('sin usuario ni token')
    expect(remote.calls).toEqual([])
  })

  it('clones again from the new remote when the address changes', async () => {
    const { sync, remote, dir } = setup()
    await sync.refresh()
    writeFileSync(join(dir, 'leftover.md'), 'old clone')
    const status = await sync.setRepo(URL_B)
    expect(status.repoUrl).toBe(URL_B)
    expect(existsSync(join(dir, 'leftover.md'))).toBe(false)
    expect(remote.ran('clone').map((args) => args[2])).toEqual([URL_A, URL_B])
  })

  it('waits for a queued sync before it removes the clone', async () => {
    const { sync, remote, deps, dir } = setup()
    await sync.refresh()
    let release = (): void => undefined
    const real = remote.git
    deps.git = async (args, cwd) => {
      if (args[0] === 'pull' && cwd === dir) await new Promise<void>((resolve) => (release = resolve))
      return real(args, cwd)
    }
    const held = new NodSync(deps)
    const first = held.refresh()
    const queued = held.refresh()
    const changing = held.setRepo(URL_B)
    deps.git = real
    release()
    await Promise.all([first, queued])
    const status = await changing
    expect(status).toMatchObject({ repoUrl: URL_B })
    expect(status.error).toBeUndefined()
    expect(existsSync(join(dir, '.git'))).toBe(true)
  })

  it('turning the vault off removes the clone and its meetings', async () => {
    const { sync, deps, dir, remote } = setup()
    remote.remote[MEETINGS_FILE] = '- 2026-12-11 10:00-10:30 | Daily'
    await sync.refresh()
    const status = await sync.setRepo(null)
    expect(status).toEqual({ repoUrl: null })
    expect(existsSync(dir)).toBe(false)
    expect(deps.meetingsChanged).toHaveBeenLastCalledWith([])
  })
})
