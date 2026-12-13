import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { MeetConfig } from '../app/meetSettings'

const ConfigSchema = z.object({ botName: z.string().min(1).max(200) })

/** The Meet bot's name. Not secret: the Groq key lives in the secure store. */
export class MeetConfigFileStore {
  private readonly file = join(app.getPath('userData'), 'meet-bot.json')

  load(): MeetConfig | null {
    if (!existsSync(this.file)) return null
    try {
      const parsed = ConfigSchema.safeParse(JSON.parse(readFileSync(this.file, 'utf8')))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  save(config: MeetConfig | null): void {
    if (config === null) return rmSync(this.file, { force: true })
    mkdirSync(app.getPath('userData'), { recursive: true })
    const temp = `${this.file}.tmp`
    writeFileSync(temp, JSON.stringify(config, null, 2))
    renameSync(temp, this.file)
  }
}
