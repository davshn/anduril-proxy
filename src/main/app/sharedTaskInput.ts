import type { SharedList, SharedSnapshot, SharedTaskInput } from '@shared/types'

export interface SharedPersonOut {
  email: string
  name: string
}

/** What a shared task change asks for. Fields left out keep their value; a null or empty assignee unassigns. */
export interface SharedTaskRequest {
  id?: string
  listId?: string
  name?: string
  description?: string
  assignee?: string | null
}

/** The errors a shared task change can hit, in the words of whoever reads them. */
export interface SharedTaskMessages {
  unknownTask: string
  unknownList: string
  needsListAndName: string
  ambiguousAssignee(query: string, people: string): string
  unknownAssignee(list: string, query: string, people: string): string
}

export const nameOf = (snapshot: SharedSnapshot, email: string): string => snapshot.people.find((p) => p.email === email)?.name ?? ''

/** Members who accepted, then pending invitations, each in the order they were added. */
export function members(snapshot: SharedSnapshot, listId: string): SharedSnapshot['members'] {
  const pending = (accepted: string | null): number => (accepted === null ? 1 : 0)
  return snapshot.members
    .filter((m) => m.listId === listId)
    .sort((a, b) => pending(a.acceptedAt) - pending(b.acceptedAt) || a.addedAt.localeCompare(b.addedAt))
}

/** Compares names the way people type them: no case, no accents, single spaces. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

const describe = (people: SharedPersonOut[]): string => people.map((p) => (p.name ? `${p.name} (${p.email})` : p.email)).join(', ')

/**
 * The email of the accepted member `query` names: their email, their full name or their first
 * name. Fails when nobody or more than one person matches, so whoever asked can say which one.
 */
function resolveAssignee(snapshot: SharedSnapshot, list: SharedList, query: string, messages: SharedTaskMessages): string {
  const accepted = members(snapshot, list.id).filter((m) => m.acceptedAt !== null)
  const people = accepted.map((m) => ({ email: m.email, name: nameOf(snapshot, m.email) }))
  const wanted = fold(query)
  const tiers = [
    people.filter((p) => p.email === wanted),
    people.filter((p) => p.name && fold(p.name) === wanted),
    people.filter((p) => p.name && fold(p.name).split(' ')[0] === wanted)
  ]
  const matches = tiers.find((tier) => tier.length > 0) ?? []
  if (matches.length === 1) return matches[0]!.email
  if (matches.length > 1) throw new Error(messages.ambiguousAssignee(query, describe(matches)))
  throw new Error(messages.unknownAssignee(list.name, query, describe(people)))
}

/**
 * The shared task to save for `request`, checked against the lists the user can see: the task
 * exists, its list is accepted and the assignee is a member who accepted.
 */
export function sharedTaskInput(snapshot: SharedSnapshot, request: SharedTaskRequest, messages: SharedTaskMessages): SharedTaskInput {
  const current = request.id === undefined ? undefined : snapshot.tasks.find((t) => t.id === request.id)
  if (request.id !== undefined && !current) throw new Error(messages.unknownTask)
  const listId = current?.listId ?? request.listId
  const name = request.name ?? current?.name
  if (!listId || name === undefined) throw new Error(messages.needsListAndName)
  const list = snapshot.lists.find((l) => l.id === listId && l.accepted)
  if (!list) throw new Error(messages.unknownList)
  const assigneeEmail =
    request.assignee === undefined
      ? (current?.assigneeEmail ?? null)
      : request.assignee === null || request.assignee.trim() === ''
        ? null
        : resolveAssignee(snapshot, list, request.assignee, messages)
  return {
    ...(current ? { id: current.id } : {}),
    listId,
    name,
    description: request.description ?? current?.description ?? '',
    assigneeEmail
  }
}
