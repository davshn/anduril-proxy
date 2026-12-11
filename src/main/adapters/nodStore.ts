import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { NodConfig, NodConfigRepository, NodStateRepository } from '../app/nodSync'

const ConfigSchema = z.object({ repoUrl: z.string().min(1) })
const StateSchema = z.object({ applied: z.array(z.string()) })

function readJson(file: string): unknown {
  if (!existsSync(file)) return undefined
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(app.getPath('userData'), { recursive: true })
  const temp = `${file}.tmp`
  writeFileSync(temp, JSON.stringify(value, null, 2))
  renameSync(temp, file)
}

/** Anduril's own clone of the vault. Git rebuilds it from the remote at any time. */
export const nodVaultDir = (): string => join(app.getPath('userData'), 'nod-vault')

/** The vault's remote. Not secret: git signs in with the user's own credentials. */
export class NodConfigFileStore implements NodConfigRepository {
  private readonly file = join(app.getPath('userData'), 'nod.json')

  load(): NodConfig | null {
    const parsed = ConfigSchema.safeParse(readJson(this.file))
    return parsed.success ? parsed.data : null
  }

  save(config: NodConfig | null): void {
    if (config === null) rmSync(this.file, { force: true })
    else writeJson(this.file, config)
  }
}

/** The requests already applied. A damaged file would apply them again, so it fails loudly. */
export class NodStateFileStore implements NodStateRepository {
  private readonly file = join(app.getPath('userData'), 'nod-state.json')

  load(): string[] {
    const raw = readJson(this.file)
    if (raw === undefined && !existsSync(this.file)) return []
    const parsed = StateSchema.safeParse(raw)
    if (!parsed.success) throw new Error(`El archivo de pedidos de Nod está dañado: ${this.file}`)
    return parsed.data.applied
  }

  save(applied: string[]): void {
    writeJson(this.file, { applied })
  }
}
