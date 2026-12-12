import { describe, expect, it, vi } from 'vitest'
import type { Meeting, PendingTask } from '@shared/types'
import { MCP_TOOL_NAMES } from '../src/mcp/protocol'
import { TaskList, type TasksRepository } from '../src/main/app/tasks'
import { createMcpHandlers, type McpServiceView } from '../src/main/app/mcpTools'

class MemoryRepo implements TasksRepository {
  tasks: PendingTask[] = []
  load(): PendingTask[] {
    return structuredClone(this.tasks)
  }
  save(tasks: PendingTask[]): void {
    this.tasks = structuredClone(tasks)
  }
}

const meeting: Meeting = {
  id: 'nod:e1',
  accountId: 'nod',
  title: 'Daily',
  start: '2026-11-27T13:00:00.000Z',
  end: '2026-11-27T13:15:00.000Z'
}

function setup(): {
  handlers: ReturnType<typeof createMcpHandlers>
  repo: MemoryRepo
  changed: ReturnType<typeof vi.fn>
  service: McpServiceView
} {
  const repo = new MemoryRepo()
  let n = 0
  const tasks = new TaskList(repo, { newId: () => `t${++n}`, now: () => new Date('2026-11-26T12:00:00Z') })
  const service: McpServiceView = { upcomingMeetings: () => [meeting] }
  const changed = vi.fn()
  return {
    handlers: createMcpHandlers({
      service,
      tasks,
      tasksChanged: changed,
      shared: {
        apply: async () => ({ ok: true, state: { signedIn: false, snapshot: null } }),
        refresh: async () => ({ signedIn: false, snapshot: null }),
        state: () => ({ signedIn: false, snapshot: null })
      }
    }),
    repo,
    changed,
    service
  }
}

describe('createMcpHandlers', () => {
  it('has a handler for every advertised tool', () => {
    expect(Object.keys(setup().handlers).sort()).toEqual([...MCP_TOOL_NAMES].sort())
  })

  it("get_meetings returns Nod's meetings", async () => {
    expect(await setup().handlers.get_meetings({})).toEqual([meeting])
  })

  it('offers no mail, rules or account tools', () => {
    const removed = [
      'get_status',
      'get_inbox',
      'get_rules',
      'list_folders',
      'archive_email',
      'delete_email',
      'move_email',
      'reply_email',
      'create_meeting',
      'create_rule',
      'create_server_rule'
    ]
    expect(MCP_TOOL_NAMES.filter((name) => removed.includes(name))).toEqual([])
  })

  it('rejects arguments that do not match the tool', async () => {
    const { handlers } = setup()
    await expect(handlers.set_task_status({ id: 't1', status: 'lista' })).rejects.toThrow()
    await expect(handlers.get_meetings({ extra: 1 })).rejects.toThrow()
  })
})

describe('Pendientes through MCP', () => {
  it('adds a task as todo, stores it and tells the window', async () => {
    const { handlers, repo, changed } = setup()
    const result = await handlers.save_task({ name: 'Llamar a Ana', project: 'Casa' })
    const task: PendingTask = {
      id: 't1',
      name: 'Llamar a Ana',
      description: '',
      project: 'Casa',
      status: 'todo',
      createdAt: '2026-11-26T12:00:00.000Z'
    }
    expect(result).toEqual(task)
    expect(repo.tasks).toEqual([task])
    expect(changed).toHaveBeenCalledWith([task])
    expect(await handlers.list_tasks({})).toEqual([task])
  })

  it('needs a name for a new task', async () => {
    const { handlers, changed } = setup()
    await expect(handlers.save_task({ project: 'Casa' })).rejects.toThrow('Escribe un nombre para la tarea.')
    expect(changed).not.toHaveBeenCalled()
  })

  it('edits only the fields it is given', async () => {
    const { handlers } = setup()
    await handlers.save_task({ name: 'Uno', project: 'A', description: 'Detalle' })
    expect(await handlers.save_task({ id: 't1', project: 'B' })).toMatchObject({ name: 'Uno', project: 'B', description: 'Detalle' })
  })

  it('reports a missing task when editing', async () => {
    await expect(setup().handlers.save_task({ id: 'gone', name: 'x' })).rejects.toThrow('Esa tarea ya no existe.')
  })

  it('changes the status and deletes, telling the window each time', async () => {
    const { handlers, repo, changed } = setup()
    await handlers.save_task({ name: 'Uno' })
    expect(await handlers.set_task_status({ id: 't1', status: 'in-progress' })).toMatchObject({ id: 't1', status: 'in-progress' })
    expect(repo.tasks[0]?.status).toBe('in-progress')
    expect(await handlers.delete_task({ id: 't1' })).toEqual({ deleted: 't1' })
    expect(repo.tasks).toEqual([])
    expect(changed).toHaveBeenCalledTimes(3)
    expect(changed).toHaveBeenLastCalledWith([])
  })
})
