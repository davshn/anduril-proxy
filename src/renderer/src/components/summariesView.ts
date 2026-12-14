import type { SharedSnapshot, SummaryAsk } from '@shared/types'

export interface ListChoice {
  id: string
  name: string
  /** The members who accepted, to put in charge of the tasks. */
  members: Array<{ email: string; label: string }>
}

/** The shared lists the user accepted, with the people Nod may put in charge. */
export function listChoices(snapshot: SharedSnapshot | null): ListChoice[] {
  if (!snapshot) return []
  const label = (email: string): string => snapshot.people.find((person) => person.email === email)?.name || email
  return snapshot.lists
    .filter((list) => list.accepted)
    .map((list) => ({
      id: list.id,
      name: list.name,
      members: snapshot.members
        .filter((member) => member.listId === list.id && member.acceptedAt !== null)
        .map((member) => ({ email: member.email, label: label(member.email) }))
    }))
}

/** What Anduril asked of Nod, in words: "Correo a ana@example.com" or "Pendientes en «Casa» para Luis". */
export function askLine(ask: SummaryAsk, snapshot: SharedSnapshot | null): string {
  if (ask.kind === 'mail') return `Correo a ${ask.to.join(', ')}`
  if (ask.listId === undefined) return 'Pendientes para ti'
  const list = snapshot?.lists.find((l) => l.id === ask.listId)?.name
  const where = list ? `Pendientes en «${list}»` : 'Pendientes en una lista compartida'
  if (!ask.assignee) return where
  const name = snapshot?.people.find((person) => person.email === ask.assignee)?.name || ask.assignee
  return `${where} para ${name}`
}
