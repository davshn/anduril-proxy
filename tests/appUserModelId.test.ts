import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { APP_USER_MODEL_ID } from '../src/main/adapters/appUserModelId'

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as { build: { appId: string } }

describe('AppUserModelID', () => {
  it('matches the appId electron-builder stamps on the Start Menu shortcut', () => {
    expect(APP_USER_MODEL_ID).toBe(packageJson.build.appId)
  })

  it('is the id the main process gives Windows', () => {
    const main = readFileSync('src/main/index.ts', 'utf8')
    expect(main).toContain('app.setAppUserModelId(APP_USER_MODEL_ID)')
    expect(main.match(/setAppUserModelId\(/g)).toHaveLength(1)
  })
})
