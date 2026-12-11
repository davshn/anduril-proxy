import { execFile } from 'node:child_process'
import type { GitRunner } from '../app/nodSync'

/** A clone or push that has not answered by then is stuck, most likely waiting for a sign-in. */
const TIMEOUT_MS = 120_000

/**
 * Runs the system's git without a shell, so no argument is ever read as a command. Git uses the
 * user's own credentials (Git Credential Manager or SSH) and never stops to ask in a terminal.
 */
export const runGit: GitRunner = (args, cwd) =>
  new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      { cwd, timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 10 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout)
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return reject(new Error('No encontré Git. Instala Git for Windows.'))
        const detail = stderr.trim().split(/\r?\n/).slice(-3).join(' ')
        reject(new Error(detail || error.message))
      }
    )
  })
