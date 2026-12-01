# Anduril's pet art: sources and prompts

The pet art in `../anduril/` is built from these sources by `tools/anduril-anim/encode.ps1`. Nothing here is bundled with the app.

| Folder | Made with | What |
| --- | --- | --- |
| `gemini/<pose>-<theme>.png` | Google Gemini (image generation, 9:16) | One picture per pose and theme on flat magenta (#FF00FF), downscaled to 1080 px tall. The still `../anduril/<pose>-<theme>.png` is made from it. |
| `flow/<loop>-<theme>.mp4` | Google Flow (Frames mode, Omni 1.2 Flash, 360p, 9:16, 3 s, x1) | One video per loop and theme, with the Gemini picture as both its first and last frame, so it loops. Re-encoded without audio. The loop `../anduril/<loop>-<theme>.webp` is made from it. |

Themes: `claro` (light, day) and `oscuro` (dark, night). Poses: `base` (idle, a still only), `parada` (the idle loop: dozing), `trabajando`, `necesita`, `error`, `terminado`.

To rebuild one file:

```powershell
powershell -ExecutionPolicy Bypass -File tools/anduril-anim/encode.ps1 -Source src/renderer/src/assets/anduril-src/flow/trabajando-claro.mp4 -Name trabajando -Theme claro
```

## Gemini prompts

All in one conversation. The first message attached three references: the concept head `anduril-cobra-gems.png` and the hood sheet `sheet-5-plant-cobra-hood.png` (from anduril-bot `concepts/anduril`), and a sheet of Narsil's former poses (composition only).

1. Design (green background, superseded by 2):

   > Generate an image. Character design for a desktop pet mascot named Anduril: a cute chibi forest cobra. Use the first image (the cobra head with leaf hood, bark texture, moss, amber gem eyespots on the hood, big amber eyes, friendly smile) as the exact character design, and the second image for her hood variants. The third image shows the OLD mascot (a chibi sea serpent rising from a water splash): copy only its composition, framing and pose language, NOT its species, colors or water. Draw Anduril FULL BODY, the same framing as the old mascot: head and open leaf hood on top, an S-curved body below, coiled tail resting on a small mound of forest floor (moss, fallen leaves, a few tiny ferns) instead of the water splash. Pose: idle/neutral, calm friendly smile, eyes open looking at the viewer. LIGHT theme palette: fresh spring greens, light warm bark, pale cream belly, golden amber gems. Clean anime/chibi sticker style with crisp dark outlines, soft cel shading, no text. Vertical 9:16 image, the character centered and filling about 80% of the height, on a perfectly flat solid pure green #00FF00 background (chroma key), no shadows on the background, no green tones on the character's outline edges.

2. `base-claro`:

   > Redo the FIRST (light theme) image exactly: same character, same pose, same framing, size and position, same colors. Only change the background to a perfectly flat solid magenta #FF00FF (chroma key), no shadows or gradients on it, no magenta on the character. Vertical 9:16.

3. `trabajando-claro`:

   > Starting from the light magenta image you just made, keep EVERYTHING identical (character, colors, framing, size, position, moss mound, flat magenta #FF00FF background, 9:16) and change only the expression and a little of the pose: WORKING pose, she is concentrating hard on a task: eyes slightly narrowed and determined, leaf brows lowered, mouth a small focused line, head tilted a little forward, hood fully open.

4. `necesita-claro`, `error-claro`, `terminado-claro`, `parada-claro` begin "Again starting from the light magenta IDLE image (the calm smiling one), keep EVERYTHING identical (character, colors, framing, size, position, moss mound, flat magenta #FF00FF background, 9:16) and change only the expression and a little of the pose:" and go on:
   - `necesita`: "NEEDS ATTENTION pose, she just noticed something for the user: eyes wide open and bright, leaf brows raised, a small round surprised 'o' mouth, head raised a little, hood flared wide."
   - `error`: "ERROR pose, something went wrong and she is flustered: eyes squeezed shut in a cute '> <' shape, a small wavy worried mouth, one sweat drop on her head, head pulled back a little, hood slightly drooping."
   - `terminado`: "DONE / CELEBRATING pose, a task just succeeded and she is delighted: happy closed eyes curved like '^ ^', a wide open joyful smile, rosy cheeks, head tilted up a little, two or three small green leaves floating up around her hood."
   - `parada`: "RESTING / DOZING pose, she is peacefully napping while nothing happens: eyes gently closed as soft curved lines, a small content smile, head lowered slightly and relaxed, hood a little softer."

5. `base-oscuro`:

   > the DARK theme version of the light magenta IDLE image (the calm smiling one, eyes open). Same character design, same pose, same expression, same framing, size and position, same line style, same flat magenta #FF00FF background, 9:16. Make it clearly NIGHTTIME and much darker than the light one, with strong contrast: a cool moonlit palette, deep pine and moss greens with a blue-teal night tint, dark near-black walnut bark, the belly a muted grey-olive in moonlight, crisp cool rim light on her outline, while the amber gems and her amber eyes GLOW bright and warm as the brightest spots. Two or three tiny yellow fireflies near the moss mound. No purple or pink anywhere on her.

6. The other dark pictures: "Same night version (same night palette, glow, rim light, fireflies, magenta #FF00FF background, 9:16) of the light <POSE> image: <that pose's description, as in 3 and 4>. Keep that expression and pose exactly." For `parada-oscuro` it adds: "Her eyes are closed, so only the hood gems glow."

## Flow prompts

Each video used its pose's Gemini picture (720x1280) as both the start and the end frame. Every prompt ends: "Her design never changes. Clear, smooth, lively motion. Static camera, no zoom, no cuts. The moss mound stays still. The background stays a perfectly flat solid magenta. No audio." Dark ones say "at night" after the action, "Her design and night colors never change", and add a line about her glowing gems (pulse, flicker or sparkle).

- `parada`: "Seamless loop of this cute chibi forest cobra dozing peacefully: she breathes slowly, her body gently rising and falling, her leaf hood softly swaying, the leaves on her head fluttering a little. Her eyes stay closed the whole time" (gentle motion).
- `trabajando`: "Seamless loop of this cute chibi forest cobra hard at work: she nods her head in small focused bobs as if reading quickly, her body sways gently side to side, her leaf hood ripples, her determined expression stays the same."
- `necesita`: "Seamless loop of this cute chibi forest cobra calling for attention: she perks up and stretches her head up and down in small eager bounces, her leaf hood flares and flutters, she blinks her wide surprised eyes once, keeping her little 'o' mouth."
- `error`: "Seamless loop of this cute chibi forest cobra flustered by an error: she gives small quick nervous shakes of her head, her body trembles slightly, her leaf hood droops and wobbles, the sweat drop on her head jiggles, her eyes stay squeezed shut in the '> <' shape."
- `terminado`: "Seamless loop of this cute chibi forest cobra celebrating a success: she bounces happily, swaying her head joyfully side to side, her leaf hood flutters, the small green leaves around her drift and twirl upward, she keeps her happy '^ ^' closed eyes and wide open smile."
