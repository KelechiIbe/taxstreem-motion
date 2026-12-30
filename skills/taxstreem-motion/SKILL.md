---
name: taxstreem-motion
description: Design and render on-brand TaxStreem motion videos from a brief, screenshots and audio, using the TaxStreem Motion scene templates and the seek(t) renderer in this repo.
---

# TaxStreem Motion (Claude Code)

Use this when working in the taxstreem-motion repo to make or check a video without the web app.

1. Read `src/runtime/catalog.ts` for the templates and their props, and `netlify/functions/_lib/prompts.ts` (GENERATE_SYSTEM) for the brand, truth, story, sound and camera rules. Follow them exactly.
2. Write a VideoSpec JSON (shape in `src/runtime/types.ts`; examples in `samples/`). Pick a `look` from `src/runtime/looks.ts` and keep `palette` as TaxStreem's unless asked. Screenshot focus/cursor coordinates are fractions of the image measured from its top-left; open the image and box the exact UI element. Clips go in media, split, collage or screenshot (`video`).
3. `npm run build`, then render a contact sheet for each format you'll ship:
   `node scripts/render.mjs spec.json --format 9:16 --asset <id>=<path.png|clip.webm> --sheet sheet.jpg` (add `--look <id>` to try a style). Headless Chromium decodes VP9 WebM; convert H.264 clips with FFmpeg first.
4. Look at the sheet. Check story, overlaps and cut-offs, phone-size legibility, brand and facts. Fix the spec and re-render until it's right. Never call a video finished without looking at rendered frames.
5. Render the MP4: `node scripts/render.mjs spec.json --format 9:16 --asset ... --out video.mp4 [--audio mix.wav] [--words words.json]`.

## Illustrated stories

For a story video (kind `story`, template `illustrated-story`): write a real arc (ordinary world, the sting, the low point, the turn, the guide at work on real library screens, transformation, a last line that calls back the opening), with one named Nigerian hero and TaxStreem as the guide, never the hero. Put an illustration bible in the spec's `story` (`style`, `characters`, `places`); every `generate:` request names characters and places by those names and describes only the shot, and the studio adds the style, the casting rule and no readable text (`src/runtime/storybible.ts`). Film each picture with the `story` scene: a camera chosen for the feeling (reveal, push, pull, pan, rise, fall, drift, hold), `air`, `light`, `letterbox` for the low point, sparse storybook lines; `ink` into and out of the product, `dissolve` when time passes. Every person shown is Black and Nigerian, Nigerian English with no Pidgin, and claims only from the Live claims list. Render a contact sheet in all three formats and `--frozen` before calling it done; the sample at `public/templates/illustrated-story.json` renders with its pictures in `public/templates/img/story-*.jpg`.

## Soft Launch films

For a calm, music-led launch film (look `launch`, blueprint `soft-launch`): cut every scene on a 125 BPM grid (multiples of 0.48s), `blur` between beats and `caret` into the typing beat, no voiceover unless asked, a `boom` sfx event on the first reveal. The moves: `sentence` with `settle`, `~flicker~`, `{dot}`, `{cutout:id}`, `frame`, `cursor`, `glyphs`; `prompt`; `hub`; `agents`; `select`; `depth` (a person photo on a plain backdrop, best with its background-removed copy as `cutout`); `ui` `choices` and `slider`; `media` with `defocus`, `tags` (`tagsAt` off faces) and `caption`; `logo` `mode: "draw"` with `outro: "black"`. Every person is Black; icons instead of third-party logos; live features only. The sample is `public/templates/soft-launch.json` (pictures in `public/templates/img/launch-*`).

## Voices

Voiceovers and presenters speak with ElevenLabs voices in the studio's account. The team's Nigerian voices to choose from: Chinedu (the default narrator), Fisayo, Ajusam, Uyi, Taiwo, Ministar, Akins, Gemnda, Olabisi and Ifeoma Odumodu, plus Counta Stella. Ada presents in Ajusam and Kola in Ministar by default. A Voice Library voice that isn't in the account yet is added with the connector's `add_voice` (or on first use when given by voice id).

Never invent statistics, quotes or deadlines. TaxStreem is one word with a capital S.
