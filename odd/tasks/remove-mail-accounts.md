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

- T1 (S1, S2, S3) remove providers, accounts, triage and rules from the main process; slim AndurilService to Nod meetings and reminders. Route: inline. Status: done (c882b5e).
- T2 (S1, S2, S3, S4) remove the mail, rules and account UI, IPC and MCP tools. Route: inline. Status: done (c882b5e).
- T3 (S5) purge the removed secrets and rules.json on start, test-first. Route: inline. Status: done (e46a8c3, 0f6d4ae).
- T4 (S6, S7) dependencies, README, full checks. Route: inline (README by a delegated writer, context backstop). Status: done (7088f64, cb2964d).

## Log

- L1 (2026-12-11) User: "bueno ya podemos eliminar la integracion de anduril con gmail, ya nod hace eso"
- L2 (2026-12-11) Scope chosen: "Google y Outlook". Plan approved: "Sí, y borra tokens".
- L3 Route: inline, one coherent removal across shared files; no writer trigger (units share types.ts, index.ts and App.tsx).
- L4 RED/GREEN: tests/removedData.test.ts failed first (module missing), then 4/4 passed; the verifier's purge edge cases (unreadable secrets folder, undeletable entry, crash leftovers) failed 3/7, then 7/7 after 0f6d4ae.
- L5 Independent verifier (sonnet): S1-S7 pass, no blockers; purge nits fixed in 0f6d4ae. Checks: npm test 211 passed, typecheck, build, lint, format:check all clean.
- L6 Risk: items 1 (deletes stored secrets and rules.json) and 5 (dependencies removed). Engram mirror pending: mem_current_project resolved the main checkout, not this worktree.
- L7 gentle-ai review: the whole branch exceeded the native context budget (lens_context_budget_exceeded), so the purge was reviewed alone: e46a8c3 approved (risk, reliability; acknowledged, burned) and f061aab..HEAD (purge fix and empty-suffix test) approved and burned. The removal (c882b5e) and the dependency commit were not reviewed by gentle-ai; the independent verifier covered them. Advisory findings were informational only.
