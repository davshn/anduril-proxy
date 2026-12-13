import { SharedSetup } from './SharedSetup'
import { NodSetup } from './NodSetup'
import { MeetBotSetup } from './MeetBotSetup'

export function Setup(): React.JSX.Element {
  return (
    <section className="setup" aria-label="Ajustes">
      <p className="setup__intro">
        Conecta el vault donde Nod escribe tu correo y tus reuniones, las listas que compartes con otras personas y el bot que transcribe
        tus llamadas.
      </p>
      <ol className="setup__steps">
        <NodSetup />
        <SharedSetup />
        <MeetBotSetup />
      </ol>
    </section>
  )
}
