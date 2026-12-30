# TaxStreem Motion: motion-design skill

This is what the studio's Claude follows when it writes scripts and builds videos, distilled from a frame-by-frame study of eleven launch videos the team chose as references: Modus (SaaS demo), Numtera (AI SaaS launch), Google Vids, iBanPay by iBanFirst, Lovio, Gemini Canvas, Apple Creator Studio, a Hyperliquid hype video, the LemFi rebrand film, ConversBank and LangEase. The condensed version lives in `netlify/functions/_lib/prompts.ts` (the MOTION section) and the templates in `src/runtime/blueprints.ts`.

## Principles

1. **Continuity over cuts.** Most references hold one continuous shot for 8-30 seconds. The next beat grows out of the current one: a shape swells into it, the camera dives through a detail, a card lifts out of a grid, a button morphs into a progress ring. Hard cuts are for montages and music hits (the hype video cuts on every beat, about once a second).
2. **Type is the main actor.** One idea per beat, 1-6 words, landing word by word with a little blur. The key word takes the accent colour. Objects live inside sentences (a button chip, an icon, a document, the logo). Words swap in place, brackets frame and squeeze a payoff, a selection sweeps the answer, letters assemble from fragments.
3. **The camera lives on details.** Open extremely close on the one element that matters, act on it (a click, typing), then pull back to show the context. UI panels lean in 3D and settle flat when they matter.
4. **States, not screens.** Show change happening in place: spinners turning into ticks, a pressed button becoming a pill, a ring and a tick; a document scanned and its fields lit; numbers counting.
5. **Rhythm.** Type and montage beats of 0.6-1.5s, product moments of 3-6s. Quick entrances (0.35-0.7s, fast-out-slow-in, a touch of blur), calm holds, exits faster than entrances.
6. **Restraint.** One ground and one accent per video, gradient glows instead of flat fills, at most one dark/light flip, never more than two lines of type at once.
7. **Land on the brand.** The mark swells, draws or assembles; wordmark; a CTA pill with the URL.
8. **The product works on screen.** Static screens become a journey: a cursor or fingertip presses real buttons, figures roll up to their real values, panels slide in, confirmations land, and every action visibly causes something. One actor carries the viewer across screens; the camera starts wide, moves in on each step and pulls back when the screen changes. Feedback is never faked: only screens, figures and messages the product really has.

## Vocabulary: move → how the engine does it

| Move (seen in) | In a TaxStreem Motion spec |
| --- | --- |
| Word-by-word sentence, line re-centres (Modus, Google Vids) | `sentence` mode `build`; `*word*` for the accent; `sparkles: true` |
| Phrase lands big and drifts away (Modus) | `sentence` mode `dolly` |
| UI chip inside the sentence, last word rotating (Google Vids) | `sentence` mode `rotate`, `{chip:+ File}`, `words: [...]` |
| Typewriter with tall caret (Google Vids, iBanPay, Numtera) | `sentence` mode `type` |
| Line slides left as words arrive (iBanPay) | `sentence` mode `scroll` |
| Brackets frame then squeeze the payoff (Numtera) | `sentence` mode `brackets`, `squeeze: true` |
| Selection highlight on the answer (Numtera, Apple) | `sentence` mode `select` |
| Letters fly together from fragments (Gemini, Apple) | `sentence` mode `assemble` |
| Stacked manifesto lines (LemFi) | `sentence` mode `stack` |
| Type acting out its verb (Apple) | `verbs` with effects stamp, scan, glow, bounce, select, write, drop, glitch, strike, dissolve, count, type |
| Document spins in mid-sentence, scan brackets, fields lit (iBanPay) | `doc` with `before`, `after`, `fields`, `values` |
| Spinners resolving to ticks (iBanPay, Numtera) | `ui` kind `status` |
| Button → pill → ring → tick (iBanPay) | `ui` kind `success` |
| Macro on a detail then pull back (Google Vids, Numtera) | `open: {x, y, zoom}` on any scene; `macro: {x, y, w, h}` on screenshots |
| Push into a detail and through to the next scene | `close: {...}` plus transition `through` |
| Tilted wall of screens (ConversBank) | `wall` layout `wall` |
| Filmstrip with brackets and swapping label (Lovio, Gemini) | `wall` layout `carousel` |
| Mosaic, one card lifts to fill the frame (Lovio, Google Vids) | `wall` layout `mosaic` |
| Phone hero with UI floating round it (ConversBank, LangEase) | `hero` with `chips` |
| Star swell / brand-mark swell (iBanPay, LangEase, Gemini) | transitions `star`, `mark` |
| Brand shapes sweeping (LemFi) | transition `stack` |
| Gradient circles sweeping (Google Vids) | transition `blob` |
| Motion-blurred whip (iBanPay, LemFi) | transition `whip` |
| Black-and-white footage, small mixed type (Hyperliquid) | `media` with `grade: "mono"`, small centred headline, editorial look |
| A user journey across real screens, captions swapping per step | `flow` with `screens` and a `steps` timetable |
| Click or tap on a real button: hover, dip, spring back, ripple | `flow` step `click` (a fingertip on phone screens) |
| Typing into a real field, placeholder clears, caret | `flow` step `type` |
| A figure on the screen rolls up and lands on its real value | `flow` step `count` (the renderer finds the figure and matches its font, colour and alignment) |
| A card lifts out of a recognisable screen (registered decomposition) | `flow` step `lift` with a label |
| A side panel slides in / a pop-up grows from the button / page push | `flow` step `go` with `via` `sheet`, `grow` or `push` |
| A confirmation lands ("Payment recorded") | `flow` step `toast` |
| A screen builds itself: cards, rows and charts rise into place in reading order | `flow` step `assemble` (parts from the screen's labels, or found in the picture) |
| A long page glides down inside the device to the part that matters | `flow` step `scroll` on a full page (`"<id>#full"`) |
| Mechanical counter: units spin, higher places click over as they carry | `stat` with `roll: "digits"`; `flow` count step with `digits: "roll"` (the columns sit on the screenshot's own character positions) |
| A line of light running round the part that matters (Magic UI border beam) | `flow` lift or point step with `beam: true` |
| Light sweeping across the CTA once it settles (Magic UI shine) | `cta` (on by default; `shine: false` to turn off) |
| Sources joined to a hub by curved lines carrying pulses (Magic UI animated beam) | `network` with `inputs`, `outputs`, `hub` |
| Icons circling the mark on slow rings (Magic UI orbiting circles) | `orbit` with `items` (more than six make a second ring) |
| Rows of cards gliding past in opposite directions, edges faded (Aceternity infinite moving cards, 3D marquee) | `marquee` with `items`, `tilt: true` for the 3D lean |
| Aurora, beams, meteors, spotlight, lamp, grid glow, dots, ripple, stars (Aceternity, Magic UI backgrounds) | scene prop `backdrop`, with `backdropAt` and `backdropIntensity` |
| Shimmer, scramble, highlighter, hand-drawn underline, gradient fill on the key words (Magic UI, Animate UI text effects) | scene prop `textFx` on scenes with `highlight` or `*accent*` words |
| Small illustrated moments: a tick landing, confetti, a stamp (LottieFiles) | `lottie` scene, or scene prop `overlay` (behind the words unless `front: true`) |
| An illustration filmed like a shot in an animated short: the camera reveals, pushes, pulls, pans or rises across it | `story` with `camera` (a preset or `{from, to}`) and `focus` |
| Air moving in depth (dust in lamplight, rain, embers, fireflies, haze), a lamp or phone glow that breathes | `story` with `air` and `light` |
| Cut-out layers sliding at their own depth (parallax) | `story` with `layers` (transparent PNGs, `depth` 0..1) |
| Cinema bars for the low point; a storybook plate settling on the page | `story` with `frame: "letterbox"` or `"panel"` |
| The next scene bleeding in like ink; a slow dissolve when time passes | transitions `ink`, `dissolve` |
| Words blur in, accent lands blue then settles to ink (Muse by Meta) | `sentence` mode `build`, `settle: true`, look `launch` |
| One word flickers between script italic and sans (Muse by Meta) | `sentence`, `~answer~` |
| A dot shrinks into place and leads the line (Muse by Meta) | `sentence`, `{dot} Get things done.` |
| A cut-out object sits in the line like a word (Muse by Meta) | `sentence`, `{cutout:<transparent png id>}` |
| Selection corner dots and an ink cursor in a tilted square round a line (Muse by Meta) | `sentence` `frame: true`, `cursor: true` |
| Code glyphs sweep an arc round a line (Muse by Meta) | `sentence` `glyphs: true` |
| Giant typed word shrinks into a prompt bar, icons burst from send (Muse by Meta) | `prompt` (`text`, `big`, `icons`); transition `caret` into it |
| Assistant at the centre of app bubbles, chat pills, progress ring (Muse by Meta) | `hub` (`center`, `items`, `bubbles`, `progress`, `cursor`) |
| Labelled agent cursors over floating screens (Muse by Meta) | `agents` (`screens`, `agents`) |
| Selection handles, a dragged connector to a second element (Muse by Meta) | `select` (`label`, `to`) |
| Giant words behind a person, settling into a top line (Muse by Meta) | `depth` (`photo`, `cutout`, `text`, `headline` with `{icon}`) |
| Hand presses a 2x2 time grid; a range slider drags while the value counts (Muse by Meta) | `ui` kind `choices`; `ui` kind `slider` |
| Glass tags with crosshair guides, typed captions in corner dots over defocused footage (Muse by Meta) | `media` `tags`, `caption`, `defocus: true` |
| Defocus from one beat into the next, on the music (Muse by Meta) | transition `blur` |
| Logo traced on, then a fade through grey to black (Muse by Meta) | `logo` `mode: "draw"`, `outro: "black"` |

### Creator Talk (`creator-talk`)

UGC presenter videos (Reels and TikTok, 20-45s, 9:16). One presenter from the cast, whose voice is the voiceover.

- **Hook (2-3s):** `talk`, full frame, a boxed hook line of 3-9 words naming the pain; the presenter says it.
- **Problem (3-5s):** `talk`, full frame, one or two short sentences.
- **The product doing it (6-10s):** a `flow` on phone screens while the voice carries on, or `talk` with layout `split` or `pip` and the matching screen.
- **Result (2-4s):** `talk`, the result in one line to camera.
- **Close (2.5-3s):** `cta`; the presenter's last line is the call to action.

Talk scenes stay under 9 seconds before a cutaway; cuts land on sentence starts; captions in the bold style. The takes are lip-synced to the scene's stretch of the voice, so changing a talk scene's timing remakes its take. AI-made presenters speak for TaxStreem or act out obvious skits, never as customers (no first-person results, savings or praise); real people speak only as themselves. The AI-generated tag stays on every talk scene.

### Illustrated Story (`illustrated-story`)

A Nigerian business owner's story told like an animated short, from a brief as thin as one line. The planner writes the story and the illustration bible; the studio illustrates every beat from that bible with ElevenLabs, films each picture with the `story` scene and puts the real product in the middle as the guide. 45-75s, 9:16 (any format), look `editorial`, narration-led (Chinedu unless another voice is named), music cinematic and warm, Afro-soul leaning, 80-95 BPM.

1. **Ordinary world (5-7s):** `story`, beat `open`, camera `reveal`, a chapter label with a time and place, air and a breathing light. The narration names the hero and one human detail. No product, no problem yet.
2. **The sting (6-10s):** one or two `story` scenes, beat `sting`, camera `push` on the object of the problem; a `prop` scene where the real object tells it better. The cost in human terms (sleep, Sundays, fear), never an invented penalty.
3. **The low point (3-5s):** `story`, `frame: "letterbox"`, camera `hold` or `fall`, grade `night`, the shortest line. The music thins.
4. **The turn (3-4s):** `story`, beat `turn` (a soft swell), camera `pull` or `rise`, the light warming: the hero meets the guide. Transition `ink` into the product.
5. **The guide at work (8-12s):** `flow` on real library screens doing the job the sting set up, the owner approving. Never an illustrated screen. Transition `ink` back.
6. **Transformation (5-7s):** `story`, beat `after`, the opening place and angle, changed (the callback). `dissolve` into it when time has passed.
7. **Last line (3-4s):** `story`, beat `end`, camera `hold`, or `sentence` mode `type` on dark: short, true, calling back the opening.
8. **Close (3s):** `cta`; transition `mark`.

The craft, in the order the studio applies it:

- **Story first.** One named hero the viewer cares about within five seconds. The hero acts at the turn; TaxStreem is the guide, never the hero. Show, don't tell: every beat has one concrete image the illustrator can draw and the camera can find. Plant a detail early and pay it off at the end.
- **The illustration bible.** One per video: `style` (medium, line, palette, light, texture) and each recurring character and place (name and look). It lives on the plan, the script and the spec (`story`), and `storyPrompt` in `src/runtime/storybible.ts` writes it into every `generate:` and `genvideo:` request, with the casting rule (every person Black and Nigerian) and no readable text. Prompts name characters and places by their bible names and describe only the shot. A story may ask for up to 8 pictures; reuse a picture with a different camera when a place repeats.
- **Direct the feeling.** Camera by emotion: reveal opens a world, push builds tension, pull brings relief, rise gives hope, fall gives weight, hold is a quiet beat; never the same camera twice in a row. Shot sizes vary like a film (wide, medium, close). Air and light keep stills alive. Letterbox the low point, grade night late and warm at the change.
- **Words are sparse.** Narration carries the story; a chapter label places us, a storybook line appears only where it adds something (the hero's name, the turn, the last line). Lines sit at the top when captions are on. `*word*` marks the accent, which is lifted toward white over pictures so it reads on night and sky alike.
- **Sound follows the arc.** The music thins at the low point and lifts at the turn; the `turn` beat adds a swell, `ink` a brush stroke, `dissolve` a soft swish. At most three `sfx:` requests for the world (rain on a zinc roof, a generator humming, a market morning).
- **Truth and casting.** The story is clearly a story: the hero never quotes savings or results as fact, only Live features appear on real screens, and nothing Coming is shown working. Every person is Black and Nigerian; places are recognisably Nigerian. Nigerian English, never Pidgin. ARCON approval goes in the plan's needs before any paid run.

### Sound: when it earns its place

Sound design (`audio.sfx`) belongs on demos, walkthroughs, feature videos, launches and campaign videos; calm brand films can leave it off or run it at 0.3. The automatic cues follow what moves on screen, so most videos need no events of their own. Add one only where the picture does something the timeline can't see (a stamp landing in a custom scene, a drawer opening in a clip), and never stack two cues on one moment. Volume 0.4 to 0.7 under a voice.

### Effects: when they earn their place

The effect library (`src/runtime/fx.ts`, `src/runtime/motionkit.ts`) rebuilds what the team liked in Aceternity UI, Magic UI, Animate UI, BeUI and uselayouts as canvas drawing, because React components can't run inside a frame-exact renderer. Springs come from Motion's spring generator (`motion`), evaluated at `t` so every frame stays a pure function of time. MotionVFX, Dribbble and ThreeUI were reference only.

- One backdrop and one text effect on screen at a time, on two or three scenes of a 30-second video. Product flows and screenshots never get a backdrop: the screen is the picture.
- Match the effect to the meaning. Beams and `network` for things connecting; lamp or spotlight for the reveal of a name (text under them centres itself); grid glow behind a number; scramble on AI words (Atlas, Martina); marker on the one word that matters; confetti only when something is finished.
- Money and totals roll digit by digit; small counts and percentages count smoothly.
- Lotties are accents, recoloured to the video's palette (lightness kept, greys left alone). Search words ("lottie:success check") are resolved to a free LottieFiles animation when the video is built, credited to its author, under the Lottie Simple License. Never clip-art people.

## Templates

### Product Story (`product-story`)

White page, one blue accent: sentences land word by word and the camera lives on your product. Modelled on Modus, Numtera, Google Vids. Best for: Explaining a feature or the whole product on LinkedIn, YouTube or the website. 30-50s, 16:9, look `taxstreem`. Light throughout; one dark interstitial (theme dark) for the turning-point line. Music: Calm modern electronic, 100-115 BPM, light percussion. Needs: 3-5 product screenshots (or screen recordings). No footage needed.

1. **Hook** (3-4s): sentence, mode dolly or build: a question in 2 phrases, the key word in *accent*, sparkles on. ("What if your *VAT*" / "filed *itself*?")
2. **Problem** (3s): sentence, mode select on a three-beat line ("Manual. Late. *Risky.*") or icons row of file icons with a short caption.
3. **Meet** (2.5-3s): sentence, mode rotate: "Meet your {chip:+ File} *bookkeeper*" with words [tax desk, filing robot] (TaxStreem works with accountants; never imply it replaces them); transition star into it.
4. **Product moment 1** (6-9s): flow on 1-2 real screens (a screen and its opened state): open wide, click the part that matters, the next state slides or grows in, a figure rolls up, captions swap with each step. Use a screenshot with props.open {x, y, zoom 2.6} and focus labels only when there's a single screen to look at.
5. **Product moment 2** (5-8s): a second flow (another task, 2-3 steps ending on a toast or a lifted result) or ui (prompt, toggles or notifications); end with close {zoom 1.6} and the next transition through.
6. **Turn** (2.5-3s): sentence, mode type on theme dark: the shift in one line ("Now it files *itself*.").
7. **Proof** (3s): stat counting up or chart; one number only, in the accent.
8. **Payoff** (3s): sentence, mode brackets: setup line, then the payoff in *accent* framed by brackets that squeeze away (squeeze true).
9. **Close** (3s): cta with the logo and URL, or sentence type "Try TaxStreem {logo} today".

Transitions: Mostly through (with a close camera on the outgoing scene) and push; one star at the reveal; no fades. Avoid: more than one idea per beat; full-screen text paragraphs; fade transitions; more than one accent colour.

### Fintech Flow (`fintech-flow`)

A workflow end to end: dark open, a document scanned, checks ticking, a payment or return confirmed. Modelled on iBanPay by iBanFirst. Best for: Showing a process from start to finish: bank lines to a filed VAT return, invoice to payment, a client onboarded on the Partner Portal. 30-45s, 16:9, look `glass`. First third dark (the problem), a star transition flips to light for the solution, light to the end. Music: Polished electronic, 105-120 BPM, a lift when the scene turns light. Needs: 1-3 screenshots of the flow; a real receipt or invoice photo is a bonus (otherwise one is drawn).

1. **Pain** (3-4s): sentence, mode type on theme dark: the manual pain as a question ("Still typing *invoices* into Excel?").
2. **Brand** (2.5s): title or cta with the logo and a small "AI-powered" pill; transition whip into it.
3. **Action** (3-4s): ui button or prompt (the first click) with open {zoom 2.4} on the button, or sentence mode scroll ("Snap one receipt" / "or a thousand").
4. **Read** (5-6s): doc: before "It reads", after "every receipt", values [vendor, VAT, total]; uploaded document image if there is one.
5. **Turn** (2.5s): transition star into a light scene: sentence build "Time for a quick {icon:sparkles} *check*".
6. **Review** (5-7s): flow on the review screen: the figure that matters rolls up (count), the part behind it lifts out with a label, then a click on the approve or file button.
7. **Approve** (4-4.5s): ui status: 3 rows (reading, working out, filing) with spinners turning into ticks; heading/right column labels.
8. **Done** (4.5s): ui success: "File return" → "Filing…" → ring → tick → "Return filed" with a small receipt pill.
9. **Outro** (3s): sentence build "Save time. *Avoid errors.*" then transition mark into cta with logo and URL.

Transitions: whip into the brand, star for the dark-to-light turn, through between product beats, mark into the CTA. Avoid: more than 3 status rows; light scenes before the turn; stacking two document scenes.

### Dark Launch (`dark-launch`)

Deep navy with glow: letters assemble, glass screens float in depth, a showcase carousel, a big reveal. Modelled on Gemini Canvas, Lovio. Best for: Launching an AI feature or a big new product moment. 30-60s, 16:9, look `neon`. Dark throughout. Music: Cinematic electronic, slow build 90-110 BPM, a hit at the reveal. Needs: 3-6 screenshots of the feature (dark mode if you have it).

1. **Spark** (2.5s): sentence, mode assemble: the brand or feature name flies together from fragments.
2. **Promise** (3s): sentence, mode dolly: one line with the key word in *accent* ("Your taxes, *reimagined*").
3. **Reveal** (4-5s): hero (browser or laptop) with the main screenshot, tilt right, 2-3 chips floating; transition star.
4. **Prompt** (3.5s): ui prompt typing a real request ("File my November VAT") with tilt back.
5. **Show** (4-5s): wall carousel of 3-5 screenshots, each with a one-word label (VAT, WHT, CIT, Books).
6. **Depth** (5-7s): flow on the result screen: a click opens the detail (sheet or grow), the key figure rolls up, the result lifts out with a label.
7. **Statement** (3s): sentence, mode brackets with the payoff in accent.
8. **Close** (3s): cta with logo; transition mark.

Transitions: star at the reveal, through between product scenes, mark into the close; never push or wipe. Avoid: light themes; busy backgrounds behind text; more than 2 lines on screen.

### Verb Reel (`verb-reel`)

Black screen, music-led: every short phrase moves the way it means. File it. Track it. Relax. Modelled on Apple Creator Studio. Best for: 15-30s social ads and launch teasers; strong with a punchy track. 15-30s, 9:16, look `keynote`. Dark throughout. Music: Upbeat, 110-128 BPM; phrases land on beats (one every 2 beats). Needs: Optional: 2-4 screenshots for quick flashes. A music track from Envato.

1. **Open** (1.5-2s): sentence, mode assemble: "TaxStreem" or the offer name.
2. **Promise** (2s): sentence, mode build: "One app. *Every tax.*".
3. **Verbs 1** (3-4s): verbs: 3-4 items of 1-3 words with effects that mean them (Track it. scan / File it. stamp / Pay it. count).
4. **Flash** (1.5-2s): hero or wall with a screenshot, fast (transition cut).
5. **Verbs 2** (3-4s): verbs: 3-4 more (Remind me. type / Scrap the spreadsheets. drop / Relax. glow, accent).
6. **Offer** (2.5s): sentence, mode type: price or offer line ("Free for your first return.").
7. **Logo** (2s): sentence assemble or cta with logo; transition mark.

Transitions: cut on beats between verb scenes; mark into the logo only. Avoid: phrases longer than 4 words; voiceover; light backgrounds; more than 10 verbs in total.

### Hype Montage (`hype-montage`)

Black-and-white footage cut on every beat, small bold-and-italic type, brand colour only at the end. Modelled on Hyperliquid hype video. Best for: Brand moments, campaign openers, investor or event intros. 20-35s, 16:9, look `editorial`. Dark throughout; colour appears only on the brand beats. Music: Driving, cinematic, 120-140 BPM, hits you can cut to. Needs: 8-15 short clips or photos (Lagos city, markets, people at work, money, speed); Envato works well.

1. **Rhythm lines** (1-1.5 eachs): media scenes, one clip each, grade mono, motion in, headline 1-3 words small and centred (position center, overlay dark), highlight the italic word; 3-word sentences split across clips ("They *move.*" / "They *scale.*").
2. **Brand flash** (2s): title or cta with the logo on theme blue (the only colour so far); transition mark.
3. **Benefits** (1-1.5 eachs): media scenes again: one word each ("*Instant.*" / "*Accurate.*" / "*On time.*").
4. **Line** (3s): sentence, mode build: "All the power. *Zero friction.*" on dark.
5. **End** (3s): cta with logo and URL; transition star or mark.

Transitions: cut between every clip; mark or star only into brand beats. Avoid: big headlines; colour footage; UI screenshots; phrases longer than 4 words.

### Brand Film (`brand-film`)

Bold colour fields, giant type over footage, brand shapes sweeping between beats, the app built piece by piece. Modelled on LemFi rebrand film. Best for: Rebrands, big campaigns, the story of who TaxStreem is for. 45-80s, 16:9, look `campaign`. Alternate blue and light scenes per beat; footage in between. Music: Warm, upbeat Afrobeats-leaning, 105-115 BPM. Needs: 6-10 clips or photos of Nigerian business owners and cities; 2-3 product screenshots.

1. **People** (1-1.5 eachs): kinetic or sentence over footage (media prop), 2-3 words per phrase replacing each other ("Our people" / "don't stay still" / "Neither do we").
2. **Shape turn** (2.5s): split with a photo in a card frame and a short line; transition stack into it.
3. **Product build** (4-5s): ui payment or hero phone with chips appearing one by one.
4. **Name** (2.5s): sentence, mode assemble with the brand name, theme blue.
5. **Cities** (1.5 eachs): title scenes or sentence build with a city name huge (Lagos / Abuja / Port Harcourt) and a small line under it.
6. **Manifesto** (3-4s): sentence, mode stack: "File." / "Save." / "*Grow.*".
7. **End** (3s): cta with logo; transition mark.

Transitions: stack between sections, cut inside footage runs, mark at the end. Avoid: small type; long product demos; more than 3 colours.

### App Launch (`app-launch`)

Soft pastel gradient, the phone as hero with UI floating round it, a wall of screens, one-word captions. Modelled on ConversBank. Best for: Mobile app launches and app-store moments. 30-45s, 9:16, look `corporate`. Light with one dark beat for the wall of screens. Music: Bright pop-electronic, 110-120 BPM. Needs: 3-6 phone screenshots of the app.

1. **Old way** (3s): sentence, mode type: "Taxes have always looked the *same*" (light).
2. **Icon** (2s): logo or cta with the app icon; transition through.
3. **Hero** (4-5s): hero phone with the main screen, title left/top, 3 chips floating (Books kept / ₦ due date / WHT tracked).
4. **Wall** (3.5s): wall layout wall on theme dark, portraitCards true, title "Every Tax In One App".
5. **Feature words** (2.5 eachs): hero again with a different screen and a one-word title ("Intuitive." then "Automatic.").
6. **Carousel** (4s): wall carousel of phone screens with labels.
7. **Get it** (3s): cta "Download TaxStreem today" with the store line.

Transitions: through and push; blob once at the dark beat. Avoid: desktop screenshots in phones; long captions; dark looks.

### People + Product (`people-product`)

Real customers on camera, the product floating over their world, then a clean demo and a friendly close. Modelled on LangEase. Best for: Customer-centred ads: a pharmacy owner, a trader, an SME finance lead. 25-40s, 16:9, look `taxstreem`. Footage and light scenes, one deep-blue question beat. Music: Warm, light corporate, 95-110 BPM. Needs: 2-4 clips or photos of real customers at work (Envato or your own) and 2-3 screenshots.

1. **Person** (3s): media with a customer photo or clip, headline "Ada runs a pharmacy" position bottom; close {zoom 1.4} and transition through.
2. **Their tool** (4s): split with the same person on one side and a screenshot card beside them (or hero browser), kicker with their name.
3. **Promise** (3s): sentence, mode type: "I'll show you how in *30 seconds*".
4. **Demo** (6-8s): flow on phone or desktop screens: 2-3 taps that each change something (a panel opening, a figure rolling up, a confirmation).
5. **Question** (3s): sentence build on theme blue: "And the *VAT*?" then "Already worked out.".
6. **Choice** (3s): ui picker landing on the tax type, result line.
7. **Close** (3s): cta with logo, "Try free" pill and URL; transition star.

Transitions: through out of footage, push between demo beats, star into the close. Avoid: stock-looking people who aren't Nigerian; more than 2 demo scenes.


### Product Walkthrough (`product-walkthrough`)

Real TaxStreem screens come alive: taps press real buttons, totals roll up, panels slide open and confirmations land. Modelled on Modus, Google Vids and ConversBank, with the journey grammar of motion-video-kit and huashu-motion. Best for: showing exactly how a task is done in TaxStreem (getting paid, filing VAT, running payroll, closing the till) on Reels, TikTok, LinkedIn or YouTube. 20-40s, 9:16, look `taxstreem`. Light throughout; the result line on theme blue. Music: calm modern electronic, 100-115 BPM, soft clicks on the taps. Needs: the product screens library (imported in the studio) or 2-6 screenshots of the screens and their states in the journey.

1. **Hook** (2.5-3s): sentence, mode dolly or build: the pain or the promise in one or two short phrases, the key word in *accent*.
2. **Journey** (7-11s): flow on a screen and its opened state: open wide, tap or click the part that starts the task, the next state slides in (sheet) or grows from the button, the figure that matters rolls up (count), the action button is pressed, a confirmation lands (toast). A caption on each step says what it achieves.
3. **Result** (2-2.5s): sentence, mode type on theme blue: the outcome in one line ("Paid in *one tap*."); transition push.
4. **Second journey (optional)** (6-9s): a second flow on another task, 2-3 steps, ending on a lifted result with a label or a toast.
5. **Close** (3s): cta with the logo, a pill and the URL; transition mark.

Transitions: push between beats, mark into the close; inside a journey the screens change with sheet, grow or push. Avoid: clicks that change nothing; figures that aren't on the screen; captions that describe the cursor; more than two journeys; phone and desktop screens in the same journey.

### Manual Has Expired: Obituary (`obituary`)

A manual habit gets the obituary poster every Nigerian already shares, an EXPIRED stamp slams on, and the real screen that replaced it takes over. From the Manual Has Expired campaign plan. Best for: campaign posts burying the paper ledger, the receipts box, the Excel VAT schedule or the trip to the tax office. 18-32s, 9:16, look `taxstreem`. Light throughout; the turn on theme dark. Music: a slow, slightly mock-solemn bed that cuts to calm modern electronic at the turn. Needs: a photo of the habit for the portrait (the icon works without one) and the product screens library.

1. **Hook** (2.5-3s): sentence, mode type, mock-solemn ("We gathered today to say *goodbye*.").
2. **Obituary** (6-8s): the `obituary` template; the habit's name in Title Case, dates, a wry epitaph that mocks the habit and never a person; the stamp lands about halfway, then "Manual has expired." word for word.
3. **Second obituary (optional)** (5-6s): a related habit, transition push. Two at most.
4. **Turn** (2.5s): sentence, mode type on theme dark: what took its place.
5. **Replacement** (6-9s): flow on the real screen that replaced the habit: assemble, count, then press or point.
6. **Close** (3s): cta, headline "Manual Has Expired", the pill and taxstreem.com; transition mark.

Avoid: mocking a person, a job or a profession (accountants are partners); rewording the line; invented savings or user counts; revenue-service logos.

### Manual vs TaxStreem (`manual-vs`)

The same month done two ways side by side: the manual steps pile up in black and white, TaxStreem ticks them off in colour, and the manual side takes the stamp. From the campaign's Tuesday series. 20-45s, 9:16, look `taxstreem`. Needs: a photo or clip of a real person doing the chore by hand (a face beats a logo) and the TaxStreem screen for the same task. Times only from real recordings the team supplies.

1. **Hook** (2.5-3s): sentence, mode build: "Same month." / "*Two ways.*"
2. **Versus** (8-10s): the `versus` template; left is the manual way, right is TaxStreem, the same task and the same number of steps, ending with "You approve, it files".
3. **Proof** (6-9s): flow on the TaxStreem screen: count, click, toast.
4. **Verdict** (2.5s): sentence on theme blue: "Manual has *expired*."
5. **Close** (3s): cta; transition mark.

### Deadline Day (`deadline`)

The calendar flips to the real due date, the alert arrives, and the return is worked out and filed before the day is out. 15-30s, 9:16, look `taxstreem`. Needs: the real statutory date and the library's deadline alert and return screens.

1. **Hook** (2.5s): sentence, mode type ("It's the *21st*.").
2. **Deadline** (4-5s): the `deadline` template flips to the due date; title names the tax and month; countdown pill.
3. **Journey** (7-10s): flow from the alert to the return: point at the alert, the return grows or pushes in, the amount counts up, the file button is pressed, a confirmation lands.
4. **Result** (2.5s): sentence on theme blue.
5. **Close** (3s): cta; transition mark.

Avoid: dates that aren't statutory; penalty figures without a source; fear as the whole message (end on relief).

### Soft Launch (`soft-launch`)

A launch film cut on the beat: lavender-white light with drifting pixel specks, words blurring in one by one, a prompt bar that types itself, the product at the centre of your apps, depth type behind a person, and a hand-drawn logo to close. Modelled on an AI-assistant launch film (Muse by Meta, 34s, 125 BPM, about 20 micro-scenes, no voiceover). Best for: announcing TaxStreem or a live feature as a calm, premium product film. 28-42s, 16:9, look `launch`. Light all the way; footage full-bleed; the only dark is the final fade. Music-led at about 125 BPM: every scene lasts a whole number of beats (0.48s each: 1.44, 1.92, 2.4, 2.88, 3.36), a soft sub `boom` (an `audio.sfx` event) on the first reveal, UI foley under the music. Needs: one photo of a person on a plain backdrop (plus its background-removed copy for crisp depth), 2-3 photos or clips of real Nigerian businesses, 1-3 library screens. Every person is Black.

1. **Hello** (1.9s): `sentence` build, `settle`, "Meet {logo} *TaxStreem*"; transition cut.
2. **Introducing** (1.4s): `sentence` dolly, one word.
3. **The promise** (2.4s): `sentence` with `frame` and `cursor`, the word that matters in `~tildes~`.
4. **At the centre** (2.9-3.4s): `hub` with icon bubbles and two chat pills.
5. **Get things done** (1.4s): `sentence`, `{dot} Get things done.`
6. **In the real world** (2.4s): `media`, `defocus`, two glass `tags` placed off faces (`tagsAt`).
7. **Break it down** (2.4s): `sentence` with a `{cutout:…}` object.
8. **Agents at work** (2.9s): `agents` on real library screens.
9. **Type it** (2.9s): `prompt`; transition `caret`.
10. **Connect** (2.4s): `select`, "Link your bank" → "VAT worked out".
11. **Depth** (3.4s): `depth`, "Manage everyday" → "Manage everyday {icon} tax for you".
12. **Choose** (2.4s): `ui` `choices` (reminder timing).
13. **Dial it** (2.4s): `ui` `slider` (a naira value counting).
14. **Caption** (2.4s): `media`, `defocus`, `caption` {label, icon, text}.
15. **Safeguard** (1.9s): `sentence` over backdrop `code`.
16. **Control** (2.4s): `sentence` with `glyphs`.
17. **Close** (2.9s): `logo` `mode: "draw"`, tagline, `outro: "black"`.

Transitions: `blur` between almost every beat, `caret` into the typing beat, cut only for the opener. Avoid: dark scenes before the end, voiceover over the fast middle, scenes off the beat grid, third-party logos in bubbles or prompts (icons instead), features that aren't live. The sample at `public/templates/soft-launch.json` renders with its pictures in `public/templates/img/launch-*`.

## Product journeys (flow): rules and numbers

- **Build, then act.** When the screen itself is part of the message (a dashboard, a return, a list), open with `assemble` at 0.5-0.8s: the parts rise in reading order over about 1.5s while the side bar and top bar wait, and any figure that will roll rides inside its card. Leave 1.6s before the first action.
- **Long pages scroll.** Library screens with a full page can be used as `"<id>#full"`. `scroll` glides the page to `to` (0 top, 1 bottom) or to a part in about 1.2s; a step aimed at a part below the fold scrolls there by itself first.
- **Aim by label.** On library screens a step can name a part (`target: "File November"`) instead of giving its box; the studio fills the box in from the labels before the video is checked.

Distilled from three open motion-design skills, then rebuilt for this engine:

- **motion-video-kit** (echris6, MIT, a study of 28 SaaS launch films): every action visibly causes something; one persistent actor carries the viewer across shots; a part lifts out of a recognisable screen ("registered decomposition"); the camera leaves fast and lands slow; no stretch holds still for more than 0.6s except the end card. `node scripts/render.mjs spec.json --frozen` runs that last check.
- **huashu-motion** (alchaincyf, MIT): wide to place the viewer, in on the action, wide again when the screen changes, then the detail and the result; a part that lifts out starts at exactly its place and size on the screen; feedback is never faked (figures land on the real pixels, typing only goes into real fields, toasts only for real messages).
- **LottieFiles motion-design skill** (MIT): presses by personality (calm looks dip about 3.5% with no bounce, playful ones about 6% with a small spring), success ticks that draw in after the container lands.
- Techniques also seen in **video-talkcraft** (written from scratch here, since its licence is noncommercial): one timetable drives the cursor and the screen together so a click and its effect land on the same frame; a cursor drawn large that spends about a second per action (travel 0.6s, press 0.1s, response 0.3s); figures that roll fast then slow over about 1.2s and bump as they land.

Timings in the engine: cursor travel 0.6s before the press; hover lift 2.5%; typing at 17 characters a second after a 0.3s focus; figures roll for 1.25s (ease out quart) and hand over to the real pixels 0.3s after landing; sheets and pop-ups take about 0.6s; lifts and marks settle before the camera leaves for the next click; after the last action the camera keeps pushing in by 5% so the closing hold stays alive.

## Reference study notes


Pacing (hard cuts / avg shot): v01 28/2.7s, v02 8/9.1s, v03 11/4.4s, v04 21/3.9s, v05 3/12s, v06 1/17.5s, v07 10/8.7s, v08 1/30s, v09 29/1.0s, v10 3/8s, v11 7/5.5s.
=> Most are continuous: elements transform into the next beat instead of cutting. Only the hype video (v09) cuts on every beat.

### v01 LemFi rebrand film (78s, 25fps)
- Opens on footage with huge condensed display type, 2-3 words per phrase, phrases replace each other each ~1s ("Our people / Don't stay still / Neither do we").
- Brand shape transitions: stacked rounded-square cards (3 colours, offset + rotated) sweep across and wipe to the next scene; a photo sits inside the shape (mask).
- UI assembly: a blank white card appears, content fills in (send form), then more cards stack above it, then it shrinks into a phone that lands on an illustrated ground.
- Logo build: letters type on, mascot pops on top. Type specimen and colour-bar wipes (vertical stripes sliding) for "new colours".
- City beats: big city name + small pill under it, illustrated skyline rising behind (London / Rio / Lagos).
- Phones over a soft photo backdrop (clouds), success check animates; phones slide in as a row/carousel.
- Motion-blurred whip transition between footage; split screens of faces; end: "Send. Save. Grow." stacked word build, then logo.
- Full-bleed colour backgrounds switch per beat (lime, lilac, purple, green). Tiny palette, bold.

### v02 Modus SaaS demo (82s, 30fps) - "white + one accent" product story
- White ground, one accent colour (orange) for key words, black for interstitials. Almost one continuous take (8 cuts).
- Kinetic sentence build: words land one at a time at the centre, the sentence re-centres as it grows; key words in the accent; a small sparkle/asterisk floats near them.
- Giant-word pan: a phrase set huge, cropped by the frame, slides across while the same sentence sits small as a caption.
- Product UI as floating panels in 3D perspective (tilted back, several fanned out at different depths, thin accent border), the camera glides between them and settles flat on one.
- Big hand cursor clicks tabs; a tab bar scrolls sideways with the active tab bold (Performance → Insights).
- Problem beat: file icons in a row with a caption ("Manual. Repetitive. Outdated."), the hand drags one into a drop zone.
- Rolodex text: a spinning logo mark on the left, status lines rolling vertically beside it ("Calculating quotas…").
- Accent panel slides in from the right and fills half the screen; text inside rolls to the next line.
- Line chart draws point by point; a stat sentence ("You'll be $2.3M off in Q4") with the number in the accent.
- Typewriter with a block caret on black, then the word grows huge and pans.
- Ends: tagline, logo mark spins into the wordmark, fade.

### v03 Lovio AI product (53s) - "dark premium / glass"
- Deep navy-violet ground with slow aurora glows; glass UI panels (frosted, soft shadow) over blurred photos with light leaks.
- Opens on a sparkle; a soft blob-shaped mask grows to reveal the scene (shape mask reveal). Prompt box types with a caret.
- Words blur in (defocus to sharp) with a glow; gradient-filled key word ("idea"); logo blurs in.
- Devices in context: laptop on a desk, phone in a hand, a person typing, then the UI floats out of the device.
- "Generating…" pill with a progress bar; code panel scrolls; a mosaic grid of generated screens, one card zooms forward out of the grid.
- Letter-spaced word assembling ("a t  o n c e"), letters drifting together; inline picture inside a sentence ("Beautifully [screen] designed").
- Filmstrip of screens sliding sideways, brackets { } close around the centre one (carousel focus).
- Ends on an abstract 3D bloom and the logo blurring in.

### v04 Google Vids (87s) - "airy product launch"
- White ground with soft blue/violet gradient blooms; one rounded sans; blue accent.
- Sentence with a live UI chip inside it and a rotating last word: "Meet your [+ New] designer / editor / storyteller" (the last word slides/blurs out and the next slides in).
- Macro UI: the camera starts extremely close on one element (a giant "+ New" button, a menu item, a prompt field), the cursor clicks (button squashes), then the camera pulls back to reveal the full screen. Repeated as the main rhythm.
- Giant typing: a prompt types huge with a tall caret, then pulls back into the real input field.
- Fly-in: file icons fly from the sides into a prompt pill and get absorbed.
- Gradient "Creating…" pill with a sparkle; outline rows of the plan slide in one by one.
- Big soft gradient circles and pills sweep across as transitions; pill shapes morph into a picker; waveform bars pulse for "voice".
- Mosaic of stock photos slides in rows, one lifts out, grows and lands in the editor timeline (fly-to-target).
- Countdown 3-2-1 in a circle over a blurred webcam, then picture-in-picture.
- Play button with pulsing rings; end list replaces words in the same spot ("event recaps / vendor outreach / how-to tutorials"), app icon grid, logo.

### v05 iBanPay / iBanFirst fintech demo (48s) - "fintech flow, closest to TaxStreem"
- Starts dark (deep purple to black, glow at the bottom), switches to white with lilac glows halfway. 3 cuts in 48s.
- Typewriter headline with caret over faint invoice/payment cards drifting at different depths behind it.
- Logo arrives with a heavy horizontal motion-blur whip, settles with an "AI-powered" glowing pill under it.
- Sentence scroller: the line slides left as new words arrive ("Send one → or multiple invoices"); old words fade at the left edge.
- Big pill button ("New mail") pressed, then the inbox appears as a browser window tilted in 3D, camera drifting along it.
- Object inside a sentence: "It extracts [invoice] all key details" with the document spinning in 3D between the words, then it straightens, grows, and corner brackets snap round it (scan frame) while fields highlight.
- A big soft 4-point star swells to fill the frame and turns the scene white (shape transition).
- Inline sparkle icon between words ("Time for a quick ✦ check").
- Dashboard tilted in 3D, the camera slides; a slice of UI (a date row with a button) pulled out and enlarged.
- Approval flow: "Send for approval" click, approver rows slide in with spinners that turn into ticks, a glowing "Payment approved" pill, a ring progress that completes into a tick, "Payment sent".
- Ends: thin lines sweep in arcs, the logo mark draws, wordmark + URL pill.

### v06 Apple Creator Studio (35s) - "type that acts out the verb"
- Pure black, white text, colour only from the content. One cut. A beat every 0.5–1.5s, locked to the music.
- The idea: every short phrase is animated in the way its verb means. "Make a beat" letters bounce on the beat into a music timeline; "Edit a [clip strip] video" (a filmstrip slides into the gap in the sentence); "Take your design anywhere" grows inside a card that changes colour and gets picked up; "Prompt it." dissolves into glittering particles; "Perform it." keys pressed by hands; "Select it." a selection box sweeps the word; "Write it" is handwritten stroke by stroke; "Scrap it." letters fall into a bin; "Move it." letters jump about; "Upscale it." a scan line sharpens the word; "Share it." blooms with glow.
- Logo: letters glitch through other glyphs/colours before resolving.
- A wall of app screens zooms past; price line types in; product names roll vertically in their colours.

### v07 Numtera AI SaaS launch (95s) - "blue gradient SaaS, macro + brackets"
- White to sky-blue gradient glows, deep navy for statement beats. Typewriter captions with caret; UI fragments (dropdowns, badges, chat bubbles) float at the edges around the caption.
- Text-selection highlight: a word gets a blue selection box like selected text ("Different").
- "Meet" huge and heavy, shrinks as the product name and logo join it.
- 3D-tilted dashboard sweeps in; split screen: light UI on the left, dark terminal on the right with status lines appearing one by one, ticks turning green ("Connected… Scanning… Verified source found… Resolved case #442").
- Macro progress bar "learning…" huge, then pulls back into a card; a scan line passes over a card.
- Brackets: "[ Reusable knowledge ]" brackets snap around the phrase, then squeeze it to nothing and become the next beat.
- Wide stretched italic word that slides through ("Auto-resolved"), then blurs out.
- Macro form fields typing huge, pull back to the form; a workflow builds as numbered nodes joined by lines, step by step.
- Big words slide across the frame ("They close tickets"), the answer in the accent ("We eliminate them"). Logo, typed tagline, typed CTA on black.

### v08 Gemini Canvas (60s) - "dark with rim light"
- Near-black with blue/violet glow; UI windows have a glowing rim (light along the edge) and sit in 3D perspective, the camera drifting.
- Big 4-point star mark swells next to the wordmark. Captions are one sentence with one accent word.
- Scattered letters: the letters of a phrase start spread across the frame and fly together into the word; word halves slide together ("collabora|tion").
- Macro chip: a "Canvas" button huge with a glow, then smaller in context; prompt types inside a gradient pill.
- Document scrolls at an angle; side toolbar with hover labels; cursor clicks open a suggestion card.
- Thin glowing curves sweep in from the four corners and frame the caption (a transition and a frame at once).
- Showcase beat: a category word sits over a tilted example window that swaps every ~1s ("docs / timelines / data / games / apps").
- End: the chip shrinks to a pill, CTA line with URL under it.

### v09 Hype launch video (31s) - "montage cut to the beat"
- Black-and-white stock footage, a new clip on every beat (about 1s): rocket launch, light streaks, white buildings, racing cars, code, a Rubik's cube, banknote engraving, price charts, Big Ben. Single accent colour (mint green) only on brand beats (smoke, logo).
- Small, centred type over the footage, mixing a bold sans with a serif italic in the same line ("They *scale*.", "We're making it *unstoppable*."). Words arrive one at a time, short sentences, rhythm "They move. They scale. They dominate."
- Footage is graded flat and dark so small type reads; slow push-ins on each clip.
- Ends: a liquid blob morphs into the mark, wordmark letters appear one by one.

### v10 LangEase B2B ad (32s) - "real people + floating UI"
- Opens on live footage with a caption fading in, then the footage shrinks into a video card inside the app's library (footage becomes UI; continuity instead of a cut). More cards slide in beside it.
- Pale blue-white ground with soft blue glows; typewriter line with caret; a number punches in with a soft blur trail ("30 Seconds").
- Office footage with the app window floating over it as a glass panel (background blurred), the cursor working inside; small round feature badges pop out of the window edge.
- Deep blue gradient with a big waveform behind a question ("voiceover?"), answer line in a lighter weight.
- Drum picker: a vertical list of languages rotates past a centre point (items fade and shrink away from the centre) while the word beside it swaps to the same greeting in that language.
- 4-point star swells, shrinks into the logo mark, wordmark wipes out from the mark, "Try free" pill and URL appear.

### v11 ConversBank banking app (44s) - "pastel fintech app launch"
- Soft pastel gradient ground (lilac, peach, pale blue) with a blurred grid of the app's UI behind the caption; caption types in at the centre.
- App icon pops in the middle with a soft shadow; phone with the app beside a left-aligned headline (headline lines rise in one by one).
- A wall of phone screens, tilted in 3D on a dark ground, drifting diagonally (infinite grid of screens).
- Phone turning in 3D on dark with blue light streaks sweeping past it.
- UI fragments (chat bubbles, avatars, small cards) float around a centred caption at different depths, gently bobbing.
- Drag to reorder: list rows lift and swap places; a light/dark toggle flips the whole UI's theme.
- Bank cards fan out in 3D; single-word captions ("Intuitive", "Enjoyable") beside the phone; grid of screens with avatar bubbles popping on top.
- Ends: App Store style page, then the logo mark draws as concentric arcs, wordmark and tagline.


### v12 Muse by Meta (34s) - "AI assistant soft launch"
- 125 BPM (a beat every 0.48s), about 20 micro-scenes, every cut on a beat; music plus UI foley (clicks, a sub boom at 1.4-2.3s), no voice.
- Ground: a lavender-white vertical gradient with dot-matrix pixel clusters drifting slowly, calmer in the middle where type sits. Black Manrope-like type with one blue accent.
- Words blur in one at a time and the line re-centres; the accent lands blue and settles to ink. "Introducing" lands big, shrinks, splits and UI cards fly through.
- Selection corner dots round a line and a cursor in a small tilted square; the key word ("answer") flickers between a script italic and the sans.
- Hub: an avatar at the centre with a glow, app bubbles on thin curved lines, a shimmering "Analysing cart" pill and a blue "Book it please!" pill.
- A black dot shrinks and leads "Get things done."; inline 3D cut-out objects sit in "into actionable [objects] steps".
- Footage with dark glass pills, crosshair markers and guide lines; later a small white tag; a typed caption ("Trip plan" / "planning your next trip") inside corner dots.
- Labelled agent cursors ("agent 1/2/3") over floating wireframe UI.
- A tall gradient caret bar wipes in; the giant typed "Wor|" shrinks into a prompt bar "Work across all apps" and app icons burst from the send button.
- A "Browse the web" box with selection handles, a connector arrow and a hand drag.
- Giant "Manage everyday" passes behind a person (depth), then shrinks to a top line "Manage everyday [icon] task for you".
- A 2x2 time picker pressed by a hand; a range slider ("Shopping cart limit set") with the value counting.
- An orbit network round a centre photo with a progress ring and a labelled cursor; "built in safeguard" over blurred code; "{[( You stay in control )]}" with glyphs arcing.
- Ends: the logo draws on as a squiggle, then the frame fades to grey and black.

### Close-up timing (frame strips)
- v02 words: each phrase lands big (~1.4x) and keeps shrinking slowly while it's on screen (a slow dolly-out); the next phrase blurs in from the right with motion blur. Accent words are the brand colour; tiny 4-point sparkles twinkle near them. ~0.6-0.9s per phrase.
- v04 opener: "Meet your [+ New] designer": the chip sits inside the sentence; the last word swaps every ~0.7s (old one blurs up and out, new one rises in). Then the camera is right on top of the "+ New" button, the cursor arrives and clicks, a menu drops, the camera dives into the menu item, three gradient triangles (the logo shape) sweep across as the transition.
- v05 document: the invoice spins in from depth between "It extracts" and "all key details" (about 1s, turning on its vertical axis), the words fade, the page straightens and grows, four corner brackets snap in from outside to the page corners, then field boxes outline one by one.
- v05 approval: card with a glowing edge, cursor clicks "Send for approval"; a table header lands, rows slide up one by one each with a spinner that resolves to a green tick; "Payment approved" pill glows, the pill shrinks into a circle that becomes a progress ring, the ring completes and a tick draws, "Payment sent" rises under it with a small download pill.
- v01 brand shapes: an app icon on a phone (macro), pull back to the person; then three rounded squares in brand colours sweep diagonally from bottom-left, the footage ends up inside the front square on the right while the line types on the left; the next line replaces a word with a squashed italic slide.
- v07 brackets: the setup line ("it turns the solution into") shrinks and dims while the payoff appears big in the accent between wide brackets; then the brackets squeeze inward, clipping the words, down to "[ ]", then a white flash into the product.
- v08 letters: the phrase splits into syllable fragments that fly out to scattered positions at different sizes; the next phrase's fragments fly in from scattered positions and click together.
- v06 verbs: "Select it." gets a marquee and turns lime; "Write it" is drawn along a curved path then swoops away; "Scrap it." sits over a bin that fills; "Move it." letters jump out of line.

### Motion principles common to all of them
- Continuity: the next beat grows out of the current one (shape swells, an element flies into another, the camera dives into a detail, footage shrinks into a UI card). Hard cuts are kept for montage and music hits.
- Camera on UI: open close on one detail, act (click/type), pull back to context. Tilted 3D panels with depth and a slow drift; the camera settles flat when it matters.
- Type is the main actor: one idea per beat, 1-5 words, landing word by word with blur, accent colour on the key word, inline objects (chips, icons, documents) living inside the sentence, swaps in place, brackets, selection highlights, letters assembling.
- Easing: fast-out slow-in (expo/quint), entrances 0.35-0.7s, little or no bounce except in playful brand work; blur on anything moving fast.
- States over screens: spinners turn into ticks, buttons press and morph into progress rings, numbers count, statuses stack.
- Palette: one ground + one accent per video, gradient glows instead of flat fills, a single dark or light flip at most.
- End: logo builds from its mark (draws, morphs or swells), tagline, CTA pill with URL.
