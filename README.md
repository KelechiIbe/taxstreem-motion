# TaxStreem Motion

TaxStreem's in-house motion design engine. The team shares an idea and its context; Claude writes an editable script; once it's approved, Claude builds the video from it in the chosen style, using product screenshots, screen recordings, photos, footage, stock, AI images, voiceovers and music. The team refines it in the same chat and exports MP4s in 9:16, 1:1 and 16:9.

Live demo, no sign-in: `/#/demo` on the deployed site.

## How it works

```
idea + context (+ sample to replicate)
        │
        ▼
editable script (voiceover · words on screen · visual · seconds)  ── team edits, approves
        │
chat + screenshots + clips + audio
        │
        ▼
Claude Opus 5.5  ──writes──▶  VideoSpec (JSON: scenes, text, timings, camera, audio)
        ▲                              │
        │                              ▼
  frame review  ◀── contact sheet ── seek(t) renderer (Canvas, in a Web Worker)
  (fixes, new version)                 │
                                       ▼
                         live preview · MP4 export (WebCodecs)
```

- **Plan, approve, produce.** New video asks what kind of video it is (product demo, walkthrough, feature video, explainer, launch, the three Manual Has Expired campaign formats, brand film or developer video), who it's for (one of the nine audiences from the ICP framing, or everyone), which product (Business, Partner Portal, Personal, the API) and where it runs. Claude writes a production plan from that brief and the knowledge base: the angle, the story beat by beat with the library screens each beat shows, the claims it will make (only live ones), the voice and music, the media it needs, the length and the template. One click on "Approve and produce" and autopilot does the rest on its own: it writes the script from the plan, records the voiceover and composes music to length with ElevenLabs, fetches Pexels stock, builds the video and reviews the frames. Envato files the plan asks for appear as "Find on Envato" buttons until a person (or their Claude assistant) adds them. "Approve, I'll check the script" stops after the script instead. Video kinds, audiences and products live in `src/runtime/videotypes.ts`.
- **Your Claude runs the studio.** The studio is also a remote MCP connector (`/mcp`, OAuth sign-in with the studio login). Add it to Claude (and Claude Duet) as a custom connector, alongside Envato's own connector, and the assistant can plan videos from a brief, show you the plan, start production when you approve, follow it, and license and add the Envato media the plan asks for: download links go to `motion-ingest`, which unzips, converts clips with ffmpeg and keeps each licence certificate with its file. See `docs/claude-connector.md`.
- **Script first.** New videos start in Script mode. Claude turns the idea into scenes the team can edit line by line (voiceover, on-screen words, visual direction, timing, media). "Make voiceover from script" sends the VO lines to ElevenLabs. "Approve and build" makes the video from the script, keeping its words verbatim.
- **Claude directs, templates draw.** Claude never invents pixels. It picks and configures reviewed scene templates (title, statement, stat, screenshot, features, steps, chart, compare, deadline, quote, cta, logo, and for photos, clips and product moments: media, split, collage, icons, kinetic, ui) and can drop in a small custom scene when nothing fits.
- **Styles.** Ten looks change fonts, backgrounds, card surfaces, how words enter, spring feel, transitions and cursor: TaxStreem Calm, Corporate Clean, Punchy Kinetic, Glass SaaS Launch, Neon Dark AI, Keynote Black, Bold Campaign, Editorial Serif, Playful Animated and Minimal Mono (`src/runtime/looks.ts`). Colours stay TaxStreem's unless the team picks the look's own colourway or custom colours.
- **Video templates.** Twelve templates (Product Story, Fintech Flow, Dark Launch, Verb Reel, Hype Montage, Brand Film, App Launch, People + Product, Product Walkthrough, and for the Manual Has Expired campaign the Obituary poster, Manual vs TaxStreem and Deadline Day) distilled from a frame-by-frame study of the launch videos the team chose; see `docs/motion-design-skill.md`. Each fixes the structure, rhythm, moves, transitions, look and music (`src/runtime/blueprints.ts`). Pick one in New video or on the script's start screen (Preview plays a TaxStreem sample from `public/templates/`); Claude writes the script and builds to that recipe, or picks the best fit when none is chosen.
- **Product journeys.** `flow` turns static product screens into the product working, from one timetable of steps: the cursor (a fingertip on phone screens) presses real buttons cut out of the screenshot, text types into real fields, figures on the screen roll up and land on their real pixels (the renderer measures the figure's position, size, colour and alignment), cards lift out of the page, a whole screen builds itself from its labelled parts, full-page pictures scroll inside the device, confirmations slide in, and the next screen arrives as a side sheet, a pop-up growing from the clicked button, a page push or a dissolve. Steps on library screens can name a part by its label instead of giving a box. The camera follows each step and a caption swaps with each one. Phone screens get an iPhone status bar and a device camera. Library screens and their states (an invoice opened, items in the cart) make natural journeys. Every template's preview plays its product moments as flows on the real screens library once it's imported. See `src/runtime/flow.ts` and the rules in `docs/motion-design-skill.md`.
- **Motion vocabulary.** `sentence` (kinetic sentences: build, dolly, type, scroll, rotate with inline chips, brackets, select, assemble, stack), `verbs` (type that acts out its verb), `doc` (document spin and scan), `wall` (tilted wall, carousel, mosaic), `hero` (device with floating UI), `ui` kinds `status` and `success`, a scene camera (`open`/`close` on any scene, `macro` on screenshots), footage grades, and transitions `star`, `mark`, `stack`, `blob`, `whip`, `through`.
- **Effects and Lottie.** Animated backdrops (aurora, beams, meteors, spotlight, lamp, grid glow, dots, ripple, stars), text effects on the key words (shimmer, scramble, marker, underline, gradient), a digit-rolling counter, border beams and a shine on the CTA, and three systems templates (`network`, `orbit`, `marquee`) rebuilt on the canvas from Aceternity UI, Magic UI and Animate UI components, with Motion's springs (`src/runtime/fx.ts`, `src/runtime/motionkit.ts`). Free LottieFiles animations play frame by frame through the dotLottie player and take the video's colours: the Lottie button in the Assets panel searches LottieFiles, a Lottie `.json` can be uploaded with + Image, and scripts can ask for `lottie:<search words>`, which the build resolves on its own (`motion-lottie`, `src/runtime/lottie.ts`).
- **Sound design.** `audio.sfx` turns on quiet cues placed by the timeline itself: whooshes on moving transitions, a shimmer on star and mark transitions and the logo, taps on clicks, soft keys while typing, ticks while figures roll, pops on confirmations and Lotties, a soft rise when a screen builds (`src/runtime/sfx.ts`). The ten cues are made once for the whole team with ElevenLabs Sound Effects (`motion-sfx`, kept under `media/motion/library/sfx/`) the first time a video asks for them, and they sit a little lower while the voice speaks. Specs can add their own moments, including one-off sounds described in words (`sfx:a cash drawer sliding open`), made at build time.
- **AI clips.** `genvideo:<shot> || <camera move>` in a media field makes a 6-second silent clip with ElevenLabs' video model (Veo 3.1 Fast): a still is generated first and animated, so the clip starts on a checked picture that doubles as its poster. It needs a Pro ElevenLabs plan and a key with the Image & Video permission.
- **Directing a scene.** Each script scene has an Animation field and a "Pick pictures and direct" window: tick the screenshots, photos or clips for that scene, drag boxes on a picture where the camera should go (in order, with optional callout labels) and describe the movement. The picks, marks (`focus`, in 0..1 fractions of the picture) and words are saved on the scene, survive Claude's rewrites, and are followed exactly when the video is built (marks become the screenshot template's focus regions). In the video, "Direct this scene" under the player does the same for the scene at the playhead and asks Claude to rebuild only that scene. Custom scenes get `api.drawMedia(...)` for cropped pictures, and their `drawImage` skips pictures that haven't loaded.
- **Documents.** Attach a Word (.docx), PDF or text file as a brief. Word and text files are read in the browser (mammoth) and stored as text beside the original; PDFs go to Claude as documents. Every script and build request includes the video's documents as source material, and the script's Context field holds what matters from them. Documents are never used as media.
- **Deleting videos.** Admins and producers can delete a video from its card on the Videos page or from the studio's Versions tab. That removes the video's script, versions, chat, jobs, renders and asset records, then every file under `media/motion/<video id>/`.
- **Media.** Images and video clips play inside scenes (decoded with WebCodecs, frame-exact in preview and export), screenshots can be screen recordings, product frames can tilt in 3D, and clip sound can be mixed in. Stock comes from Envato Elements: the studio searches it through Envato's official catalogue service (`motion-envato`), and scripts can ask for `envato:` files that show up as "Find on Envato" buttons. Envato has no download API and its licence asks for each download to be registered to a project, so a person downloads each item on Envato and adds the file; its Envato link is kept with it. Pexels still works when a key is set (`stock:` requests are fetched automatically). AI images come from ElevenLabs (`generate:` requests or the AI image picker).
- **Product screens.** A shared shelf of real TaxStreem screens (Business, Partner Portal, sign-in and account) on desktop, iPhone, Android phone and tablet, filled with demo businesses. Each screen carries a caption, search tags and where its headings, buttons, tabs and panels sit, in 0..1 fractions of the picture (`src/runtime/screens.ts`). Press Product screens in the Assets panel, then Import library and pick the library's ZIP files from Google Drive: each screen is uploaded under `media/motion/library/screens/` with a preview, a labels file and its full-page picture when it has one, and importing a newer library updates screens with the same key. `scripts/import-screens.mjs` does the same for a whole unzipped library at once, signed in as a team member, and also stores the library's guide, sheet and manifest under `media/motion/library/screens/_library/`. Claude gets the screens that match each request, on devices that suit the format, with their parts listed so focus regions and cursor clicks land on real buttons and cards; the team can also search the shelf and attach screens to a message, or find one in "Pick pictures and direct" and add marks on its listed parts. Library screens show in a video's panels only once it uses them, and they can't be deleted from a video.
- **Samples.** Upload a motion design you like and ask Claude to replicate or tweak it: the browser finds its cuts, shot lengths, tempo and main colours and sends Claude a labelled frame sheet. YouTube links in the chat give Claude the title and thumbnail only (videos are never downloaded).
- **Deterministic `seek(t)` rendering.** Every frame is a pure function of time: closed-form springs, seeded grain, no timers. The same code drives the preview, the review frames and the export, so what you see is what you get.
- **Frame review.** After each new version the browser renders a contact sheet (early/mid/settled frames of every scene and a frame inside every transition) and Claude inspects it for overlaps, cut-offs, illegible text, brand slips and invented claims, then saves fixes as a new version. Toggle it under the Assets panel.
- **Audio as timeline.** ElevenLabs voiceovers come back with word timings (uploaded recordings are transcribed for them); Claude cuts scenes on sentence starts and the renderer burns in karaoke captions. Music gets tempo and beat detection so cuts can land on beats; the voice ducks the music.
- **Truth rules.** The prompt forbids invented statistics, quotes and deadlines; screenshots are evidence.

The approach follows the "automated motion design system" pattern (brief → structured data → scene engine → frame review → render → variants), adapted to TaxStreem's brand and stack.

## Stack

- **Netlify**: static app (Vite + React) and functions in `netlify/functions` (`motion-start`, background `motion-run` for scripts, videos, reviews, stock imports and AI images, background `motion-ingest` for licensed media, `mcp` and `mcp-oauth` for the Claude connector, `motion-stock`, `motion-envato`, `motion-lottie`, `motion-sfx`, `motion-tts`, `motion-stt`, `motion-voices`, `motion-keys`). Merging to `main` deploys automatically; pull requests get deploy previews.
- **Supabase**: shares The Bridge's project (`thebridgepodcast`). Same team logins and roles (`profiles`, `is_member()`, `has_role()`); tables prefixed `motion_`; files in the private `media` bucket under `motion/`. Migrations: `supabase/migrations/0001_motion.sql`, `0002_motion_v2.sql`.
- **Claude**: `claude-opus-5-5` via the Messages API with a tool call for every answer (override with `MOTION_MODEL`). System prompt: `netlify/functions/_lib/prompts.ts`, built from the template catalog in `src/runtime/catalog.ts`.
- **Knowledge base**: what Claude knows about TaxStreem beyond the code (the claims it may make, the nine audiences, the Manual Has Expired campaign, the feature inventory and the screens map) lives in the `motion_knowledge` table, not in this repository, because much of it is internal. Admins read and edit it under Settings; each document says whether plans, scripts, builds or reviews read it.
- **ElevenLabs**: TTS with timestamps on the newest model available to the key (Eleven v4, then v3, then Multilingual v2; v4 and v3 read delivery tags such as `[warmly]`, which never reach the captions), Eleven Music for autopilot's soundtracks (composed to the script's length, instrumental), Scribe for uploaded recordings, voices from The Bridge's cast plus the library, and image generation (the key needs the Image & Video permission; override the model with `MOTION_IMAGE_MODEL`).
- **Envato Elements**: catalogue search in the studio through `https://mcp.envato.com/mcp` (no key needed). Licensing and downloading happen on Envato, by a person or by their Claude through Envato's official connector, which only signs in Envato's listed assistants; the files reach the studio through the TaxStreem Motion connector with their licence certificates.
- **LottieFiles**: public search of free animations (no key), stored under `media/motion/<video>/lottie-*.json` with a preview, the author's credit and the licence note. Rendered with `@lottiefiles/dotlottie-web` (ThorVG compiled to WebAssembly) on an OffscreenCanvas, one frame per `t`.
- **ffmpeg** (`ffmpeg-static`, a GPL build run as a separate program by `motion-ingest`): converts licensed clips, pictures and sounds.
- **Pexels** (optional): free stock photos and clips (200 searches an hour). Credit is stored with each file.
- **Rendering**: `src/runtime/*` (Canvas 2D in a worker, Mediabunny for MP4/WebM). Inter stands in for Helvetica Neue, which isn't licensed as a webfont.

## Setup

1. Netlify environment (Functions scope): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `APP_SECRET` (48+ random characters; the same value in production and deploy previews).
2. Sign in with a Bridge account, open **Settings**, paste the Anthropic, ElevenLabs and Pexels keys (admins only). Keys are AES-256-GCM encrypted with `APP_SECRET` before they're stored.
3. Use Chrome or Edge on a laptop/desktop for MP4 export (H.264 + AAC). Browsers without AAC fall back to WebM.

## Working on it

```bash
npm install
npm run dev                      # app at http://localhost:5173 (functions need `netlify dev`)
npm run build
node scripts/render.mjs samples/vat-explainer.json --format 9:16 --asset dash=samples/dashboard.png --sheet sheet.jpg
node scripts/render.mjs samples/vat-explainer.json --format 16:9 --asset dash=samples/dashboard.png --out video.mp4
node scripts/render.mjs samples/all-templates.json --look editorial --palette look --asset dash=samples/dashboard.png --sheet looks.jpg --at 0.9
node scripts/render.mjs samples/media-templates.json --asset clip=footage.webm --asset photo1=a.jpg ... --sheet media.jpg
node scripts/gen-assets.mjs      # regenerate icon + logo paths after changing the icon list
```

`scripts/render.mjs` renders headless with Playwright + FFmpeg using the same runtime (the lab page). It's the path to server-side or batch rendering later (GitHub Actions or Cloud Run).

### Adding a template

1. Write it in `src/runtime/scenes.ts` (a function of `t`; lay out for 9:16, 1:1 and 16:9 using `s.safe` and `s.u`; take colours from `c.pal`, fonts through `D.text`/`D.layoutText` roles, and motion from `sp()` so every look applies).
2. Register it in `TEMPLATES` and document it in `src/runtime/catalog.ts` (the prompt is built from the catalog).
3. Render a contact sheet in all three formats and look at it before shipping; for product journeys also run `--frozen` to find stretches that hold still.
