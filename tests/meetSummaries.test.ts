import { describe, expect, it } from 'vitest'
import {
  ASKS_FILE,
  SUMMARIES_FOLDER,
  checkAsk,
  latestSummaryFiles,
  parseAsks,
  renderAsks,
  summaryInfo
} from '../src/main/domain/meetSummaries'
import type { SummaryAsk } from '../src/shared/types'
import { SNAPSHOT } from './sharedSnapshot'

const FILE = '2026-12-13 1800 Clase con Rivka.md'
const AT = '2026-12-13T23:00:00.000Z'
const list = SNAPSHOT.lists.find((l) => l.accepted)!
const member = SNAPSHOT.members.find((m) => m.listId === list.id && m.acceptedAt !== null)!

describe('summaryInfo', () => {
  it('reads the title and the local start from the file name', () => {
    expect(summaryInfo(FILE)).toEqual({ title: 'Clase con Rivka', start: new Date(2026, 11, 13, 18, 0).toISOString() })
    expect(summaryInfo('2026-12-13 0900 Plan (2).md')?.title).toBe('Plan (2)')
  })

  it('refuses a name that is not a summary', () => {
    expect(summaryInfo('notas.md')).toBeNull()
    expect(summaryInfo('2026-13-40 0900 Plan.md')).toBeNull()
    expect(summaryInfo('2026-12-13 2560 Plan.md')).toBeNull()
    expect(summaryInfo('2026-12-13 0900 Plan.txt')).toBeNull()
    expect(summaryInfo('2026-12-13 0900 a | b.md')).toBeNull()
  })
})

describe('latestSummaryFiles', () => {
  it('keeps the ten most recent summaries, newest first', () => {
    const names = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')} 0900 Plan.md`)
    const latest = latestSummaryFiles([...names, 'README.md'])
    expect(latest).toHaveLength(10)
    expect(latest[0]).toBe('2026-12-12 0900 Plan.md')
    expect(latest[9]).toBe('2026-12-03 0900 Plan.md')
  })
})

describe('checkAsk', () => {
  const context = { files: [FILE], shared: SNAPSHOT }

  it('takes the recipients of a mail, separated by commas, semicolons or spaces', () => {
    expect(checkAsk({ kind: 'mail', file: FILE, to: ' ana@example.com; luis@example.com,eva@example.com ' }, context)).toEqual({
      kind: 'mail',
      file: FILE,
      to: ['ana@example.com', 'luis@example.com', 'eva@example.com']
    })
  })

  it('refuses a mail without a valid address or with too many', () => {
    expect(() => checkAsk({ kind: 'mail', file: FILE, to: '  ' }, context)).toThrow('Escribe al menos un correo.')
    expect(() => checkAsk({ kind: 'mail', file: FILE, to: 'ana@example.com, luis' }, context)).toThrow('"luis" no es un correo.')
    expect(() => checkAsk({ kind: 'mail', file: FILE, to: 'a|b@example.com' }, context)).toThrow('no es un correo')
    const many = Array.from({ length: 11 }, (_, i) => `p${i}@example.com`).join(', ')
    expect(() => checkAsk({ kind: 'mail', file: FILE, to: many }, context)).toThrow('A lo sumo 10 correos.')
  })

  it('refuses a summary that is not in the list', () => {
    expect(() => checkAsk({ kind: 'mail', file: '../Correo.md', to: 'ana@example.com' }, context)).toThrow(
      'Ese resumen ya no está en el vault.'
    )
  })

  it("takes tasks for the user's own list", () => {
    expect(checkAsk({ kind: 'tasks', file: FILE }, context)).toEqual({ kind: 'tasks', file: FILE })
  })

  it('takes tasks for an accepted shared list and one of its members', () => {
    expect(checkAsk({ kind: 'tasks', file: FILE, listId: list.id, assignee: member.email }, context)).toEqual({
      kind: 'tasks',
      file: FILE,
      listId: list.id,
      assignee: member.email
    })
    expect(checkAsk({ kind: 'tasks', file: FILE, listId: list.id, assignee: '' }, context)).toEqual({
      kind: 'tasks',
      file: FILE,
      listId: list.id
    })
  })

  it('refuses a shared list the user is not in, a stranger, and a missing session', () => {
    expect(() => checkAsk({ kind: 'tasks', file: FILE, listId: 'nope' }, context)).toThrow(
      'Esa lista compartida no existe o no la aceptaste.'
    )
    expect(() => checkAsk({ kind: 'tasks', file: FILE, listId: list.id, assignee: 'otro@example.com' }, context)).toThrow(
      'no es miembro de esa lista'
    )
    expect(() => checkAsk({ kind: 'tasks', file: FILE, listId: list.id }, { files: [FILE], shared: null })).toThrow(
      'Inicia sesión en las listas compartidas'
    )
  })
})

describe('renderAsks and parseAsks', () => {
  const asks: SummaryAsk[] = [
    { id: 's-1', at: AT, kind: 'mail', file: FILE, to: ['ana@example.com', 'luis@example.com'] },
    { id: 's-2', at: AT, kind: 'tasks', file: FILE },
    { id: 's-3', at: AT, kind: 'tasks', file: FILE, listId: 'l1', assignee: 'ana@example.com' },
    { id: 's-4', at: AT, kind: 'tasks', file: FILE, listId: 'l1' }
  ]

  it('writes one request per line and reads them back', () => {
    const text = renderAsks(asks)
    expect(text).toContain(`- s-1 | ${AT} | correo | ${SUMMARIES_FOLDER}/${FILE} | ana@example.com, luis@example.com`)
    expect(text).toContain(`- s-2 | ${AT} | pendientes | ${SUMMARIES_FOLDER}/${FILE} | mias`)
    expect(text).toContain(`- s-3 | ${AT} | pendientes | ${SUMMARIES_FOLDER}/${FILE} | compartida | l1 | ana@example.com`)
    expect(text).toContain(`- s-4 | ${AT} | pendientes | ${SUMMARIES_FOLDER}/${FILE} | compartida | l1 |`)
    expect(text).toContain(ASKS_FILE)
    expect(parseAsks(text)).toEqual(asks)
  })

  it('skips a line it cannot read', () => {
    expect(parseAsks(`- s-1 | ${AT} | otra | x\n- nope\n- s-2 | ayer | correo | ${SUMMARIES_FOLDER}/${FILE} | a@b.co`)).toEqual([])
  })
})
