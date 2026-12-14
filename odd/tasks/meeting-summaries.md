# A tab shows Nod's summaries of the last calls and asks Nod to mail them or turn them into tasks

Objective: a **Resúmenes** tab lists the 10 most recent files of `Nod/Resumenes/`; each summary has a button that asks Nod to mail it and one that asks Nod to turn it into tasks, for the user or for a member of a shared list.
Branch: feat/meeting-summaries. Delivery: ask-on-risk. Test runner: `npm test` (Vitest), `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`.

## Specs

- S1: "tambien quiero una pestana que me muestre los resumenes generados de las ultimas 10 reuniones": a tab lists the 10 most recent summaries Nod wrote to `Nod/Resumenes/`, newest first, each with its title and date (from the file name) and Nod's text as plain text.
- S2: "y la opcion de enviarlos a travez de un correo usando nod": each summary has a field for the recipients and a button. Anduril has no mail account, so it appends a line to `Nod/Solicitudes.md`, a file only Anduril writes, and Nod sends the mail.
- S3: "o generar pendientes para mi o para alguien mas": each summary has a button that asks Nod, through the same file, to turn the summary into tasks: the user's own, or tasks of a shared list the user accepted, with an optional member in charge. Nod creates them through the existing `Nod/Pedidos.md`.
- S4 (agreed): `Nod/Solicitudes.md` holds one request per line with an id Anduril never reuses: `- <id> | <ISO time> | correo | <summary file> | <addresses>`, `- <id> | <ISO time> | pendientes | <summary file> | mias`, `- <id> | <ISO time> | pendientes | <summary file> | compartida | <list id> | <assignee email or empty>`.
- S5 (agreed): Anduril shows under each summary what it asked of Nod and when. It does not know whether Nod did it (assumption accepted by the owner).
- S6 (agreed): the README documents the file and the instruction the owner adds to Nod. UI text in neutral Spanish; code and docs in English.

## Tasks

- T1 [S1, S4] Pure domain: summary file names, the 10 latest, parsing and rendering `Nod/Solicitudes.md`, checking a request. Route: inline. Done: 5aa08f1 (RED then GREEN, 11 tests).
- T2 [S1, S2, S3, S4] NodSync reads the summaries and the requests into its status and appends a request, committed and pushed. Route: inline. Done: 5aa08f1 (RED then GREEN, 5 tests).
- T3 [S1, S2, S3, S5] IPC, preload and the Resúmenes tab with its two forms. Route: inline. Done: e4313e6 (view helpers tested; the tab itself not tried in the running app).
- T4 [S6] README: the tab, the file and Nod's instruction. Route: inline. Done: e4313e6. Nod's instruction pending the owner adding it to Nod.

## Log

- L1 (2026-12-13, owner, verbatim): "tambien quiero una pestana que me muestre los resumenes generados de las ultimas 10 reuniones, y la opcion de enviarlos a travez de un correo usando nod, o generar pendientes para mi o para alguien mas"
- L2 (2026-12-13): Anduril does not read `Nod/Resumenes/` today and has no file that asks Nod for anything; it has no mail account and no model of its own. The owner approved the plan with requests to Nod ("Sí, adelante"). "Alguien más" can only be a member of a shared list the user accepted.
