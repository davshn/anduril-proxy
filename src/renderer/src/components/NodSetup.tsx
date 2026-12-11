import { useEffect, useState } from 'react'
import type { NodResult, NodStatus } from '@shared/types'

/** "Nod" in Ajustes: the vault Nod writes to, which Anduril clones and syncs with git. */
export function NodSetup(): React.JSX.Element {
  const [status, setStatus] = useState<NodStatus>({ repoUrl: null })
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<'save' | 'off' | 'sync' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.anduril.getNod().then(setStatus)
    return window.anduril.onNodChanged(setStatus)
  }, [])

  async function setRepo(label: 'save' | 'off', next: string | null): Promise<boolean> {
    setBusy(label)
    setError(null)
    const result: NodResult = await window.anduril.setNodRepo(next)
    setBusy(null)
    setStatus(result.status)
    if (!result.ok) setError(result.error ?? 'Algo salió mal.')
    return result.ok
  }

  const showForm = status.repoUrl === null || editing
  const lastSync = status.lastSync ? new Date(status.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null

  return (
    <li className={status.repoUrl !== null && !status.error ? 'step step--done' : 'step'}>
      <h3>Nod</h3>
      <p>
        Nod escribe cada día el resumen de tu correo y tus reuniones en tu vault de Obsidian, y Anduril los muestra y te avisa. Anduril
        clona el vault con Git usando tus credenciales; el README explica cómo prepararlo.
      </p>
      {showForm ? (
        <form
          className="setup__shared"
          onSubmit={(e) => {
            e.preventDefault()
            void setRepo('save', url).then((ok) => {
              if (!ok) return
              setEditing(false)
              setUrl('')
            })
          }}
        >
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/usuario/anduril-notes.git"
            aria-label="Repositorio del vault"
            autoComplete="off"
            spellCheck={false}
          />
          <div className="setup__actions">
            {editing && (
              <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => setEditing(false)}>
                Cancelar
              </button>
            )}
            <button type="submit" className="btn btn--primary" disabled={busy !== null || !url.trim()}>
              {busy === 'save' ? 'Clonando…' : 'Conectar vault'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="setup__shared-project">
            Vault: <span title={status.repoUrl ?? undefined}>{status.repoUrl}</span>{' '}
            <button type="button" className="link-btn" disabled={busy !== null} onClick={() => setEditing(true)}>
              Cambiar
            </button>
          </p>
          <p className="setup__shared-project">{lastSync ? `Última sincronización: ${lastSync}` : 'Todavía no se sincronizó.'}</p>
          <div className="setup__actions">
            <button type="button" className="btn btn--ghost" disabled={busy !== null} onClick={() => void setRepo('off', null)}>
              {busy === 'off' ? 'Desconectando…' : 'Desconectar'}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy !== null}
              onClick={() => {
                setBusy('sync')
                void window.anduril.syncNod().then((next) => {
                  setBusy(null)
                  setStatus(next)
                })
              }}
            >
              {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar ahora'}
            </button>
          </div>
        </>
      )}
      {(error ?? status.error) && (
        <p className="setup__error" role="alert">
          {error ?? status.error}
        </p>
      )}
    </li>
  )
}
