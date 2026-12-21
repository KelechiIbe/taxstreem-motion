# TaxStreem Motion: notes for Claude

- Rendering must stay deterministic: every frame a pure function of `t` (no `Math.random`, `Date`, timers, or state carried between frames). Use `spring`, `springSteps`, `tween`, `rng(seed)` from `src/runtime/lib.ts`.
- Templates live in `src/runtime/scenes.ts`; each must lay out for 9:16, 1:1 and 16:9 using `s.safe` and `s.u`. The prompt is generated from `src/runtime/catalog.ts`, so document every template and prop there.
- Brand rules are in `src/runtime/draw.ts` (palettes, logo, mark, pill, backgrounds) and in the system prompt (`netlify/functions/_lib/prompts.ts`). TaxStreem is one word with a capital S; tiny palette; calm motion; no emoji.
- Styles live in `src/runtime/looks.ts`. Templates never hard-code colours or fonts: use `c.pal`, the text roles in `draw.ts` and `sp()`; check new work in at least TaxStreem Calm, Punchy Kinetic and Editorial Serif (`--look`).
- Video frames come from `src/runtime/video.ts` and must stay seekable: request frames by media time, never by wall clock.
- After changing a template, render contact sheets in all three formats with `scripts/render.mjs` and inspect them before committing.
- Supabase is shared with The Bridge: only touch `motion_*` tables and `media/motion/` storage. Functions act as the signed-in user (no service key), so RLS applies.
- No StrictMode: the preview canvas is transferred to the worker once.
- Product screens are image assets with `project_id` null and `meta.library = "screens"`; their element boxes live in the JSON at `meta.labels`. Keep them out of every asset list a video shows unless the video uses them, and never delete their files from a video.
- Product journeys (`flow`, `src/runtime/flow.ts`) read the screenshot's pixels to place rolling figures, typed text and pressed buttons; keep those reads cached per picture and box so frames stay a pure function of `t`. Check journeys with `scripts/render.mjs --frozen` as well as contact sheets.
- What Claude knows about TaxStreem (claims, audiences, campaign, features, screens map) is in the `motion_knowledge` table, read by `netlify/functions/_lib/knowledge.ts`. Keep internal material there, never in this public repository.
- Library full pages are media ids `"<asset id>#full"`; flow steps may aim by `target` label, filled in by `resolveFlowTargets` before a spec is checked. Template samples keep their library variant under `library` with boxes already filled in.
