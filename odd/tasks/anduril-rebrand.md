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

- T1 (S4) inline: userData migration + test.
- T2 (S1) inline: identifiers, file names, IPC channels, MCP server, pipe and discovery file, package metadata.
- T3 (S1, S5) inline: user-facing strings, comments and docs.
- T4 (S2) inline: Anduril skins and palette.

## Log

- L1 (2026-12-01, owner): "Vamos a hacer un cambio en Narsil Proxy. Quiero volverlo Anduril Proxy. Es decir, lo único que vamos a cambiar son los skins y toda llamada a Narsil por Anduril. Revisa el plan. Sí."
- L2 (2026-12-01, owner): "Apruebo el plan, ve con la A". Defaults kept: one-time userData migration with a test, installer note, MCP re-registration steps.
