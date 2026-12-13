import { useEffect, useState } from 'react'
import type { MeetBotResult, MeetSettingsInput, MeetSettingsView } from '@shared/types'

/** "Bot de reuniones" in Ajustes: the Groq key it transcribes with, its name, and its own Google account. */
export function MeetBotSetup(): React.JSX.Element {
  const [settings, setSettings] = useState<MeetSettingsView | null>(null)
  const [key, setKey] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<'key' | 'remove' | 'name' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    void window.anduril.getMeetBot().then((state) => {
      setSettings(state.settings)
      setName(state.settings.botName)
    })
    return window.anduril.onMeetBotChanged((state) => setSettings(state.settings))
  }, [])

  async function save(label: 'key' | 'remove' | 'name', input: MeetSettingsInput, done: string): Promise<boolean> {
    setBusy(label)
    setError(null)
    setSaved(null)
    const result: MeetBotResult = await window.anduril.setMeetSettings(input)
    setBusy(null)
    setSettings(result.state.settings)
    if (!result.ok) setError(result.error ?? 'Algo salió mal.')
    else setSaved(done)
    // The saved name is what the bot uses: show it cleaned up, or the default for a blank one.
    if (result.ok && label === 'name') setName(result.state.settings.botName)
    return result.ok
  }

  return (
    <li className={settings?.hasGroqKey ? 'step step--done' : 'step'}>
      <h3>Bot de reuniones</h3>
      <p>
        En Reuniones, «Mandar a Anduril» manda un bot a la llamada de Google Meet. Graba lo que se dice, lo transcribe con Groq y deja la
        transcripción en el vault de Nod para que la resuma y saque pendientes. Avisa a los demás de que Anduril graba la llamada.
      </p>
      <form
        className="setup__shared"
        onSubmit={(e) => {
          e.preventDefault()
          void save('key', { groqKey: key }, 'Clave de Groq guardada.').then((ok) => ok && setKey(''))
        }}
      >
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={settings?.hasGroqKey ? 'Clave de Groq guardada' : 'Clave de Groq (gsk_…)'}
          aria-label="Clave de Groq"
          autoComplete="off"
          spellCheck={false}
        />
        <div className="setup__actions">
          {settings?.hasGroqKey && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy !== null}
              onClick={() => void save('remove', { groqKey: null }, 'Clave de Groq borrada.')}
            >
              {busy === 'remove' ? 'Borrando…' : 'Borrar clave'}
            </button>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy !== null || !key.trim()}>
            {busy === 'key' ? 'Guardando…' : 'Guardar clave'}
          </button>
        </div>
      </form>
      <form
        className="setup__shared"
        onSubmit={(e) => {
          e.preventDefault()
          void save('name', { botName: name }, 'Nombre guardado.')
        }}
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Anduril"
          aria-label="Nombre del bot en la llamada"
          maxLength={40}
          autoComplete="off"
        />
        <div className="setup__actions">
          <button type="button" className="btn btn--ghost" onClick={() => void window.anduril.meetBotSignIn()}>
            Iniciar sesión con la cuenta del bot
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy !== null || name === settings?.botName}>
            {busy === 'name' ? 'Guardando…' : 'Guardar nombre'}
          </button>
        </div>
      </form>
      <p className="setup__shared-project">
        Sin cuenta, el bot pide entrar como invitado con ese nombre. Con una cuenta de Google propia para el bot, Meet lo deja entrar con
        menos trabas.
      </p>
      {saved && <p className="setup__shared-project">{saved}</p>}
      {error && (
        <p className="setup__error" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}
