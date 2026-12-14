import { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, screen, shell } from 'electron'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import {
  IPC,
  TASK_STATUSES,
  type ActionResult,
  type Meeting,
  type MeetBotResult,
  type MeetBotState,
  type NodResult,
  type PendingTask,
  type SharedActionResult,
  type SharedResult,
  type SharedStatus,
  type TasksResult
} from '@shared/types'
import { SecureStore } from './adapters/secureStore'
import { moveLegacyUserData } from './adapters/legacyUserData'
import { APP_USER_MODEL_ID } from './adapters/appUserModelId'
import { AndurilService, type AndurilEvents } from './app/andurilService'
import { purgeRemovedData } from './app/removedData'
import { TasksFileStore } from './adapters/tasksStore'
import { McpPipeServer } from './adapters/mcpPipe'
import { SharedCacheFileStore } from './adapters/sharedCacheStore'
import { SharedConfigFileStore } from './adapters/sharedConfigStore'
import { makeSupabaseAuth } from './adapters/supabaseClient'
import { SharedAuth } from './app/sharedAuth'
import { SharedSync, type SharedAssignment, type SharedInvitation } from './app/sharedSync'
import { SharedActionSchema, SharedLists } from './app/sharedLists'
import { NodSync } from './app/nodSync'
import { NodConfigFileStore, NodStateFileStore, nodVaultDir } from './adapters/nodStore'
import { runGit } from './adapters/git'
import { NOD_SOURCE } from './domain/nodVault'
import type { SharedMcpDeps } from './app/mcpSharedTools'
import { createMcpHandlers } from './app/mcpTools'
import { mcpDiscoveryFile } from '../mcp/protocol'
import { MAX_TASK_DESCRIPTION, MAX_TASK_NAME, MAX_TASK_PROJECT, TaskList } from './app/tasks'
import { MeetBot } from './app/meetBot'
import { MeetSettings } from './app/meetSettings'
import { GroqTranscriber } from './adapters/groqTranscriber'
import { MeetWindowCaller, openBotSignIn } from './adapters/meetWindow'
import { MeetConfigFileStore, keepTranscript, localTranscriptsDir } from './adapters/meetStore'

const COLLAPSED = { width: 150, height: 180 }
const EXPANDED = { width: 460, height: 660 }
const MARGIN = 16

let win: BrowserWindow | null = null
let tray: Tray | null = null
let service: AndurilService | null = null
let mcp: McpPipeServer | null = null
let sharedSync: SharedSync | null = null
let nodSync: NodSync | null = null
let meetBot: MeetBot | null = null
let meetTimer: NodeJS.Timeout | null = null
/** How often the bot checks its time limits. */
const MEET_TICK_MS = 5000
/** Quitting waits this long at most for the bot to leave and save its transcript. */
const MEET_QUIT_MS = 60_000

function send(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** Keeps the window anchored to the bottom-right corner of the work area. */
function placeWindow(size: { width: number; height: number }): void {
  if (!win) return
  const area = screen.getPrimaryDisplay().workArea
  win.setBounds({
    width: size.width,
    height: size.height,
    x: area.x + area.width - size.width - MARGIN,
    y: area.y + area.height - size.height - MARGIN
  })
}

function createWindow(): void {
  win = new BrowserWindow({
    ...COLLAPSED,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.setAlwaysOnTop(true, 'floating')
  placeWindow(COLLAPSED)
  win.once('ready-to-show', () => win?.showInactive())

  // The renderer never navigates; open https links in the default browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * A file of the repository's `resources/` folder. electron-builder copies that folder next to
 * app.asar as `resources/icons` (`extraResources`); unpackaged, the app path is the repository.
 */
function resourcePath(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, 'icons', name) : join(app.getAppPath(), 'resources', name)
}

/** The app icon, scaled for the notification area. */
/** The macOS menu bar is about 22 points tall, so its icon is smaller than a Windows tray icon. */
const TRAY_SIZE = process.platform === 'darwin' ? 18 : 32

function trayIcon(): Electron.NativeImage {
  return nativeImage.createFromPath(resourcePath('icon.png')).resize({ width: TRAY_SIZE, height: TRAY_SIZE, quality: 'best' })
}

let face: Electron.NativeImage | null = null

/** Anduril's head, the same drawing in both themes and the one the panel header shows. */
function notificationIcon(): Electron.NativeImage {
  if (face) return face
  const still = nativeImage.createFromPath(resourcePath('anduril.png'))
  face = still.isEmpty() ? trayIcon() : still
  return face
}

function createTray(): void {
  tray = new Tray(trayIcon())
  tray.setToolTip('Anduril')
  const rebuild = (): void => {
    const openAtLogin = app.getLoginItemSettings().openAtLogin
    tray?.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Mostrar Anduril', click: () => win?.showInactive() },
        { label: 'Ocultar Anduril', click: () => win?.hide() },
        {
          label: 'Revisar ahora',
          click: () => {
            void nodSync?.refresh()
            void sharedSync?.refresh()
          }
        },
        { type: 'separator' },
        {
          label: process.platform === 'darwin' ? 'Abrir al iniciar sesión' : 'Iniciar con Windows',
          type: 'checkbox',
          checked: openAtLogin,
          click: () => {
            app.setLoginItemSettings({ openAtLogin: !openAtLogin })
            rebuild()
          }
        },
        { type: 'separator' },
        { label: 'Salir', click: () => app.quit() }
      ])
    )
  }
  rebuild()
  tray.on('click', () => (win?.isVisible() ? win.hide() : win?.showInactive()))
}

const MAX_TITLE = 80
const MAX_GROUP_SUBJECTS = 3

/** Shown notifications stay referenced until clicked or closed; a collected one loses its click handler. */
const liveNotifications = new Set<Notification>()

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
}

/** One notification per sync: the task when one was assigned, a count when several were. */
function notifyAssignments(items: SharedAssignment[]): void {
  const [first] = items
  if (!first) return
  if (items.length === 1) {
    // Plain concatenation: names come from other people and never go through markup.
    const title = truncate((first.by?.name || first.by?.email || 'Alguien') + ' te asignó una tarea', MAX_TITLE)
    notifyShared(title, first.task.name + (first.list ? '\n' + first.list.name : ''))
  } else {
    const names = items.slice(0, MAX_GROUP_SUBJECTS).map((item) => item.task.name)
    notifyShared(`${items.length} tareas nuevas para ti`, names.join('\n'))
  }
}

/** One notification per sync for invitations; accepting happens in Compartidas. */
function notifyInvitations(items: SharedInvitation[]): void {
  const [first] = items
  if (!first) return
  if (items.length === 1) {
    const title = truncate((first.by?.name || first.by?.email || 'Alguien') + ' te invitó a una lista', MAX_TITLE)
    notifyShared(title, first.list.name + '\nAcéptala en Pendientes, Compartidas.')
  } else {
    const names = items.slice(0, MAX_GROUP_SUBJECTS).map((item) => item.list.name)
    notifyShared(`${items.length} invitaciones a listas`, names.join('\n'))
  }
}

/** A shared-lists notification; clicking it opens Compartidas. */
function notifyShared(title: string, body: string): void {
  const notification = new Notification({ title, body, icon: notificationIcon() })
  liveNotifications.add(notification)
  const release = (): void => void liveNotifications.delete(notification)
  notification.on('click', () => {
    release()
    if (!win || win.isDestroyed()) return
    win.show()
    win.focus()
    placeWindow(EXPANDED)
    send(IPC.focusShared, null)
  })
  notification.on('close', release)
  notification.show()
}

function failure(error: unknown): ActionResult {
  return { ok: false, error: error instanceof Error ? error.message : String(error) }
}

function registerIpc(svc: AndurilService): void {
  ipcMain.handle(IPC.getMeetings, () => svc.upcomingMeetings())
  ipcMain.handle(IPC.setExpanded, (_e, expanded: unknown) => {
    placeWindow(expanded === true ? EXPANDED : COLLAPSED)
  })
}

/** Lengths are checked by TaskList; these only bound what crosses the IPC boundary. */
const TaskId = z.string().min(1).max(64)
const PendingTaskInputSchema = z.object({
  id: TaskId.optional(),
  name: z.string().max(MAX_TASK_NAME * 2),
  description: z.string().max(MAX_TASK_DESCRIPTION * 2),
  project: z.string().max(MAX_TASK_PROJECT * 2)
})

/** Runs a change and answers with every task, the stored ones when the change failed. */
function taskResult(tasks: TaskList, change: () => PendingTask[]): TasksResult {
  try {
    return { ok: true, tasks: change() }
  } catch (error) {
    let current: PendingTask[] = []
    try {
      current = tasks.list()
    } catch {
      // A damaged file: the error above already says so.
    }
    return { ...failure(error), tasks: current }
  }
}

/** `edited` runs after every change, so the vault gets the tasks Nod reads. */
function registerTaskIpc(tasks: TaskList, edited: () => void): void {
  const change = (apply: () => PendingTask[]): PendingTask[] => {
    const list = apply()
    edited()
    return list
  }
  ipcMain.handle(IPC.getTasks, () => taskResult(tasks, () => tasks.list()))
  ipcMain.handle(IPC.saveTask, (_e, input: unknown) =>
    taskResult(tasks, () => change(() => tasks.save(PendingTaskInputSchema.parse(input))))
  )
  ipcMain.handle(IPC.setTaskStatus, (_e, id: unknown, status: unknown) =>
    taskResult(tasks, () => change(() => tasks.setStatus(TaskId.parse(id), z.enum(TASK_STATUSES).parse(status))))
  )
  ipcMain.handle(IPC.deleteTask, (_e, id: unknown) => taskResult(tasks, () => change(() => tasks.remove(TaskId.parse(id)))))
}

const SummaryFile = z.string().min(1).max(300)
const SummaryAskSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('mail'), file: SummaryFile, to: z.string().max(4000) }).strict(),
  z
    .object({
      kind: z.literal('tasks'),
      file: SummaryFile,
      listId: z.string().max(200).optional(),
      assignee: z.string().max(300).optional()
    })
    .strict()
])

function registerNodIpc(nod: NodSync): void {
  ipcMain.handle(IPC.getNod, () => nod.status())
  ipcMain.handle(IPC.setNodRepo, async (_e, url: unknown): Promise<NodResult> => {
    try {
      return { ok: true, status: await nod.setRepo(z.string().max(500).nullable().parse(url)) }
    } catch (error) {
      return { ...failure(error), status: nod.status() }
    }
  })
  ipcMain.handle(IPC.syncNod, () => nod.refresh())
  ipcMain.handle(IPC.askNod, async (_e, input: unknown): Promise<NodResult> => {
    try {
      return { ok: true, status: await nod.askNod(SummaryAskSchema.parse(input)) }
    } catch (error) {
      return { ...failure(error), status: nod.status() }
    }
  })
}

const MeetSettingsSchema = z
  .object({ groqKey: z.string().max(500).nullable().optional(), botName: z.string().max(200).optional() })
  .strict()

function registerMeetIpc(bot: MeetBot, settings: MeetSettings, meetings: () => Meeting[]): void {
  const state = (): MeetBotState => ({ status: bot.status(), settings: settings.view() })
  const answer = (run: () => ActionResult | void): MeetBotResult => {
    try {
      const result = run() ?? { ok: true }
      return { ...result, state: state() }
    } catch (error) {
      return { ...failure(error), state: state() }
    }
  }
  ipcMain.handle(IPC.getMeetBot, () => state())
  ipcMain.handle(IPC.meetBotStart, (_e, id: unknown) =>
    answer(() => {
      const meetingId = z.string().min(1).max(500).parse(id)
      const meeting = meetings().find((candidate) => candidate.id === meetingId)
      return meeting ? bot.start(meeting) : { ok: false, error: 'Esa reunión ya no está en la lista.' }
    })
  )
  ipcMain.handle(IPC.meetBotStop, async (): Promise<MeetBotResult> => {
    await bot.stop()
    return { ok: true, state: state() }
  })
  ipcMain.handle(IPC.setMeetSettings, (_e, input: unknown) =>
    answer(() => {
      const parsed = MeetSettingsSchema.parse(input)
      if (parsed.groqKey !== undefined) settings.setGroqKey(parsed.groqKey)
      if (parsed.botName !== undefined) settings.setBotName(parsed.botName)
    })
  )
  ipcMain.handle(IPC.meetBotSignIn, () => openBotSignIn())
}

/** Runs a shared-lists call and answers with the sign-in status, the current one when it failed. */
async function sharedResult(shared: SharedAuth, change: () => Promise<SharedStatus>): Promise<SharedResult> {
  try {
    return { ok: true, status: await change() }
  } catch (error) {
    let status: SharedStatus = { configured: false }
    try {
      status = await shared.status()
    } catch {
      // Keep the empty status: the failure is already reported.
    }
    return { ...failure(error), status }
  }
}

function registerSharedIpc(shared: SharedAuth, sync: SharedSync, lists: SharedLists): void {
  // Signing in or out, or another project, changes what the lists show: sync at once.
  const thenSync = async (change: () => Promise<SharedStatus>): Promise<SharedStatus> => {
    const status = await change()
    void sync.refresh()
    return status
  }
  ipcMain.handle(IPC.getSharedStatus, () => sharedResult(shared, () => shared.status()))
  ipcMain.handle(IPC.setSharedConfig, (_e, url: unknown, key: unknown) =>
    sharedResult(shared, () => thenSync(() => shared.setConfig(z.string().max(300).parse(url), z.string().max(500).parse(key))))
  )
  ipcMain.handle(IPC.sharedSignIn, () => sharedResult(shared, () => thenSync(() => shared.signIn())))
  ipcMain.handle(IPC.sharedSignOut, () => sharedResult(shared, () => thenSync(() => shared.signOut())))
  ipcMain.handle(IPC.getSharedState, () => sync.state())
  ipcMain.handle(IPC.refreshShared, () => sync.refresh())
  ipcMain.handle(IPC.sharedAction, async (_e, action: unknown): Promise<SharedActionResult> => {
    const parsed = SharedActionSchema.safeParse(action)
    if (!parsed.success) return { ok: false, error: 'Ese cambio no es válido.', state: sync.state() }
    return lists.apply(parsed.data)
  })
}

/** Lets Claude reach this Anduril through the MCP bridge (out/main/mcp.js). */
function startMcp(svc: AndurilService, tasks: TaskList, shared: SharedMcpDeps): void {
  const tasksChanged = (list: PendingTask[]): void => {
    send(IPC.tasksChanged, list)
    void nodSync?.refresh()
  }
  const server = new McpPipeServer(createMcpHandlers({ service: svc, tasks, tasksChanged, shared }), {
    file: mcpDiscoveryFile(process.env, homedir())
  })
  server.start().then(
    () => {
      mcp = server
    },
    (error: unknown) => console.error('Anduril could not open the MCP pipe:', error)
  )
}

// Before the lock below creates userData: the data of the former narsil-proxy folder moves in once.
const legacy = moveLegacyUserData(app.getPath('userData'))
if (legacy.kind === 'kept') console.warn(`Left the Narsil data in ${legacy.legacy}: userData already holds Anduril's data.`)
if (legacy.kind === 'failed') {
  console.error('Could not move the narsil-proxy data folder:', legacy.error)
  dialog.showErrorBox('Anduril', 'No se pudieron traer los datos de Narsil. Cierra Narsil y vuelve a abrir Anduril.')
  app.exit(1)
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => win?.showInactive())
  // macOS: clicking the app again (Finder, Spotlight, Launchpad) brings Anduril back.
  app.on('activate', () => win?.showInactive())

  void app.whenReady().then(() => {
    // Windows names toasts after this id; on macOS Anduril lives in the menu bar, not the Dock.
    if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID)
    if (process.platform === 'darwin') app.dock?.hide()
    createWindow()
    createTray()

    try {
      purgeRemovedData(app.getPath('userData'))
    } catch (error) {
      console.error('Could not delete the data of the removed mail accounts:', error)
    }
    const store = new SecureStore()
    const events: AndurilEvents = {
      meetingsChanged: (meetings) => send(IPC.meetingsChanged, meetings),
      reminder: (alert) => {
        send(IPC.reminder, alert)
        win?.showInactive()
        const time = new Date(alert.meeting.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        new Notification({
          title: `${alert.meeting.title} en ${alert.minutesUntil} min`,
          body: `Empieza a las ${time}${alert.meeting.location ? `, ${alert.meeting.location}` : ''}`,
          icon: notificationIcon()
        }).show()
      }
    }
    service = new AndurilService({ events })
    registerIpc(service)
    const tasks = new TaskList(new TasksFileStore())
    const svc = service
    const shared = new SharedAuth({
      configs: new SharedConfigFileStore(),
      secrets: store,
      makeClient: makeSupabaseAuth,
      openBrowser: (url) => shell.openExternal(url)
    })
    sharedSync = new SharedSync({
      source: shared,
      cache: new SharedCacheFileStore(),
      changed: (state) => send(IPC.sharedChanged, state),
      assigned: notifyAssignments,
      invited: notifyInvitations
    })
    const sharedLists = new SharedLists({ source: shared, sync: sharedSync })
    registerSharedIpc(shared, sharedSync, sharedLists)
    const lists = sharedSync
    nodSync = new NodSync({
      git: runGit,
      dir: nodVaultDir(),
      config: new NodConfigFileStore(),
      state: new NodStateFileStore(),
      tasks,
      shared: { state: () => lists.state(), apply: (action) => sharedLists.apply(action) },
      meetingsChanged: (meetings) => svc.setExternalMeetings(NOD_SOURCE, meetings),
      tasksChanged: (list) => send(IPC.tasksChanged, list),
      changed: (status) => send(IPC.nodChanged, status)
    })
    const nod = nodSync
    registerTaskIpc(tasks, () => void nod.refresh())
    registerNodIpc(nod)
    const meetSettings = new MeetSettings({ secrets: store, config: new MeetConfigFileStore() })
    const bot = new MeetBot({
      caller: new MeetWindowCaller(join(app.getPath('userData'), 'meet-recorder.html')),
      transcriber: new GroqTranscriber(() => meetSettings.groqKey()),
      vault: { save: (fileFor, text) => nod.saveTranscript(fileFor, text) },
      keepLocal: (name, text) => keepTranscript(localTranscriptsDir(), name, text),
      ready: () => {
        if (!meetSettings.groqKey()) return 'Falta la clave de Groq en Ajustes.'
        return nod.status().repoUrl ? null : 'Configura el vault de Nod en Ajustes para guardar la transcripción.'
      },
      botName: () => meetSettings.botName(),
      now: () => new Date(),
      statusChanged: (status) => send(IPC.meetBotChanged, { status, settings: meetSettings.view() })
    })
    meetBot = bot
    meetTimer = setInterval(() => bot.tick(), MEET_TICK_MS)
    registerMeetIpc(bot, meetSettings, () => svc.upcomingMeetings())
    sharedSync.start()
    // Coming back to the window shows the latest without waiting for the next poll.
    win?.on('focus', () => {
      void sharedSync?.refresh()
      void nodSync?.refresh()
    })
    service.start()
    nod.start()
    const sync = sharedSync
    startMcp(service, tasks, { apply: (action) => sharedLists.apply(action), refresh: () => sync.refresh(), state: () => sync.state() })
  })

  // Anduril lives in the tray; closing the window does not quit it.
  app.on('window-all-closed', () => undefined)
  let leavingCall = false
  app.on('before-quit', (event) => {
    // A bot in a call leaves and saves what it heard before Anduril quits.
    if (meetBot && meetBot.status().phase !== 'idle' && !leavingCall) {
      event.preventDefault()
      leavingCall = true
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, MEET_QUIT_MS))
      void Promise.race([meetBot.stop(), timeout]).finally(() => app.quit())
      return
    }
    if (meetTimer) clearInterval(meetTimer)
    service?.stop()
    sharedSync?.stop()
    nodSync?.stop()
    void mcp?.stop()
  })
}
