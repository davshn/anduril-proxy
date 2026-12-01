# anduril-proxy

Workflow rules (plan, git, pull requests, reviews) live in the owner's working agreement: E:\Proyectos\narsil-boss\CLAUDE.md, section "The owner's working agreement".

## Never launch Anduril

An agent never launches Anduril: not `npm start`, not `npm run dev`, not the installer that `npm run dist` builds, and not the built or installed app. The same goes for Narsil, the app's former name, if it is still installed.

Anduril runs on the owner's real data in `%APPDATA%\anduril-proxy` (formerly `%APPDATA%\narsil-proxy`, which Anduril moves there on its first start): their connected accounts, their DPAPI-encrypted secrets (OAuth tokens, the Anthropic key, the shared-lists session) and their real mail. A launched copy polls those accounts, triages mail with Claude and can act on it. If a check needs the running app, ask the owner to launch it.

## Stack

Electron with electron-vite, React and TypeScript. Tests use Vitest. Shared lists use Supabase (`supabase/migrations/`, `supabase/tests/`).

## Checks

Run these before every push. None of them launches the app:

```powershell
npm test
```

```powershell
npm run typecheck
```

```powershell
npm run build
```

```powershell
npm run lint
```

```powershell
npm run format:check
```

`npm run format` fixes what `format:check` reports. The CI workflow (`.github/workflows/ci.yml`) runs all five on every pull request and push to `main`.

Workflow actions are pinned by full commit SHA, with the version tag in a trailing comment (`uses: actions/checkout@<sha> # vX.Y.Z`). Never pin by tag or branch. Dependabot (`.github/dependabot.yml`) opens one grouped pull request a month that bumps the SHA and its comment together, and another for the npm packages of the app and of `tools/eslint`.

ESLint lives in `tools/eslint`, a separate package with its own lockfile, because typescript-eslint does not support TypeScript 7 yet: there it runs on TypeScript 6, while the app keeps TypeScript 7. `npm install` installs it through the root `postinstall` script.

The Supabase policy tests (`npx supabase db start`, then `npx supabase test db`) need Docker and run against a local database, never the owner's project.
