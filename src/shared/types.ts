/** Types shared by the main process, the preload bridge and the renderer. */

export interface Meeting {
  /** Unique across sources. */
  id: string
  /** The source that sent it, such as Nod's vault (`NOD_SOURCE`). */
  accountId: string
  title: string
  /** ISO 8601 timestamp. */
  start: string
  /** ISO 8601 timestamp. */
  end: string
  location?: string
  link?: string
}

export interface ReminderAlert {
  key: string
  meeting: Meeting
  /** The configured threshold that fired: 15 or 5. */
  thresholdMinutes: number
  /** Whole minutes left until the meeting starts when the alert fired. */
  minutesUntil: number
}

export interface ActionResult {
  ok: boolean
  error?: string
}

/** Signing in to shared lists. `email` is there while a session is active. */
export interface SharedStatus {
  configured: boolean
  projectUrl?: string
  email?: string
}

/** How far along a task is, in the order the user moves it. Only 'done' counts as finished. */
export const TASK_STATUSES = ['todo', 'started', 'in-progress', 'paused', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

/** Someone the user shares a list with, or the owner of a list they were invited to. */
export interface SharedPerson {
  id: string
  email: string
  /** Empty until the person sets a name. */
  name: string
}

export interface SharedList {
  id: string
  name: string
  ownerId: string
  createdAt: string
  /** False while the list is only an invitation the user has not answered. */
  accepted: boolean
}

export interface SharedMember {
  listId: string
  email: string
  addedAt: string
  /** Null while the invitation waits. */
  acceptedAt: string | null
}

export interface SharedTask {
  id: string
  listId: string
  name: string
  description: string
  status: TaskStatus
  /** Null when nobody is assigned. */
  assigneeEmail: string | null
  /** Profile ids; `updatedBy` is null when that person's account is gone. */
  createdBy: string
  createdAt: string
  updatedBy: string | null
  updatedAt: string
}

/** Everything the signed-in user can read from the shared lists, as of `syncedAt`. */
export interface SharedSnapshot {
  userId: string
  email: string
  people: SharedPerson[]
  lists: SharedList[]
  members: SharedMember[]
  tasks: SharedTask[]
  syncedAt: string
}

/** A shared task to add (no `id`) or edit. A task never moves to another list. */
export interface SharedTaskInput {
  id?: string
  listId: string
  name: string
  /** May be empty. */
  description: string
  /** Null leaves it unassigned. */
  assigneeEmail: string | null
}

/** One change to the shared lists, as the screens and Claude ask for it. */
export type SharedAction =
  | { type: 'createList'; name: string }
  | { type: 'renameList'; listId: string; name: string }
  | { type: 'deleteList'; listId: string }
  | { type: 'invite'; listId: string; email: string }
  | { type: 'acceptInvitation'; listId: string }
  /** Also declines an invitation. */
  | { type: 'leave'; listId: string }
  | { type: 'removeMember'; listId: string; email: string }
  | { type: 'saveTask'; task: SharedTaskInput }
  | { type: 'setTaskStatus'; taskId: string; status: TaskStatus }
  | { type: 'deleteTask'; taskId: string }

/** The shared lists after a change, also when it failed. */
export interface SharedActionResult extends ActionResult {
  /** True when the change could not reach the lists (no session, no connection): it may work later. */
  retry?: boolean
  state: SharedState
}

/** The shared lists as Anduril last read them; `error` says why the latest sync failed. */
export interface SharedState {
  signedIn: boolean
  snapshot: SharedSnapshot | null
  error?: string
}

/** A to-do the user wrote down in "Pendientes". Stored locally; never sent anywhere. */
export interface PendingTask {
  id: string
  name: string
  /** May be empty. */
  description: string
  /** The project it belongs to; empty when it has none. */
  project: string
  status: TaskStatus
  /** ISO 8601 timestamp. */
  createdAt: string
}

/** A new task, or the edit of task `id`. Fields are trimmed; only the name is required. */
export interface PendingTaskInput {
  id?: string
  name: string
  description: string
  project: string
}

/** The `accountId` of every meeting read from Nod's vault. */
export const NOD_SOURCE = 'nod'

/** Nod's daily mail summary, read from `Nod/Correo.md` in the vault. Plain text, never HTML. */
export interface NodSummary {
  text: string
  /** When Nod last wrote it (ISO 8601), when git knows. */
  updatedAt?: string
}

/** The vault Nod writes to, as Anduril last synced it. */
export interface NodStatus {
  /** The vault's git remote; null when the vault is not set up. */
  repoUrl: string | null
  /** ISO 8601 timestamp of the last sync that reached the files. */
  lastSync?: string
  error?: string
  summary?: NodSummary
  /** Nod's summaries of the last recorded calls, newest first. */
  summaries?: MeetingSummary[]
  /** What Anduril asked Nod to do with those summaries. */
  asks?: SummaryAsk[]
}

/** Nod's summary of one recorded call, read from `Nod/Resumenes/`. Plain text, never HTML. */
export interface MeetingSummary {
  /** The file's name in `Nod/Resumenes/`, the same as its transcript's. */
  file: string
  title: string
  /** When the call started (ISO 8601), from the file's name. */
  start: string
  text: string
}

/** What the user asks Nod to do with a summary: mail it, or turn it into tasks. */
export type SummaryAskInput =
  /** `to` holds the addresses as typed, separated by commas, semicolons or spaces. */
  | { kind: 'mail'; file: string; to: string }
  /** Without `listId` the tasks are the user's own; with it, tasks of that shared list for `assignee` (an email) or for nobody. */
  | { kind: 'tasks'; file: string; listId?: string; assignee?: string }

/** What a request asks for, once checked. */
export type SummaryAskWhat =
  { kind: 'mail'; file: string; to: string[] } | { kind: 'tasks'; file: string; listId?: string; assignee?: string }

/** A request written to `Nod/Solicitudes.md`. Anduril knows it asked, not whether Nod did it. */
export type SummaryAsk = SummaryAskWhat & { id: string; at: string }

/** The vault Nod writes to after the call, also when it failed. */
export interface NodResult extends ActionResult {
  status: NodStatus
}

/** What the bot that joins a Google Meet call is doing. */
export type MeetBotPhase = 'idle' | 'joining' | 'waiting' | 'recording' | 'saving'

export interface MeetBotStatus {
  phase: MeetBotPhase
  /** The meeting the bot is in; absent when idle. */
  meetingId?: string
  title?: string
  /** Pieces of audio recorded so far. */
  chunks?: number
  /** The outcome of the last call, or what went wrong. */
  message?: string
  error?: boolean
}

/** The bot's settings as the window shows them: never the key itself. */
export interface MeetSettingsView {
  hasGroqKey: boolean
  botName: string
}

export interface MeetBotState {
  status: MeetBotStatus
  settings: MeetSettingsView
}

/** The bot after the call, also when it failed. */
export interface MeetBotResult extends ActionResult {
  state: MeetBotState
}

/** What Ajustes changes: a key (null removes it), a name, or both. */
export interface MeetSettingsInput {
  groqKey?: string | null
  botName?: string
}

/** The shared-lists sign-in after the call, also when it failed. */
export interface SharedResult extends ActionResult {
  status: SharedStatus
}

/** Every task after the call, also when it failed, so the list always shows what is stored. */
export interface TasksResult extends ActionResult {
  tasks: PendingTask[]
}

export interface AndurilApi {
  getMeetings(): Promise<Meeting[]>
  setExpanded(expanded: boolean): Promise<void>
  getTasks(): Promise<TasksResult>
  /** Adds a task, or edits task `input.id`. The name must not be blank. */
  saveTask(input: PendingTaskInput): Promise<TasksResult>
  setTaskStatus(id: string, status: TaskStatus): Promise<TasksResult>
  deleteTask(id: string): Promise<TasksResult>
  getSharedStatus(): Promise<SharedResult>
  /** Saves the Supabase project URL and its public key; a session from another project is dropped. */
  setSharedConfig(url: string, publishableKey: string): Promise<SharedResult>
  /** Opens the browser to sign in with Google and waits for it to come back. */
  sharedSignIn(): Promise<SharedResult>
  sharedSignOut(): Promise<SharedResult>
  /** The shared lists as last synced, from the local copy when offline. */
  getSharedState(): Promise<SharedState>
  /** Syncs now instead of waiting for the next poll. */
  refreshShared(): Promise<SharedState>
  onSharedChanged(listener: (state: SharedState) => void): () => void
  /** The vault Nod writes to, as last synced. */
  getNod(): Promise<NodStatus>
  /** Sets the vault's git remote and clones it, or turns the vault off with null. */
  setNodRepo(url: string | null): Promise<NodResult>
  /** Syncs the vault now instead of waiting for the next poll. */
  syncNod(): Promise<NodStatus>
  /** Asks Nod, through the vault, to mail a call's summary or turn it into tasks. */
  askNod(input: SummaryAskInput): Promise<NodResult>
  onNodChanged(listener: (status: NodStatus) => void): () => void
  /** Writes one change with the signed-in session, then syncs. */
  sharedAction(action: SharedAction): Promise<SharedActionResult>
  /** Tasks changed outside the window, through the MCP bridge. */
  onTasksChanged(listener: (tasks: PendingTask[]) => void): () => void
  onMeetingsChanged(listener: (meetings: Meeting[]) => void): () => void
  onReminder(listener: (alert: ReminderAlert) => void): () => void
  /** A shared-task notification was clicked: show the shared lists. */
  onFocusShared(listener: () => void): () => void
  getMeetBot(): Promise<MeetBotState>
  /** Sends the bot into meeting `meetingId`'s Google Meet call. */
  meetBotStart(meetingId: string): Promise<MeetBotResult>
  /** Takes the bot out of the call and saves what it heard. */
  meetBotStop(): Promise<MeetBotResult>
  setMeetSettings(input: MeetSettingsInput): Promise<MeetBotResult>
  /** Opens Google's sign-in for the bot's own account. */
  meetBotSignIn(): Promise<void>
  onMeetBotChanged(listener: (state: MeetBotState) => void): () => void
}

export const IPC = {
  getMeetings: 'anduril:get-meetings',
  setExpanded: 'anduril:set-expanded',
  getTasks: 'anduril:get-tasks',
  saveTask: 'anduril:save-task',
  setTaskStatus: 'anduril:set-task-status',
  deleteTask: 'anduril:delete-task',
  getSharedStatus: 'anduril:get-shared-status',
  setSharedConfig: 'anduril:set-shared-config',
  sharedSignIn: 'anduril:shared-sign-in',
  sharedSignOut: 'anduril:shared-sign-out',
  getSharedState: 'anduril:get-shared-state',
  refreshShared: 'anduril:refresh-shared',
  sharedChanged: 'anduril:shared-changed',
  sharedAction: 'anduril:shared-action',
  getNod: 'anduril:get-nod',
  setNodRepo: 'anduril:set-nod-repo',
  syncNod: 'anduril:sync-nod',
  askNod: 'anduril:ask-nod',
  nodChanged: 'anduril:nod-changed',
  tasksChanged: 'anduril:tasks-changed',
  meetingsChanged: 'anduril:meetings-changed',
  reminder: 'anduril:reminder',
  focusShared: 'anduril:focus-shared',
  getMeetBot: 'anduril:get-meet-bot',
  meetBotStart: 'anduril:meet-bot-start',
  meetBotStop: 'anduril:meet-bot-stop',
  setMeetSettings: 'anduril:set-meet-settings',
  meetBotSignIn: 'anduril:meet-bot-sign-in',
  meetBotChanged: 'anduril:meet-bot-changed'
} as const
