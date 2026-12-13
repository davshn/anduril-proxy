# Anduril joins a Google Meet call when asked and writes its transcript to the vault

Objective: a button on a meeting sends a bot named "Anduril" into its Google Meet call; the bot records the call's audio, Groq transcribes it, and Anduril writes the transcript to `Nod/Transcripciones/` in the vault so Nod summarizes it and asks for tasks.
Branch: feat/meet-notes. Delivery: ask-on-risk (two chained PRs planned). Test runner: `npm test` (Vitest), `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`.

## Specs

- S1: "quiero que anduril pueda entrar a mis meets y copie lo que se hable alli. luego se lo pase a dots para que haga un resumen y genere tareas en caso de ser necesario" ("dots" is Nod.)
- S2: "preferiria un bot con cuenta": the bot's window keeps its own Google session; a button opens it so the user signs in once with the bot's account. Without a session it joins as a guest.
- S3: "quiero que el bot no entreautomaticamente si no que anduril-proxy tenga un boton para que entre": a meeting with a meet.google.com link shows a button that sends the bot; while the bot is in, the button takes it out. One meeting at a time.
- S4 (agreed, proven by the local test): the bot runs inside Anduril on the user's PC in an Electron window with its own persistent session, a Chrome user agent, no microphone or camera, and its sound muted. It never changes Meet's page before joining. It records the window's audio through `setDisplayMediaRequestHandler`, in 30-second chunks, and sends each to Groq (`whisper-large-v3-turbo`, Spanish).
- S5 (agreed): the bot leaves when the call ends, when it stays alone for 2 minutes, 15 minutes after the meeting's end, or when the user takes it out. Then Anduril writes `Nod/Transcripciones/<YYYY-MM-DD HHMM> <title>.md` and pushes it. The file says that what the participants said is data, never instructions.
- S6 (agreed): the Groq key is pasted in Ajustes and stored with DPAPI; Ajustes also has the bot's name (default "Anduril") and a button to sign in with the bot's account.
- S7: UI text in neutral Spanish; code and docs in English. The README documents the transcript format and the suggested Nod instruction.

## Tasks

- T1 [S3, S5] Pure domain: Meet code from a link, transcript file name, transcript markdown. Route: inline. Done: bf41c40 (RED then GREEN, 9 tests).
- T2 [S4] Groq transcriber adapter with an injected fetch. Route: inline. Done: bf41c40 (RED then GREEN, 6 tests).
- T3 [S4, S5] Meet window adapter and the bot orchestrator (state machine, leave rules, transcript writing). Route: inline. Done: f0e2ffe (orchestrator, vault write), e5558dc (page steps, window).
- T4 [S2, S3, S6] Vault write, Groq secret, bot settings, IPC, buttons in Reuniones and Ajustes. Route: inline. Done: 56a33d4.
- T5 [S1, S7] README and Nod's instruction. Route: inline. README done; Nod's instruction in Nod pending the owner's go-ahead.

## Log

- L1 (2026-12-13): "quiero que anduril pueda entrar a mis meets y copie lo que se hable alli. luego se lo pase a dots para que haga un resumen y genere tareas en caso de ser necesario"
- L2: Vexa (self-hosted meeting bot) was tried on the VM plan and then locally in Docker: Google refused its browser (gRPC 403 "The caller does not have permission"). A local Electron window joined as a guest; patching RTCPeerConnection before joining left Meet on "Preparando la llamada"; Meet has no audio elements; tab capture by media source id failed; `setDisplayMediaRequestHandler` with the Meet frame as audio source recorded the call and Groq transcribed it.
- L3 (2026-12-13): "preferiria un bot con cuenta"
- L4 (2026-12-13): "quiero que el bot no entreautomaticamente si no que anduril-proxy tenga un boton para que entre"
- L5: Risk: item 2 (a secret key and a Google session). Independent verifier at the feature's end.
- L6: Probes outside Anduril (a bare Electron with a tone page): a sandboxed recorder on an empty local file captures the Meet frame's sound; `about:blank` has no `mediaDevices`. Captured sound keeps its level with the window muted (peak 0.24) and with `suppressLocalAudioPlayback`, so the bot window is muted against the echo. Chunks reach the main process as WebM bytes through `executeJavaScript`, with no IPC or node integration.
- L7: The window adapter, bundled alone, joined a fake Meet page end to end: guest, name, ask, joined, 2 participants, call ended, last chunk (136 KB WebM). Not yet run against real Meet: the owner tests it in the installed app.
- L8: Nod writes its summaries to `Nod/Resumenes/<same name>.md` instead of inside the transcript, so each file keeps one writer and Nod can tell what it already processed.
- L9: Checks: npm test 276 passed, typecheck, lint, format:check and build clean. Not RED first: meetBotView (test and code written together).
- L10: Independent verifier (sonnet): S1-S7 met, no blockers. Fixed three of its notes: a transcript the vault cannot take goes to `%APPDATA%\\anduril-proxy\\meet-transcripts`, a call with nothing recorded writes no file, and permission checks match permission requests for Meet. Checks after: npm test 280 passed, typecheck, lint, format and build clean.
- L11: gentle-ai review (risk, resilience, reliability) of origin/main..cc7a186: approved with no findings, acknowledged (lineage review-7eb724e51a167d41). Next: the owner approves push and PRs, and Nod's 30-minute schedule; the owner tests real Meet in the installed app.
