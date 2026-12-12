import { posix, win32 } from 'node:path'
import { z } from 'zod'
import { TASK_STATUSES } from '../shared/types'

/**
 * Where the running Anduril tells the MCP bridge how to reach it: a per-user folder, so only
 * this user can read the token. Written on every start, removed on quit.
 */
export function mcpDiscoveryFile(env: NodeJS.ProcessEnv, homedir: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return win32.join(env.LOCALAPPDATA ?? win32.join(homedir, 'AppData', 'Local'), 'Anduril', 'mcp.json')
  if (platform === 'darwin') return posix.join(homedir, 'Library', 'Application Support', 'Anduril', 'mcp.json')
  return posix.join(env.XDG_STATE_HOME ?? posix.join(homedir, '.local', 'state'), 'anduril', 'mcp.json')
}

/**
 * The local endpoint Anduril listens on: a named pipe on Windows, a Unix socket in `dir` (the
 * discovery file's folder) elsewhere. macOS caps socket paths at 104 bytes, so the name is short.
 */
export function mcpEndpoint(platform: NodeJS.Platform, dir: string, id: string): string {
  if (platform === 'win32') return `\\\\.\\pipe\\anduril-mcp-${id}`
  return posix.join(dir, `mcp-${id.slice(0, 8)}.sock`)
}

export const McpDiscoverySchema = z.object({
  pipe: z.string().min(1),
  token: z.string().min(32),
  pid: z.number().int()
})
export type McpDiscovery = z.infer<typeof McpDiscoverySchema>

/** One call from the bridge, sent as a single line of JSON. */
export const McpRequestSchema = z.object({
  token: z.string(),
  id: z.number().int(),
  tool: z.string().max(64),
  args: z.record(z.string(), z.unknown())
})
export type McpRequest = z.infer<typeof McpRequestSchema>

/** Anduril's answer to one call, also a single line of JSON. `result` is any JSON value. */
export type McpResponse = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

/** A line longer than this is refused instead of buffered. */
export const MCP_MAX_LINE = 1024 * 1024

export interface McpToolSpec {
  title: string
  description: string
  input: z.ZodRawShape
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean }
}

const TaskId = z.string().min(1).max(64).describe('The task id, as list_tasks returns it.')
const READ = { readOnlyHint: true } as const
const SharedListId = z.string().min(1).max(64).describe('The list id, as get_shared_lists returns it.')
const SharedTaskId = z.string().min(1).max(64).describe('The shared task id, as get_shared_lists returns it.')
/**
 * Every tool of the bridge: Nod's meetings, the "Pendientes" list and the shared lists. Keys and
 * settings are deliberately not here.
 */
export const MCP_TOOLS = {
  get_meetings: {
    title: 'Reuniones',
    description: 'Upcoming meetings that Nod wrote to the vault, with start and end as ISO 8601 instants.',
    input: {},
    annotations: READ
  },
  list_tasks: {
    title: 'Pendientes',
    description: `The user's to-do list ("Pendientes"). Each task has a name, a description, a project and a status: ${TASK_STATUSES.join(', ')}.`,
    input: {},
    annotations: READ
  },
  save_task: {
    title: 'Guardar pendiente',
    description:
      'Adds a task, or edits task `id`. A new task starts as todo. When editing, fields left out keep their value; an empty string clears a field. Reuse an existing project name to group tasks together.',
    input: {
      id: TaskId.optional().describe('Leave out to add a new task.'),
      name: z.string().max(200).optional().describe('Required for a new task.'),
      project: z.string().max(100).optional(),
      description: z.string().max(5000).optional()
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  set_task_status: {
    title: 'Cambiar estado de un pendiente',
    description:
      'Sets how far along a task is: todo (Por hacer), started (Iniciada), in-progress (En curso), paused (En pausa) or done (Terminada).',
    input: { id: TaskId, status: z.enum(TASK_STATUSES) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  delete_task: {
    title: 'Eliminar pendiente',
    description: 'Deletes a task for good. Confirm with the user first.',
    input: { id: TaskId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  get_shared_lists: {
    title: 'Listas compartidas',
    description:
      "Syncs and returns the shared lists the user works in, with their members and tasks (assignee, status, who changed it last and when), plus the invitations waiting for an answer. Every change Claude makes runs with the signed-in user's session, so the database rules apply to it.",
    input: {},
    annotations: READ
  },
  create_shared_list: {
    title: 'Crear lista compartida',
    description: 'Creates a shared list owned by the user. Only the owner invites, removes members, renames or deletes it.',
    input: { name: z.string().max(100) },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  rename_shared_list: {
    title: 'Renombrar lista compartida',
    description: 'Renames a list the user owns.',
    input: { listId: SharedListId, name: z.string().max(100) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  delete_shared_list: {
    title: 'Eliminar lista compartida',
    description: 'Deletes a list the user owns, with all its tasks, for every member. Confirm with the user first.',
    input: { listId: SharedListId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  invite_to_shared_list: {
    title: 'Invitar a una lista compartida',
    description:
      'Invites a person by their Google email to a list the user owns. No email is sent: Anduril shows the invitation to that person once they sign in. Once they accept, they see the list, its members and its tasks, so confirm the address with the user first.',
    input: { listId: SharedListId, email: z.string().max(320) },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  answer_shared_invitation: {
    title: 'Responder una invitación',
    description: 'Accepts or declines an invitation from get_shared_lists. Declining removes it.',
    input: { listId: SharedListId, accept: z.boolean() },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  remove_shared_member: {
    title: 'Quitar a un miembro',
    description:
      'Removes a member or a pending invitation from a list the user owns. The tasks assigned to that person are deleted. Confirm with the user first.',
    input: { listId: SharedListId, email: z.string().max(320) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  leave_shared_list: {
    title: 'Salir de una lista compartida',
    description: 'The user leaves a list they do not own. The tasks assigned to them there are deleted. Confirm with the user first.',
    input: { listId: SharedListId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  save_shared_task: {
    title: 'Guardar tarea compartida',
    description:
      'Adds a task to a shared list (listId and name required), or edits task `id` (fields left out keep their value). `assignee` is a member who accepted the list, by email or by name; null leaves it unassigned. When a name matches more than one member the call fails: ask the user which one and pass their email. Only the creator and the assignee can edit a task.',
    input: {
      id: SharedTaskId.optional().describe('Leave out to add a new task.'),
      listId: SharedListId.optional().describe('Required for a new task; a task never moves to another list.'),
      name: z.string().max(200).optional(),
      description: z.string().max(5000).optional(),
      assignee: z.string().max(320).nullable().optional().describe('Email or name of a member who accepted, or null.')
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  set_shared_task_status: {
    title: 'Cambiar estado de una tarea compartida',
    description:
      'Sets how far along a shared task is: todo, started, in-progress, paused or done. Only the creator and the assignee can change it.',
    input: { id: SharedTaskId, status: z.enum(TASK_STATUSES) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  },
  delete_shared_task: {
    title: 'Eliminar tarea compartida',
    description: 'Deletes a shared task for every member. Only its creator and the list owner can. Confirm with the user first.',
    input: { id: SharedTaskId },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  }
} satisfies Record<string, McpToolSpec>

export type McpToolName = keyof typeof MCP_TOOLS
export const MCP_TOOL_NAMES = Object.keys(MCP_TOOLS) as McpToolName[]

export type McpToolArgs<N extends McpToolName> = z.infer<z.ZodObject<(typeof MCP_TOOLS)[N]['input']>>

/** The tool's own schema, checked again inside Anduril: the pipe accepts any JSON. */
export function parseToolArgs<N extends McpToolName>(name: N, args: Record<string, unknown>): McpToolArgs<N> {
  return z.strictObject(MCP_TOOLS[name].input).parse(args) as McpToolArgs<N>
}
