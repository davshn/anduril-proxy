import { BrowserWindow, session, type Session } from 'electron'
import { writeFileSync } from 'node:fs'
import { CHUNK_MS, type CallEvent, type MeetCall, type MeetCaller } from '../app/meetBot'
import { chromeUserAgent, nextStep, type JoinProgress, type MeetPage } from '../domain/meetPage'

/** The bot's own browser profile: its Google sign-in lives here, apart from everything else in Anduril. */
export const MEET_PARTITION = 'persist:meet-bot'
const TICK_MS = 3000
const PULL_MS = 5000
const LOAD_GRACE_MS = 90_000
/** Ticks without the hang-up button before the call counts as over: Meet redraws while people come and go. */
const MISSES_TO_END = 2

const GOOGLE_HOST = /(^|\.)google\.com$/

function isGooglePage(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && GOOGLE_HOST.test(parsed.hostname)
  } catch {
    return false
  }
}

const READ_PAGE = `(() => {
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  const buttons = [...document.querySelectorAll('button,[role=button]')].filter(visible)
    .map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().split('\\n')[0]).filter(Boolean).slice(0, 60)
  const input = [...document.querySelectorAll('input[type=text]')].find(visible)
  const ids = new Set([...document.querySelectorAll('[data-participant-id]')].map((el) => el.getAttribute('data-participant-id')))
  return { buttons, nameInput: !!input, nameValue: input ? input.value : '', text: (document.body?.innerText || '').slice(0, 3000), participants: ids.size }
})()`

const clickButton = (label: string): string =>
  `(() => { const b = [...document.querySelectorAll('button,[role=button]')].find((el) => (el.innerText || el.getAttribute('aria-label') || '').trim().split('\\n')[0] === ${JSON.stringify(label)}); if (b) b.click(); return !!b })()`

const CLICK_GUEST = `(() => { const b = [...document.querySelectorAll('button,[role=button]')].find((el) => /^(continuar como invitad|continue as (a )?guest)/i.test((el.innerText || '').trim())); if (b) b.click(); return !!b })()`
const FOCUS_NAME = `(() => { const el = [...document.querySelectorAll('input[type=text]')].find((i) => i.offsetWidth); if (el) el.focus(); return !!el })()`

/** Records the call's sound in pieces of CHUNK_MS, kept in the page until the bot takes them. */
const START_RECORDING = `(async () => {
  const shot = await navigator.mediaDevices.getDisplayMedia({ audio: { suppressLocalAudioPlayback: true }, video: true })
  shot.getVideoTracks().forEach((track) => track.stop())
  const stream = new MediaStream(shot.getAudioTracks())
  if (stream.getAudioTracks().length === 0) throw new Error('Meet no tiene sonido que grabar.')
  const chunks = []
  let current = null
  let timer = null
  let stopping = false
  const cycle = () => {
    const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' })
    const parts = []
    recorder.ondataavailable = (event) => { if (event.data.size) parts.push(event.data) }
    const done = new Promise((resolve) => {
      recorder.onstop = async () => {
        chunks.push(new Uint8Array(await new Blob(parts).arrayBuffer()))
        resolve()
      }
    })
    recorder.start()
    current = { recorder, done }
    timer = setTimeout(() => { recorder.stop(); if (!stopping) cycle() }, ${CHUNK_MS})
  }
  cycle()
  window.takeChunks = () => chunks.splice(0)
  window.stopRecording = async () => {
    stopping = true
    clearTimeout(timer)
    if (current.recorder.state !== 'inactive') current.recorder.stop()
    await current.done
    stream.getTracks().forEach((track) => track.stop())
    return chunks.splice(0)
  }
  return true
})()`

let configured: Session | null = null

/** The bot's session: a plain Chrome user agent, Spanish pages, no camera or microphone for Meet. */
export function meetSession(): Session {
  if (configured) return configured
  const ses = session.fromPartition(MEET_PARTITION)
  ses.setUserAgent(chromeUserAgent(ses.getUserAgent()), 'es-419,es')
  ses.setPermissionRequestHandler((contents, permission, done) => {
    const url = contents.getURL()
    // Only the recorder, a blank local page, may capture; Meet never gets the camera or the microphone.
    if (permission === 'media' || permission === 'display-capture') return done(url.startsWith('file:'))
    done(isGooglePage(url) && (permission === 'notifications' || permission === 'fullscreen' || permission === 'clipboard-sanitized-write'))
  })
  // What a page may ask about matches what it may get: Meet never sees the camera or microphone as granted.
  ses.setPermissionCheckHandler((contents, permission) => {
    const url = contents?.getURL() ?? ''
    if (permission === 'media') return url.startsWith('file:')
    return (
      isGooglePage(url) && (permission === 'notifications' || permission === 'fullscreen' || permission === 'clipboard-sanitized-write')
    )
  })
  configured = ses
  return ses
}

/** Keeps a bot window on Google: it opens no other window and follows no link elsewhere. */
function confine(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!isGooglePage(url)) event.preventDefault()
  })
  win.webContents.on('will-redirect', (event, url) => {
    if (!isGooglePage(url)) event.preventDefault()
  })
}

/** Opens Google's sign-in in the bot's profile, so the bot joins calls with its own account. */
export function openBotSignIn(): void {
  const win = new BrowserWindow({
    width: 520,
    height: 720,
    title: 'Cuenta del bot de Anduril',
    autoHideMenuBar: true,
    webPreferences: { session: meetSession(), sandbox: true, contextIsolation: true }
  })
  confine(win)
  void win.loadURL('https://accounts.google.com/')
}

/** Joins Google Meet calls in a muted window and hands the call's sound over in pieces. */
export class MeetWindowCaller implements MeetCaller {
  /** @param blankPage A local file the recorder window loads: capture needs a secure page, and file: is one. */
  constructor(private readonly blankPage: string) {}

  join(url: string, name: string, onEvent: (event: CallEvent) => void): MeetCall {
    const ses = meetSession()
    writeFileSync(this.blankPage, '<!doctype html><meta charset="utf-8"><title>Anduril</title>\n')
    const win = new BrowserWindow({
      width: 1100,
      height: 720,
      show: false,
      title: 'Anduril en la reunión',
      autoHideMenuBar: true,
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required'
      }
    })
    confine(win)
    win.webContents.setAudioMuted(true)
    win.on('page-title-updated', (event) => event.preventDefault())
    win.showInactive()

    const progress: JoinProgress = { guest: false, typed: false, asked: false, joined: false }
    const loadedAt = Date.now()
    let recorder: BrowserWindow | null = null
    let misses = 0
    let busy = false
    let over = false
    let lastCount = -1

    const end = (event: Extract<CallEvent, { kind: 'ended' }>): void => {
      if (over) return
      over = true
      onEvent(event)
    }
    const pull = async (script: string): Promise<void> => {
      if (!recorder || recorder.isDestroyed()) return
      const chunks = (await recorder.webContents.executeJavaScript(script).catch(() => [])) as unknown
      if (!Array.isArray(chunks)) return
      for (const chunk of chunks) if (chunk instanceof Uint8Array && chunk.length > 0) onEvent({ kind: 'audio', chunk })
    }
    const startRecording = async (): Promise<void> => {
      ses.setDisplayMediaRequestHandler((request, callback) => {
        if (!request.frame?.url.startsWith('file:') || win.isDestroyed()) return callback({})
        callback({ video: win.webContents.mainFrame, audio: win.webContents.mainFrame })
      })
      recorder = new BrowserWindow({
        show: false,
        webPreferences: { session: ses, sandbox: true, contextIsolation: true, backgroundThrottling: false }
      })
      await recorder.loadFile(this.blankPage)
      await recorder.webContents.executeJavaScript(START_RECORDING)
    }

    const tick = async (): Promise<void> => {
      if (busy || over || win.isDestroyed()) return
      busy = true
      try {
        const page = (await win.webContents.executeJavaScript(READ_PAGE)) as MeetPage
        const step = nextStep(page, progress)
        if (step.kind !== 'in-call' && progress.joined && ++misses < MISSES_TO_END) return
        misses = 0
        switch (step.kind) {
          case 'in-call':
            if (!progress.joined) {
              progress.joined = true
              onEvent({ kind: 'joined' })
              await startRecording().catch((error: unknown) =>
                end({ kind: 'ended', reason: 'failed', message: `No se pudo grabar la reunión: ${String(error)}` })
              )
            }
            if (page.participants > 0 && page.participants !== lastCount) {
              lastCount = page.participants
              onEvent({ kind: 'participants', count: page.participants })
            }
            break
          case 'ended':
            end({ kind: 'ended', reason: step.removed ? 'removed' : 'left' })
            break
          case 'refused':
            end(
              step.asked
                ? { kind: 'ended', reason: 'denied' }
                : { kind: 'ended', reason: 'failed', message: 'Meet no deja entrar a esa reunión.' }
            )
            break
          case 'guest':
            progress.guest = await win.webContents.executeJavaScript(CLICK_GUEST)
            break
          case 'type':
            if (await win.webContents.executeJavaScript(FOCUS_NAME)) {
              win.webContents.insertText(name)
              progress.typed = true
            }
            break
          case 'ask':
            if (await win.webContents.executeJavaScript(clickButton(step.label))) {
              progress.asked = true
              onEvent({ kind: 'waiting' })
            }
            break
          case 'wait':
            if (!progress.asked && Date.now() - loadedAt > LOAD_GRACE_MS) {
              end({ kind: 'ended', reason: 'failed', message: 'Meet no mostró el botón para unirse.' })
            }
            break
        }
      } catch {
        // The page was navigating or closing; the next tick reads it again.
      } finally {
        busy = false
      }
    }

    const ticker = setInterval(() => void tick(), TICK_MS)
    const puller = setInterval(() => void pull('window.takeChunks ? window.takeChunks() : []'), PULL_MS)
    win.on('closed', () => end({ kind: 'ended', reason: 'left' }))
    win.loadURL(url).catch(() => end({ kind: 'ended', reason: 'failed', message: 'No se pudo abrir Google Meet.' }))

    return {
      leave: async () => {
        over = true
        clearInterval(ticker)
        clearInterval(puller)
        await pull('window.stopRecording ? window.stopRecording() : []')
        if (!win.isDestroyed()) await win.webContents.executeJavaScript(clickButton('call_end')).catch(() => false)
        if (recorder && !recorder.isDestroyed()) recorder.destroy()
        ses.setDisplayMediaRequestHandler(null)
        if (!win.isDestroyed()) win.destroy()
      }
    }
  }
}
