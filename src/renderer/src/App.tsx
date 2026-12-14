import { useCallback, useEffect, useState } from 'react'
import type { Meeting, NodStatus, PendingTask, ReminderAlert, SharedActionResult, SharedState, TasksResult } from '@shared/types'
import { AndurilPet, Water, petPose } from './components/AndurilPet'
import { Meetings } from './components/Meetings'
import { NodSummary } from './components/NodSummary'
import { Setup } from './components/Setup'
import { Summaries } from './components/Summaries'
import { Tasks } from './components/Tasks'
import { SharedTasks } from './components/SharedTasks'
import { assignedToMe } from './components/sharedView'
import { useDayNightTheme } from './theme'

type Tab = 'mail' | 'meetings' | 'summaries' | 'tasks' | 'setup'

export function App(): React.JSX.Element {
  useDayNightTheme()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [nod, setNod] = useState<NodStatus>({ repoUrl: null })
  const [alert, setAlert] = useState<ReminderAlert | null>(null)
  const [expanded, setExpandedState] = useState(false)
  const [tab, setTab] = useState<Tab>('mail')
  const [tasks, setTasks] = useState<PendingTask[]>([])
  const [tasksError, setTasksError] = useState<string | null>(null)
  const takeTasks = useCallback((result: TasksResult) => {
    setTasks(result.tasks)
    if (result.ok) setTasksError(null)
  }, [])
  const [shared, setShared] = useState<SharedState>({ signedIn: false, snapshot: null })
  const takeShared = useCallback((result: SharedActionResult) => setShared(result.state), [])
  /** Pendientes shows the user's own tasks or the shared lists. */
  const [scope, setScope] = useState<'mine' | 'shared'>('mine')
  const pendingTasks = tasks.filter((t) => t.status !== 'done').length + assignedToMe(shared.snapshot)

  const setExpanded = useCallback((value: boolean) => {
    setExpandedState(value)
    void window.anduril.setExpanded(value)
  }, [])

  useEffect(() => {
    void window.anduril.getNod().then((n) => {
      setNod(n)
      if (n.repoUrl === null) setTab('setup')
    })
    void window.anduril.getTasks().then((result) => {
      setTasks(result.tasks)
      setTasksError(result.ok ? null : (result.error ?? null))
    })
    void window.anduril.getMeetings().then(setMeetings)
    void window.anduril.getSharedState().then(setShared)
    const offs = [
      window.anduril.onMeetingsChanged(setMeetings),
      window.anduril.onNodChanged(setNod),
      window.anduril.onTasksChanged(setTasks),
      window.anduril.onSharedChanged(setShared),
      window.anduril.onFocusShared(() => {
        setExpanded(true)
        setTab('tasks')
        setScope('shared')
      }),
      window.anduril.onReminder((a) => {
        setAlert(a)
        setTab('meetings')
        setExpanded(true)
      })
    ]
    return () => offs.forEach((off) => off())
  }, [setExpanded])

  const pose = petPose({ hasError: Boolean(nod.error), reminder: alert !== null })
  if (!expanded) {
    return (
      <main className="dock">
        <div className="dock__grip" title="Arrastra para mover a Anduril" />
        <button type="button" className="dock__avatar" onClick={() => setExpanded(true)} aria-label="Abrir Anduril">
          <Water />
          <AndurilPet pose={pose} />
        </button>
      </main>
    )
  }

  return (
    <main className="panel">
      <header className="panel__head">
        <AndurilPet pose={pose} variant="head" />
        <h1 className="panel__title">Anduril</h1>
        <nav className="tabs" aria-label="Secciones">
          <button type="button" className="tab" aria-pressed={tab === 'mail'} onClick={() => setTab('mail')}>
            Correo
          </button>
          <button type="button" className="tab" aria-pressed={tab === 'meetings'} onClick={() => setTab('meetings')}>
            Reuniones
          </button>
          <button type="button" className="tab" aria-pressed={tab === 'summaries'} onClick={() => setTab('summaries')}>
            Resúmenes
          </button>
          <button type="button" className="tab" aria-pressed={tab === 'tasks'} onClick={() => setTab('tasks')}>
            Pendientes{pendingTasks > 0 ? ` ${pendingTasks}` : ''}
          </button>
          <button type="button" className="tab" aria-pressed={tab === 'setup'} onClick={() => setTab('setup')}>
            Ajustes
          </button>
        </nav>
        <button type="button" className="icon-btn" onClick={() => setExpanded(false)} aria-label="Minimizar Anduril">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 7h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {alert && (
        <div className="reminder" role="alert">
          <div>
            <strong className="reminder__title">{alert.meeting.title}</strong>
            <span className="reminder__when">
              Empieza en {alert.minutesUntil} {alert.minutesUntil === 1 ? 'minuto' : 'minutos'}
            </span>
          </div>
          <div className="reminder__actions">
            {alert.meeting.link && (
              <a className="btn btn--primary" href={alert.meeting.link} target="_blank" rel="noreferrer">
                Unirse a la llamada
              </a>
            )}
            <button type="button" className="btn btn--ghost" onClick={() => setAlert(null)}>
              Descartar
            </button>
          </div>
        </div>
      )}

      {nod.error && tab !== 'setup' && <p className="panel__error">{nod.error}</p>}

      <section className="panel__body">
        {tab === 'setup' && <Setup />}
        {tab === 'meetings' && <Meetings meetings={meetings} />}
        {tab === 'summaries' && <Summaries status={nod} shared={shared.snapshot} onStatus={setNod} onOpenSetup={() => setTab('setup')} />}
        {tab === 'tasks' && (
          <>
            <div className="scope" role="group" aria-label="Qué pendientes ver">
              <button type="button" className="tab" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>
                Mías
              </button>
              <button type="button" className="tab" aria-pressed={scope === 'shared'} onClick={() => setScope('shared')}>
                Compartidas{assignedToMe(shared.snapshot) > 0 ? ` ${assignedToMe(shared.snapshot)}` : ''}
              </button>
            </div>
            {scope === 'mine' ? (
              <>
                {tasksError && <p className="panel__error">{tasksError}</p>}
                <Tasks tasks={tasks} onResult={takeTasks} />
              </>
            ) : (
              <SharedTasks state={shared} onResult={takeShared} onOpenSetup={() => setTab('setup')} />
            )}
          </>
        )}
        {tab === 'mail' && nod.summary && <NodSummary summary={nod.summary} />}
        {tab === 'mail' &&
          !nod.summary &&
          (nod.repoUrl !== null ? (
            <p className="empty">Nod todavía no escribió el resumen de tu correo en el vault.</p>
          ) : (
            <p className="empty">
              Conecta el vault de Nod para ver aquí el resumen de tu correo.{' '}
              <button type="button" className="link-btn" onClick={() => setTab('setup')}>
                Abrir ajustes
              </button>
            </p>
          ))}
      </section>
    </main>
  )
}
