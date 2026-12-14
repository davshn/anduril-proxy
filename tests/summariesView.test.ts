import { describe, expect, it } from 'vitest'
import { askLine, listChoices } from '../src/renderer/src/components/summariesView'
import { SNAPSHOT } from './sharedSnapshot'

const base = { id: 's-1', at: '2026-12-13T23:00:00.000Z', file: '2026-12-13 1800 Clase.md' }

describe('listChoices', () => {
  it('offers the accepted lists with the members who accepted, by name when they have one', () => {
    expect(listChoices(SNAPSHOT)).toEqual([
      {
        id: 'l-1',
        name: 'Casa',
        members: [
          { email: 'ana@gmail.com', label: 'Ana Pérez' },
          { email: 'luis@gmail.com', label: 'Luis Gómez' }
        ]
      }
    ])
  })

  it('offers none without a session', () => {
    expect(listChoices(null)).toEqual([])
  })
})

describe('askLine', () => {
  it('says what was asked of Nod', () => {
    expect(askLine({ ...base, kind: 'mail', to: ['a@example.com', 'b@example.com'] }, SNAPSHOT)).toBe(
      'Correo a a@example.com, b@example.com'
    )
    expect(askLine({ ...base, kind: 'tasks' }, SNAPSHOT)).toBe('Pendientes para ti')
    expect(askLine({ ...base, kind: 'tasks', listId: 'l-1' }, SNAPSHOT)).toBe('Pendientes en «Casa»')
    expect(askLine({ ...base, kind: 'tasks', listId: 'l-1', assignee: 'luis@gmail.com' }, SNAPSHOT)).toBe(
      'Pendientes en «Casa» para Luis Gómez'
    )
  })

  it('still reads when the list is gone or there is no session', () => {
    expect(askLine({ ...base, kind: 'tasks', listId: 'gone', assignee: 'x@example.com' }, null)).toBe(
      'Pendientes en una lista compartida para x@example.com'
    )
  })
})
