import type { SharedSnapshot } from '../src/shared/types'

/** Ana's shared lists: "Casa" with Luis, and an invitation to "Oficina" she has not answered. */
export const SNAPSHOT: SharedSnapshot = {
  userId: 'u-ana',
  email: 'ana@gmail.com',
  people: [
    { id: 'u-ana', email: 'ana@gmail.com', name: 'Ana Pérez' },
    { id: 'u-luis', email: 'luis@gmail.com', name: 'Luis Gómez' },
    { id: 'u-eva', email: 'eva@gmail.com', name: '' }
  ],
  lists: [
    { id: 'l-1', name: 'Casa', ownerId: 'u-ana', createdAt: '2026-12-01T10:00:00Z', accepted: true },
    { id: 'l-2', name: 'Oficina', ownerId: 'u-luis', createdAt: '2026-12-02T10:00:00Z', accepted: false }
  ],
  members: [
    { listId: 'l-1', email: 'ana@gmail.com', addedAt: '2026-12-01T10:00:00Z', acceptedAt: '2026-12-01T10:00:00Z' },
    { listId: 'l-1', email: 'luis@gmail.com', addedAt: '2026-12-01T11:00:00Z', acceptedAt: '2026-12-01T12:00:00Z' },
    { listId: 'l-1', email: 'eva@gmail.com', addedAt: '2026-12-01T13:00:00Z', acceptedAt: null },
    { listId: 'l-2', email: 'ana@gmail.com', addedAt: '2026-12-02T10:00:00Z', acceptedAt: null }
  ],
  tasks: [
    {
      id: 'st-1',
      listId: 'l-1',
      name: 'Comprar pan',
      description: 'Integral\ndel grande',
      status: 'todo',
      assigneeEmail: 'luis@gmail.com',
      createdBy: 'u-ana',
      createdAt: '2026-12-01T10:00:00Z',
      updatedBy: 'u-ana',
      updatedAt: '2026-12-01T10:00:00Z'
    },
    {
      id: 'st-2',
      listId: 'l-1',
      name: 'Barrer',
      description: '',
      status: 'done',
      assigneeEmail: null,
      createdBy: 'u-luis',
      createdAt: '2026-12-01T10:00:00Z',
      updatedBy: 'u-luis',
      updatedAt: '2026-12-01T10:00:00Z'
    },
    {
      id: 'st-3',
      listId: 'l-2',
      name: 'Informe secreto',
      description: '',
      status: 'todo',
      assigneeEmail: null,
      createdBy: 'u-luis',
      createdAt: '2026-12-02T10:00:00Z',
      updatedBy: 'u-luis',
      updatedAt: '2026-12-02T10:00:00Z'
    }
  ],
  syncedAt: '2026-12-11T10:00:00Z'
}
