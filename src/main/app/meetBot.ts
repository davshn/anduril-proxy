import type { ActionResult, Meeting, MeetBotStatus } from '@shared/types'
import type { Transcriber } from '../adapters/groqTranscriber'
import { meetCode, meetUrl, renderTranscript, transcriptFile, type TranscriptChunk } from '../domain/meetNotes'

/** Each recorded piece of audio covers this long. */
export const CHUNK_MS = 30_000
const ALONE_MS = 2 * 60_000
/** A call that runs over keeps the bot while other people are in it, up to this long after its end. */
const AFTER_END_MS = 3 * 60 * 60_000
const LOBBY_MS = 10 * 60_000

/** What the call window reports while the bot is in a call. */
export type CallEvent =
  | { kind: 'waiting' }
  | { kind: 'joined' }
  | { kind: 'participants'; count: number }
  | { kind: 'audio'; chunk: Uint8Array }
  | { kind: 'ended'; reason: 'left' | 'removed' | 'denied' | 'failed'; message?: string }

export interface MeetCall {
  /** Hangs up and closes the call window. */
  leave(): Promise<void>
}

export interface MeetCaller {
  join(url: string, name: string, onEvent: (event: CallEvent) => void): MeetCall
}

export interface TranscriptVault {
  /** Writes the transcript to the first free `fileFor(copy)`, commits and pushes it, and returns that file. */
  save(fileFor: (copy: number) => string, text: string): Promise<string>
}

export interface MeetBotDeps {
  caller: MeetCaller
  transcriber: Transcriber
  vault: TranscriptVault
  /** Writes a transcript the vault could not take to a folder on this computer and returns where it went. */
  keepLocal(name: string, text: string): string
  /** Why the bot cannot join now (no Groq key, no vault), or null when it can. */
  ready(): string | null
  botName(): string
  now(): Date
  statusChanged(status: MeetBotStatus): void
}

interface Session {
  meeting: Meeting
  link: string
  call: MeetCall
  phase: 'joining' | 'waiting' | 'recording'
  startedAt: Date
  joinedAt?: Date
  aloneSince?: Date
  chunks: TranscriptChunk[]
  pending: Promise<void>[]
  transcribeError?: string
}

const ENDED: Record<'removed' | 'denied' | 'failed', string> = {
  removed: 'Sacaron a Anduril de la reunión.',
  denied: 'No dejaron entrar a Anduril.',
  failed: 'Anduril no pudo entrar a la reunión.'
}

/** Sends a bot into one Google Meet call at a time and writes what was said to the vault when it leaves. */
export class MeetBot {
  private session: Session | null = null
  private finishing: Promise<void> | null = null
  private last: MeetBotStatus = { phase: 'idle' }

  constructor(private readonly deps: MeetBotDeps) {}

  status(): MeetBotStatus {
    return this.last
  }

  start(meeting: Meeting): ActionResult {
    if (this.session || this.finishing) return { ok: false, error: 'Anduril ya está en otra reunión.' }
    const code = meeting.link ? meetCode(meeting.link) : null
    if (!code) return { ok: false, error: 'Esa reunión no tiene enlace de Google Meet.' }
    const notReady = this.deps.ready()
    if (notReady) return { ok: false, error: notReady }
    const link = meetUrl(code)
    const session: Session = {
      meeting,
      link,
      call: { leave: async () => {} },
      phase: 'joining',
      startedAt: this.deps.now(),
      chunks: [],
      pending: []
    }
    this.session = session
    try {
      session.call = this.deps.caller.join(link, this.deps.botName(), (event) => this.onEvent(session, event))
    } catch (error) {
      this.session = null
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    this.report()
    return { ok: true }
  }

  /** Takes the bot out of the call and saves what it heard. */
  async stop(): Promise<void> {
    await this.finish()
  }

  /** Applies the time limits; call it every few seconds. */
  tick(): void {
    const session = this.session
    if (!session || this.finishing) return
    const now = this.deps.now().getTime()
    if (session.phase !== 'recording') {
      if (now - session.startedAt.getTime() >= LOBBY_MS) void this.finish('Nadie admitió a Anduril en 10 minutos.')
      return
    }
    const alone = session.aloneSince && now - session.aloneSince.getTime() >= ALONE_MS
    const over = now >= new Date(session.meeting.end).getTime() + AFTER_END_MS
    if (alone || over) void this.finish()
  }

  private onEvent(session: Session, event: CallEvent): void {
    if (this.session !== session) return
    if (this.finishing) {
      // The window hands over the piece it was still recording while it hangs up.
      if (event.kind === 'audio' && session.joinedAt) this.transcribe(session, event.chunk)
      return
    }
    switch (event.kind) {
      case 'waiting':
        if (session.phase === 'joining') session.phase = 'waiting'
        break
      case 'joined':
        if (session.phase !== 'recording') {
          session.phase = 'recording'
          session.joinedAt = this.deps.now()
        }
        break
      case 'participants':
        if (event.count <= 1) session.aloneSince ??= this.deps.now()
        else delete session.aloneSince
        return
      case 'audio':
        if (session.phase === 'recording') this.transcribe(session, event.chunk)
        break
      case 'ended':
        void this.finish(event.reason === 'left' ? undefined : (event.message ?? ENDED[event.reason]))
        return
    }
    this.report()
  }

  private transcribe(session: Session, audio: Uint8Array): void {
    const chunk: TranscriptChunk = { offsetMs: session.chunks.length * CHUNK_MS, text: null }
    session.chunks.push(chunk)
    session.pending.push(
      this.deps.transcriber.transcribe(audio).then(
        (text) => {
          chunk.text = text
        },
        (error: unknown) => {
          session.transcribeError = error instanceof Error ? error.message : String(error)
        }
      )
    )
  }

  /** Leaves and saves once; a call while that runs waits for it. */
  private finish(problem?: string): Promise<void> {
    if (this.finishing) return this.finishing
    const session = this.session
    if (!session) return Promise.resolve()
    this.finishing = this.wrapUp(session, problem).finally(() => {
      this.session = null
      this.finishing = null
    })
    return this.finishing
  }

  private async wrapUp(session: Session, problem?: string): Promise<void> {
    const leftAt = this.deps.now()
    if (session.joinedAt)
      this.set({ phase: 'saving', meetingId: session.meeting.id, title: session.meeting.title, chunks: session.chunks.length })
    await session.call.leave().catch(() => {})
    if (!session.joinedAt) {
      this.set(problem ? { phase: 'idle', error: true, message: problem } : { phase: 'idle', message: 'Anduril no llegó a entrar.' })
      return
    }
    await Promise.allSettled(session.pending)
    if (session.chunks.length === 0) {
      this.set(
        problem
          ? { phase: 'idle', error: true, message: problem }
          : { phase: 'idle', message: `Anduril no grabó nada en «${session.meeting.title}».` }
      )
      return
    }
    const text = renderTranscript({
      title: session.meeting.title,
      start: session.meeting.start,
      end: session.meeting.end,
      link: session.link,
      joinedAt: session.joinedAt.toISOString(),
      leftAt: leftAt.toISOString(),
      chunks: session.chunks
    })
    try {
      const file = await this.deps.vault.save((copy) => transcriptFile(session.meeting, copy), text)
      const notes = [problem, session.transcribeError && `Algunas partes no se transcribieron: ${session.transcribeError}`]
      this.set({ phase: 'idle', message: [`Transcripción guardada en ${file}.`, ...notes.filter(Boolean)].join(' ') })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      let message = `No se pudo guardar la transcripción: ${reason}`
      try {
        const name = transcriptFile(session.meeting).split('/').pop() ?? 'transcripcion.md'
        message = `No se pudo guardar la transcripción en el vault: ${reason}. Quedó en ${this.deps.keepLocal(name, text)}.`
      } catch {
        // Nowhere to keep it: the message says the vault failed.
      }
      this.set({ phase: 'idle', error: true, message })
    }
  }

  private report(): void {
    const session = this.session
    if (!session) return
    this.set({ phase: session.phase, meetingId: session.meeting.id, title: session.meeting.title, chunks: session.chunks.length })
  }

  private set(status: MeetBotStatus): void {
    this.last = status
    this.deps.statusChanged(status)
  }
}
