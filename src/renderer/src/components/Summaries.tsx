import { useState } from 'react'
import type { MeetingSummary, NodStatus, SharedSnapshot, SummaryAsk, SummaryAskInput } from '@shared/types'
import { askLine, listChoices, type ListChoice } from './summariesView'

const when = (iso: string): string =>
  new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

interface SummariesProps {
  status: NodStatus
  shared: SharedSnapshot | null
  onStatus(status: NodStatus): void
  onOpenSetup(): void
}

/** Nod's summaries of the last recorded calls, and what the user asks Nod to do with each. */
export function Summaries({ status, shared, onStatus, onOpenSetup }: SummariesProps): React.JSX.Element {
  const summaries = status.summaries ?? []
  if (summaries.length === 0) {
    return status.repoUrl !== null ? (
      <p className="empty">Nod todavía no escribió el resumen de ninguna reunión. Aparecen aquí después de que Anduril graba una.</p>
    ) : (
      <p className="empty">
        Conecta el vault de Nod para ver aquí los resúmenes de tus reuniones.{' '}
        <button type="button" className="link-btn" onClick={onOpenSetup}>
          Abrir ajustes
        </button>
      </p>
    )
  }
  const lists = listChoices(shared)
  return (
    <div className="summaries">
      {summaries.map((summary, index) => (
        <SummaryCard
          key={summary.file}
          summary={summary}
          open={index === 0}
          asks={(status.asks ?? []).filter((ask) => ask.file === summary.file)}
          lists={lists}
          shared={shared}
          onStatus={onStatus}
        />
      ))}
    </div>
  )
}

interface SummaryCardProps {
  summary: MeetingSummary
  open: boolean
  asks: SummaryAsk[]
  lists: ListChoice[]
  shared: SharedSnapshot | null
  onStatus(status: NodStatus): void
}

function SummaryCard({ summary, open, asks, lists, shared, onStatus }: SummaryCardProps): React.JSX.Element {
  const [form, setForm] = useState<'mail' | 'tasks' | null>(null)
  const [to, setTo] = useState('')
  /** Empty for the user's own tasks, or the id of a shared list. */
  const [listId, setListId] = useState('')
  const [assignee, setAssignee] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const members = lists.find((list) => list.id === listId)?.members ?? []

  const toggle = (next: 'mail' | 'tasks'): void => {
    setError(null)
    setForm(form === next ? null : next)
  }

  const ask = async (input: SummaryAskInput): Promise<void> => {
    setBusy(true)
    setError(null)
    const result = await window.anduril.askNod(input)
    setBusy(false)
    onStatus(result.status)
    if (!result.ok) return setError(result.error ?? 'No se pudo pedir a Nod.')
    setForm(null)
    setTo('')
  }

  return (
    <details className="summary-card" open={open}>
      <summary className="summary-card__head">
        <span className="summary-card__title">{summary.title}</span>
        <span className="summary-card__when">{when(summary.start)}</span>
      </summary>
      <p className="summary-card__text">{summary.text.trim()}</p>
      <div className="summary-card__actions">
        <button type="button" className="link-btn" aria-expanded={form === 'mail'} onClick={() => toggle('mail')}>
          Enviar por correo
        </button>
        <button type="button" className="link-btn" aria-expanded={form === 'tasks'} onClick={() => toggle('tasks')}>
          Generar pendientes
        </button>
      </div>
      {form === 'mail' && (
        <form
          className="task-form"
          onSubmit={(event) => {
            event.preventDefault()
            void ask({ kind: 'mail', file: summary.file, to })
          }}
        >
          <label>
            Para (correos separados por coma)
            <input type="text" value={to} onChange={(event) => setTo(event.target.value)} placeholder="ana@ejemplo.com, luis@ejemplo.com" />
          </label>
          {error && <p className="task-form__error">{error}</p>}
          <button type="submit" className="btn btn--primary" disabled={busy || to.trim() === ''}>
            Pedir a Nod que lo envíe
          </button>
        </form>
      )}
      {form === 'tasks' && (
        <form
          className="task-form"
          onSubmit={(event) => {
            event.preventDefault()
            void ask(
              listId === ''
                ? { kind: 'tasks', file: summary.file }
                : { kind: 'tasks', file: summary.file, listId, ...(assignee ? { assignee } : {}) }
            )
          }}
        >
          <label>
            Para quién
            <select
              value={listId}
              onChange={(event) => {
                setListId(event.target.value)
                setAssignee('')
              }}
            >
              <option value="">Para mí (mis pendientes)</option>
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  Lista compartida: {list.name}
                </option>
              ))}
            </select>
          </label>
          {listId !== '' && (
            <label>
              A cargo de
              <select value={assignee} onChange={(event) => setAssignee(event.target.value)}>
                <option value="">Nadie</option>
                {members.map((member) => (
                  <option key={member.email} value={member.email}>
                    {member.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {lists.length === 0 && (
            <p className="summary-card__hint">Para pedir tareas para otra persona, comparte una lista con ella en Pendientes.</p>
          )}
          {error && <p className="task-form__error">{error}</p>}
          <button type="submit" className="btn btn--primary" disabled={busy}>
            Pedir a Nod los pendientes
          </button>
        </form>
      )}
      {asks.length > 0 && (
        <ul className="summary-card__asks" aria-label="Pedidos a Nod">
          {asks.map((item) => (
            <li key={item.id}>
              Pedido a Nod: {askLine(item, shared)} · {when(item.at)}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
