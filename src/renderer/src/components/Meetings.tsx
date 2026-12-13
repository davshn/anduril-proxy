import { useEffect, useState } from 'react'
import type { Meeting, MeetBotResult, MeetBotState } from '@shared/types'
import { botLine, canSendBot } from './meetBotView'

const time = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function dayLabel(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(0, 'day')
    return relative.charAt(0).toUpperCase() + relative.slice(1)
  }
  return date.toLocaleDateString([], { weekday: 'long' })
}

interface MeetingsProps {
  meetings: Meeting[]
}

/** The bot that joins a Meet call for the user: its state, and sending it in or taking it out. */
function useMeetBot(): {
  state: MeetBotState | null
  busy: boolean
  error: string | null
  run: (call: () => Promise<MeetBotResult>) => void
} {
  const [state, setState] = useState<MeetBotState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    void window.anduril.getMeetBot().then(setState)
    return window.anduril.onMeetBotChanged(setState)
  }, [])
  const run = (call: () => Promise<MeetBotResult>): void => {
    setBusy(true)
    setError(null)
    void call().then((result) => {
      setBusy(false)
      setState(result.state)
      if (!result.ok) setError(result.error ?? 'Algo salió mal.')
    })
  }
  return { state, busy, error, run }
}

export function Meetings({ meetings }: MeetingsProps): React.JSX.Element {
  const bot = useMeetBot()
  const status = bot.state?.status
  const active = status !== undefined && status.phase !== 'idle'
  const line = status ? botLine(status) : null
  const now = new Date()
  return (
    <section aria-label="Reuniones">
      {(bot.error ?? line) && (
        <p className={bot.error || line?.error ? 'meeting-bot meeting-bot--error' : 'meeting-bot'} role="status">
          {bot.error ?? line?.text}
        </p>
      )}
      {meetings.length === 0 ? (
        <p className="empty">
          Nod no tiene reuniones tuyas para los próximos días. Anduril te avisará 15 y 5 minutos antes de la siguiente.
        </p>
      ) : (
        <ul className="meetings">
          {meetings.map((m) => (
            <li key={`${m.id}-${m.start}`} className="meeting">
              <div className="meeting__when">
                <span className="meeting__time">{time(m.start)}</span>
                <span className="meeting__day">{dayLabel(m.start)}</span>
              </div>
              <div className="meeting__what">
                <span className="meeting__title">{m.title}</span>
                {m.location && <span className="meeting__place">{m.location}</span>}
                {m.link && (
                  <a className="meeting__link" href={m.link} target="_blank" rel="noreferrer">
                    Unirse a la llamada
                  </a>
                )}
                {active && status?.meetingId === m.id ? (
                  <button
                    type="button"
                    className="btn btn--ghost meeting__bot"
                    disabled={bot.busy || status.phase === 'saving'}
                    onClick={() => bot.run(() => window.anduril.meetBotStop())}
                  >
                    Sacar a Anduril
                  </button>
                ) : (
                  canSendBot(m, now) && (
                    <button
                      type="button"
                      className="btn btn--ghost meeting__bot"
                      disabled={bot.busy || active}
                      title="Anduril entra a la llamada, la transcribe y deja la transcripción en el vault de Nod."
                      onClick={() => bot.run(() => window.anduril.meetBotStart(m.id))}
                    >
                      Mandar a Anduril
                    </button>
                  )
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
