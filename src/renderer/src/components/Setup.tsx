import { SharedSetup } from './SharedSetup'
import { NodSetup } from './NodSetup'

export function Setup(): React.JSX.Element {
  return (
    <section className="setup" aria-label="Ajustes">
      <p className="setup__intro">
        Conecta el vault donde Nod escribe tu correo y tus reuniones, y las listas que compartes con otras personas.
      </p>
      <ol className="setup__steps">
        <NodSetup />
        <SharedSetup />
      </ol>
    </section>
  )
}
