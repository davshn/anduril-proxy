import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Meeting } from '@shared/types'
import { AndurilService } from '../src/main/app/andurilService'

const at = (minutes: number): string => new Date(Date.now() + minutes * 60_000).toISOString()

const meeting = (source: string, id: string, minutes: number): Meeting => ({
  id: `${source}:${id}`,
  accountId: source,
  title: id,
  start: at(minutes),
  end: at(minutes + 30)
})

function makeService(): {
  service: AndurilService
  events: { meetingsChanged: ReturnType<typeof vi.fn>; reminder: ReturnType<typeof vi.fn> }
} {
  const events = { meetingsChanged: vi.fn(), reminder: vi.fn() }
  return { service: new AndurilService({ events }), events }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('AndurilService meetings', () => {
  it("shows Nod's meetings by start and reminds of the one about to begin", () => {
    const { service, events } = makeService()

    service.setExternalMeetings('nod', [meeting('nod', 'later', 120), meeting('nod', 'daily', 4)])

    expect(service.upcomingMeetings().map((m) => m.id)).toEqual(['nod:daily', 'nod:later'])
    expect(events.meetingsChanged).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'nod:daily' }),
      expect.objectContaining({ id: 'nod:later' })
    ])
    expect(events.reminder).toHaveBeenCalledTimes(1)
    expect(events.reminder.mock.calls[0]?.[0]).toMatchObject({ meeting: { id: 'nod:daily' }, thresholdMinutes: 5 })
  })

  it("replaces a source's meetings with its next list and keeps the other sources'", () => {
    const { service } = makeService()
    service.setExternalMeetings('nod', [meeting('nod', 'a', 60)])
    service.setExternalMeetings('other', [meeting('other', 'b', 30)])

    service.setExternalMeetings('nod', [])

    expect(service.upcomingMeetings().map((m) => m.id)).toEqual(['other:b'])
  })

  it('reminds of each meeting once per threshold', () => {
    const { service, events } = makeService()
    const list = [meeting('nod', 'standup', 10)]

    service.setExternalMeetings('nod', list)
    service.setExternalMeetings('nod', list)

    expect(events.reminder).toHaveBeenCalledTimes(1)
    expect(events.reminder.mock.calls[0]?.[0]).toMatchObject({ thresholdMinutes: 15 })
  })

  it('fires the next reminder on its own as time passes once started', () => {
    vi.useFakeTimers()
    const { service, events } = makeService()
    service.start()
    service.setExternalMeetings('nod', [meeting('nod', 'standup', 10)])
    expect(events.reminder).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(6 * 60_000)

    expect(events.reminder).toHaveBeenCalledTimes(2)
    expect(events.reminder.mock.calls[1]?.[0]).toMatchObject({ thresholdMinutes: 5 })

    service.stop()
    vi.advanceTimersByTime(60 * 60_000)
    expect(events.reminder).toHaveBeenCalledTimes(2)
  })
})
