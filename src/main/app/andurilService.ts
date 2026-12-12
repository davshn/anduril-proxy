import type { Meeting, ReminderAlert } from '@shared/types'
import { dueReminders } from '../domain/reminders'

const REMINDER_TICK_MS = 15_000

export interface AndurilEvents {
  meetingsChanged(meetings: Meeting[]): void
  reminder(alert: ReminderAlert): void
}

export interface AndurilDeps {
  events: AndurilEvents
}

/** Application core: holds the meetings each source sent, such as Nod's vault, and fires their reminders. */
export class AndurilService {
  private readonly events: AndurilEvents
  private readonly meetingsBySource = new Map<string, Meeting[]>()
  private meetings: Meeting[] = []
  private readonly firedReminders = new Set<string>()
  private readonly timers: NodeJS.Timeout[] = []

  constructor(deps: AndurilDeps) {
    this.events = deps.events
  }

  start(): void {
    this.timers.push(setInterval(() => this.checkReminders(), REMINDER_TICK_MS))
  }

  stop(): void {
    this.timers.forEach(clearInterval)
    this.timers.length = 0
  }

  /**
   * Meetings from a source, such as Nod's vault (`source` 'nod'). They are shown and reminded,
   * and stay until the source sends its next list.
   */
  setExternalMeetings(source: string, meetings: Meeting[]): void {
    this.meetingsBySource.set(source, meetings)
    this.meetings = [...this.meetingsBySource.values()].flat().sort((a, b) => a.start.localeCompare(b.start))
    this.events.meetingsChanged(this.meetings)
    this.checkReminders()
  }

  upcomingMeetings(): Meeting[] {
    return this.meetings
  }

  private checkReminders(): void {
    for (const alert of dueReminders(this.meetings, new Date(), this.firedReminders)) {
      this.firedReminders.add(alert.key)
      this.events.reminder(alert)
    }
  }
}
