import type { NodSummary as Summary } from '@shared/types'

/** Nod's daily mail summary, on top of the mail tab. Shown as text: Nod's words are never HTML. */
export function NodSummary({ summary }: { summary: Summary }): React.JSX.Element {
  const updated = summary.updatedAt
    ? new Date(summary.updatedAt).toLocaleString([], {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    : null
  return (
    <article className="nod-summary" aria-label="Resumen de Nod">
      <header className="nod-summary__head">
        <h3>Resumen de Nod</h3>
        {updated && <span className="nod-summary__when">{updated}</span>}
      </header>
      <p className="nod-summary__text">{summary.text.trim()}</p>
    </article>
  )
}
