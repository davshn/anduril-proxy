import { parseToolArgs as parse, type McpToolName } from '../../mcp/protocol'
import type { PendingTask } from '@shared/types'
import type { AndurilService } from './andurilService'
import type { TaskList } from './tasks'
import { createSharedMcpHandlers, type SharedMcpDeps } from './mcpSharedTools'

/** What the bridge may use of the service: never credentials or settings. */
export type McpServiceView = Pick<AndurilService, 'upcomingMeetings'>

export interface McpToolDeps {
  service: McpServiceView
  /** The same list the "Pendientes" tab uses. */
  tasks: TaskList
  /** A tool changed the tasks; the open window must show them. */
  tasksChanged(tasks: PendingTask[]): void
  /** The shared lists, changed with the signed-in user's session. */
  shared: SharedMcpDeps
}

/** Runs one tool with the arguments Claude sent; throws with a message Claude can read. */
export type McpHandler = (args: Record<string, unknown>) => Promise<unknown>

export function createMcpHandlers({ service, tasks, tasksChanged, shared }: McpToolDeps): Record<McpToolName, McpHandler> {
  /** Stores a change, tells the window, and answers with the task it touched. */
  const change = (list: PendingTask[], id: string): PendingTask | undefined => {
    tasksChanged(list)
    return list.find((task) => task.id === id)
  }

  return {
    ...createSharedMcpHandlers(shared),
    get_meetings: async (args) => {
      parse('get_meetings', args)
      return service.upcomingMeetings()
    },
    list_tasks: async (args) => {
      parse('list_tasks', args)
      return tasks.list()
    },
    save_task: async (args) => {
      const input = parse('save_task', args)
      // Claude often sends only what changes; keep the rest of an edited task.
      const before = tasks.list()
      const current = input.id === undefined ? undefined : before.find((task) => task.id === input.id)
      if (input.id !== undefined && !current) throw new Error('Esa tarea ya no existe.')
      const list = tasks.save({
        ...(input.id === undefined ? {} : { id: input.id }),
        name: input.name ?? current?.name ?? '',
        project: input.project ?? current?.project ?? '',
        description: input.description ?? current?.description ?? ''
      })
      // A new task is the one whose id was not there before.
      const known = new Set(before.map((task) => task.id))
      const id = input.id ?? list.find((task) => !known.has(task.id))?.id ?? ''
      return change(list, id)
    },
    set_task_status: async (args) => {
      const { id, status } = parse('set_task_status', args)
      return change(tasks.setStatus(id, status), id)
    },
    delete_task: async (args) => {
      const { id } = parse('delete_task', args)
      tasksChanged(tasks.remove(id))
      return { deleted: id }
    }
  }
}
