# remove-mail-accounts

Objective: remove every mail and calendar account integration (Google and Microsoft), Claude triage and rules from Anduril; Nod now provides the mail summary and the meetings.
Branch: refactor/remove-mail-accounts. Delivery: ask-on-risk. Runner: Vitest (`npm test`).

## Specs

- S1. Remove the Google and Microsoft account integrations: Gmail, Google Calendar, Gmail rules, Outlook mail, Outlook calendar, Outlook rules and the Graph client, with their accounts, IPC, UI and tests. User: "Google y Outlook".
- S2. Remove what only worked with accounts: Claude triage and the Anthropic key, local and server rules, folders, meeting creation and weekly repeats, the inbox and new-mail notifications.
- S3. Keep Pendientes, shared lists (with their Google sign-in through Supabase), Nod sync, the Nod mail summary in the mail tab, Nod meetings in the meetings tab with their 15- and 5-minute reminders, and the pet.
- S4. MCP keeps the task tools, the shared-list tools and get_meetings (Nod meetings). It drops get_inbox, get_rules, list_folders, archive_email, delete_email, move_email, reply_email, create_meeting, create_rule, create_server_rule and get_status.
- S5. On start, Anduril deletes the stored secrets of the removed integrations (accounts, google-client, google-tokens and google-tokens.*, microsoft-client, microsoft-cache, microsoft-account.*, anthropic-key) and rules.json. User: "Sí, y borra tokens". It keeps shared-session, tasks.json, shared.json, shared-cache.json, nod.json and nod-state.json.
- S6. Drop the dependencies only the removed code used (@anthropic-ai/sdk, @azure/msal-node, @googleapis/calendar, @googleapis/gmail, google-auth-library) and update the README and package description.
- S7. `npm test`, `npm run typecheck`, `npm run build`, `npm run lint` and `npm run format:check` pass.

## Tasks

- T1 (S1, S2, S3) remove providers, accounts, triage and rules from the main process; slim AndurilService to Nod meetings and reminders. Route: inline. Status: pending.
- T2 (S1, S2, S3, S4) remove the mail, rules and account UI, IPC and MCP tools. Route: inline. Status: pending.
- T3 (S5) purge the removed secrets and rules.json on start, test-first. Route: inline. Status: pending.
- T4 (S6, S7) dependencies, README, full checks. Route: inline. Status: pending.

## Log

- L1 (2026-12-11) User: "bueno ya podemos eliminar la integracion de anduril con gmail, ya nod hace eso"
- L2 (2026-12-11) Scope chosen: "Google y Outlook". Plan approved: "Sí, y borra tokens".
- L3 Route: inline, one coherent removal across shared files; no writer trigger (units share types.ts, index.ts and App.tsx).
