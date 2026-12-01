# Anduril rebrand

Objective: rename Narsil Proxy to Anduril Proxy (every reference and the skins), with no other behavior change.
Branch: feat/anduril-rebrand. Delivery: single PR, owner pushes. Test runner: `npm test`, `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`.

## Specs

- S1: "lo único que vamos a cambiar son los skins y toda llamada a Narsil por Anduril": every user-facing and code reference to Narsil (any casing) reads Anduril, including names, identifiers, strings, config, docs and package metadata.
- S2: the skins (pet, tray, icons, palette) become Anduril branding. Owner chose option A: "Apruebo el plan, ve con la A": every skin is built from the forest-cobra head in `anduril-bot/concepts/anduril` (still from `anduril-cobra-gems.png`, loop from `anduril-head-animation.gif`), with a new earth/forest palette.
- S3: kept as Narsil: names of other repositories (`narsil-skin`, `narsilPet`), the historical logbooks in `odd/tasks/` other than this one, the applied migration `supabase/migrations/20261127072038_shared_lists.sql`, and the former data folder name `narsil-proxy` the migration reads.
- S4: one-time startup migration: `%APPDATA%\narsil-proxy` moves to the new userData folder when that is missing or empty; when the move fails, the app tells the user to close Narsil and quits without touching either folder.
- S5: README covers the installer note (uninstall Narsil first, re-enable open at login) and the MCP re-registration (`claude mcp remove narsil`, `claude mcp add anduril ...`).

## Tasks

- [x] T1 (S4) inline: userData migration + test. Commit fd17281.
- [x] T2 (S1) inline: identifiers, file names, IPC channels, MCP server, pipe and discovery file, package metadata. Commit b7a1a2a.
- [x] T3 (S1, S5) inline: user-facing strings, comments and docs. Commit c0fe79c.
- [x] T4 (S2) inline: Anduril skins and palette. Last commit of the branch.

## Log

- L1 (2026-12-01, owner): "Vamos a hacer un cambio en Narsil Proxy. Quiero volverlo Anduril Proxy. Es decir, lo único que vamos a cambiar son los skins y toda llamada a Narsil por Anduril. Revisa el plan. Sí."
- L2 (2026-12-01, owner): "Apruebo el plan, ve con la A". Defaults kept: one-time userData migration with a test, installer note, MCP re-registration steps.
- L3 (2026-12-01): skins built from anduril-bot 42e50cba `concepts/anduril`: black background cleared by a flood fill from the border, `anduril.png` (256 px still), `anduril.webp` (144 px loop, every third frame of the 20 fps head animation), `icon.png`/`icon-512.png`/`icon.ico` (head on a round forest badge with a bark rim). Poses share the drawing and show as a glow (accent pulsing while triaging, warning, danger, success). Forest palette checked for contrast: body text 5.5:1 or more in both themes. Checks: npm test 481 passed, typecheck, lint, format:check, build all clean.
- L4 (2026-12-01, owner via orchestrator): "Para hacer las skins, los P3 y demás, las animaciones, puedes usar el navegador y usar Flow y Gemini, todo lo que necesites, no hay ningún problema." Uploading the concept art to Gemini was refused by this session's permission classifier ("Unsanctioned Communication"), so no asset was made with Gemini or Flow; the skins stay as built in L3.
- L5 (2026-12-01): independent verifier: S1-S5 PASS. Its caveat that Chromium could create userData entries before main runs is now handled: the migration clears a userData that holds none of the app's own files (`secrets`, `tasks.json`, `rules.json`, `shared.json`, `shared-cache.json`) and then renames. New test covers it.
- L6 (2026-12-01): gentle-ai review of fd17281 (risk, resilience, reliability): approved and acknowledged, with informational findings. Fixed on the branch: Chromium leftovers are set aside and put back if the move fails (R1-001, R3-001), transient EPERM/EACCES/EBUSY renames are retried (R4-001), a folder another Anduril moved first counts as nothing to do (R3-003), and a `kept` result is logged when the Narsil data stays behind (R4-002). Tests cover each (R3-002).
- L7 (2026-12-01): gentle-ai review of 873a2ad..4c0bf25 found a CRITICAL race (two instances starting together could delete migrated data through the shared set-aside folder). One bounded correction, b8ead53: per-process set-aside folder, data moved in by another instance goes back untouched, a set-aside folder holding app data is never deleted; a test reproduces the race. Targeted validation approved; acknowledged. Advisory follow-ups left open: retry the rollback rename, keep the app-data list in step with every userData file, a false error dialog when two first starts race, and tests for exhausted retries and a failed rollback.
