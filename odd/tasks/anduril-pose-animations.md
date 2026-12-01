# Anduril pose animations

Objective: a full Anduril pose set like Narsil's (per pose, light/dark, animated loop + still), made with Gemini (images) and Flow (animation), in place of the glow-over-one-head poses.
Branch: feat/anduril-pose-animations. Delivery: single PR, owner pushes. Test runner: `npm test`, `npm run typecheck`, `npm run build`, `npm run lint`, `npm run format:check`.

## Specs

- S1: "quiero que generes las animaciones como eran las de narsil antes, usa gemini y flow": the same poses as Narsil (base with the `parada` idle loop, trabajando, necesita, error, terminado), light (`claro`) and dark (`oscuro`), as animated WebP loops (128 px tall, 6 fps, 3 s, infinite) and PNG stills (150 px tall), named as Narsil's were.
- S2: pictures made with Gemini, loops made with Flow, in Anduril's look (cobra-forest head, earth/forest palette); chroma key on flat magenta #FF00FF.
- S3: owner chose "(b) Oscuro más nocturno": dark variants clearly nighttime (darker, cooler, more contrast than the light ones), same character design.
- S4: the app picks pose + theme like pre-rebrand Narsil (loop when motion is allowed in the full pet, else the still); the glow/pulse that stood in for poses goes; no other behavior change.
- S5: generated sources and the prompts used are kept in the repo next to the skins, saying which tool made which asset.

## Tasks

- [x] T1 (S1-S3, S5) inline: Gemini pictures (12) and Flow loops (10), sources and prompts in `src/renderer/src/assets/anduril-src/`. Commit f6d577e.
- [x] T2 (S1, S5) inline: encoder `tools/anduril-anim/encode.ps1` and the 22 files in `src/renderer/src/assets/anduril/`. Commits f6d577e (encoder) and 9e8f7fa (assets).
- [x] T3 (S4) inline: petArt, AndurilPet, styles, tests. Commit 9e8f7fa.

## Log

- L1 (2026-12-01, owner): "quiero que generes las animaciones como eran las de narsil antes, usa gemini y flow, no se por que no lo hiciste cuando te dije"
- L2 (2026-12-01, owner, via orchestrator): "(b) Oscuro más nocturno". Plan approved, including the magenta chroma key background.
- L3 (2026-12-01): Gemini (one conversation, 9:16, magenta) made the 6 light pictures, then the 6 night ones from them; it once answered "Can you ask me again later? I'm being asked to create more images than usual" and worked on the retry. Flow (Frames mode, picture as first and last frame, Omni 1.2 Flash, 360p, 3 s, x1) made the 10 videos: 30 credits. Encoder: key at full size, scale premultiplied (no magenta fringe), drop magenta-ish specks the video chroma leaves, binary 1 px eroded edge; loops 128 px, 18 frames at 6 fps, 35.5-38.0 KB; stills 150 px, 27-31 KB. Head crop restored to a full-body still (64 px tall, top-anchored). Checks: npm test 487 passed (petArt bundled-files test failed before the dark art existed), typecheck, build (22 pet files bundled, no source), lint, format:check. Risk: none.
