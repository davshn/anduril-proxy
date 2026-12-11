# Nod feeds Anduril through the Obsidian vault

Objective: Nod (self-hosted on the Oracle VM) rewrites a daily mail summary and the meetings list in the `anduril-notes` vault; Anduril reads them from its own clone, shows them, reminds the user of the meetings, and syncs Pendientes both ways through separate files.
Branch: feat/nod-vault. Delivery: ask-on-risk. Test runner: `npm test` (Vitest), `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`.

## Specs

- S1: "nod lee mi correo todos los dias y me hace un resumen que me pone en la ventana de correo de anduril , en la pestana de reuniones me pone todas mis reuniones y anduril se encarga solo de avisarme, y puede modificar y leer pendientes desde anduril"
- S2: "las ponemos en un obsidian conectado a mi github, nod pone las actualizaciones, cuando anduril se conecte lee obsidian local y actualiza"
- S3: "solo escriba en un archivo el correo de cada dia y lo reescriba a diario, igual con las reuniones, no necesito tener un historial"
- S4 (agreed layout): every file lives in the vault folder `Nod/`, never `Anduril/` (the robot's notes). `Nod/Correo.md` and `Nod/Reuniones.md` and `Nod/Pedidos.md` are written only by Nod; `Nod/Pendientes.md` only by Anduril. Meetings: one per line, `- YYYY-MM-DD HH:MM-HH:MM | title | link | location`, local time. Requests: one per line with its own id, `- <id> | nueva | name | project | description` or `- <id> | estado | <task id> | <status>`; each id is applied once.
- S5 (agreed): "Clon propio": Anduril keeps its own clone of the vault in its data folder and runs git pull, commit and push itself.
- S6 (agreed): phase 1 keeps the Gmail, Outlook and Calendar code; the user removes accounts in Ajustes. Vault meetings and the summary work with zero accounts.
- S7: UI text in neutral Spanish; code and docs in English. Nod's text is shown as plain text, never HTML; only https meeting links open.

## Tasks

- T1 [S3, S4] Pure parsers for `Reuniones.md` and `Pedidos.md` and the `Pendientes.md` writer. Route: inline.
- T2 [S2, S4, S5] VaultSync: git through an injected runner, clone, pull, apply requests once, write Pendientes, commit and push, timer. Route: inline.
- T3 [S1, S6, S7] Wiring: vault meetings in the service, summary in the mail tab, Nod section in Ajustes, no forced Ajustes with zero accounts when the vault is set. Route: inline.
- T4 [S1-S7] README: file formats, Nod schedules, the VM mount. Route: inline.

## Log

- L1 (2026-12-11): "que tal esto, eliminamos la conexion de anduril a mi correo y calendario, nod lee mi correo todos los dias y me hace un resumen que me pone en la ventana de correo de anduril , en la pestana de reuniones me pone todas mis reuniones y anduril se encarga solo de avisarme, y puede modificar y leer pendientes desde anduril" then "1, por fases", then the vault idea (S2), "1, la misma VM" plus S3, then "Clon propio".
- L2: Risk: item 2 (an outside system changes the user's tasks; Anduril runs git with the user's credentials). Independent verifier at the feature's end.
- L3: T1 to T4 done inline (39a9f47, ec6ec40, 24abb82, ac10dc8, 63ca58f). T2's sync tests were written after its code, so no RED was seen for them; a mutation check showed they catch a request applied twice. RED then GREEN for setExternalMeetings and for publishing local meetings before a slow pull. All five checks pass.
- L4: The independent verifier covered S1-S7 and found one blocker: an id repeated in one `Pedidos.md` was applied twice. Fixed with a RED→GREEN test; links in the vault (`Nod/` or a file being a symlink) are no longer read or written. 527/527 tests, typecheck, lint, format and build pass. Not checked in the running app: the owner launches it.
- L5: Native review (risk, reliability) approved and acknowledged at 1bd193b with advisory warnings. Fixed here with RED→GREEN tests: a token in an https address is refused (R1-001); changing the address waits for a queued sync (R3-001); a leftover or cut-short clone is removed before cloning again (R3-002); a failed pull after a rejected push aborts its rebase (R3-003); a clone with no upstream pushes with `-u origin HEAD` (R3-005). Left as is: the 5000-id cap (R3-004) and replaying a batch if saving the ids fails after applying it (R3-006), both documented trade-offs.
