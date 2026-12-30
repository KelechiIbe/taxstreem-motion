// The scene template catalog: what Claude may use and how. The server builds the prompt from
// this, so the model's instructions and the runtime never drift apart.

export interface TemplateDoc {
  name: string;
  use: string;
  props: string;
  example: Record<string, unknown>;
  /** Comfortable length range in seconds. */
  seconds: [number, number];
}

export const CATALOG: TemplateDoc[] = [
  {
    name: "title",
    use: "Hook or section opener. Big headline that rises word by word. The first scene of most videos.",
    props: `kicker?: short ALL-CAPS label (2-4 words). headline: Title Case, max ~10 words. highlight?: words from the headline to emphasise (blue on light/dark; full white vs dimmed on blue). sub?: one sentence, sentence case. align?: "left" | "center". logo?: true to show the TaxStreem logo above.`,
    example: { kicker: "VAT · Monthly filing", headline: "Your VAT Return Shouldn't Take A Whole Weekend", highlight: ["VAT", "Return"], sub: "TaxStreem prepares it from your transactions." },
    seconds: [2.5, 4],
  },
  {
    name: "statement",
    use: "The brand's two-tone statement: a longer sentence where key words are full strength and connecting words are dimmed. Great on the blue theme, for a mission line or a summary.",
    props: `text: 10-30 words, Title Case. emphasis?: words at full strength (if omitted, connecting words are dimmed automatically). align?: "left" | "center". cta?: optional pill label shown after the text.`,
    example: { text: "TaxStreem Is A Modern Tax Automation Platform That Helps Individuals And Businesses Handle Taxes With Ease" },
    seconds: [3.5, 6],
  },
  {
    name: "stat",
    use: "One number that matters, counting up. Use ONLY numbers the user gave you or that are visible in their screenshots.",
    props: `value: number. prefix?: e.g. "₦". suffix?: e.g. "%", "h", "+". decimals?: digits after the point. compact?: true for ₦1.25M style. from?: start value (default 0). label: what the number is (sentence case). sub?: one supporting line. kicker?: label. badge?: small pill like "20% vs last month". trend?: "up" | "down". bar?: 0..1 to show a progress bar. roll?: "digits" rolls each digit like a mechanical counter (the units spin, the higher places click over as they carry) instead of counting smoothly; best for money and big totals.`,
    example: { kicker: "Last 30 days", value: 100379.38, prefix: "₦", decimals: 2, label: "VAT payable, worked out for you", badge: "20% vs last month" },
    seconds: [3, 4.5],
  },
  {
    name: "screenshot",
    use: "Product UI in a browser window, phone or plain card, with a camera that zooms to regions, a cursor that clicks, spotlight and callout labels. The core of product videos. Wide screenshots in 9:16/1:1 are shown cropped in a larger window and the camera pans, so always give focus regions for them.",
    props: `image: asset id of an uploaded screenshot (required). frame?: "browser" | "phone" | "none" (auto: phone for tall images, browser for wide). url?: text in the browser bar (default app.taxstreem.com). kicker?, title?, sub?, highlight?: header text above (9:16, 1:1) or beside (16:9) the frame. focus?: [{x, y, w, h, at, label?, spotlight?, zoom?}] regions in 0..1 fractions of the IMAGE (x,y = top-left), at = seconds into the scene when the camera moves there; label adds a callout pill; spotlight dims everything else (on by default when there is a label). To zoom back out add {x:0,y:0,w:1,h:1,at}. cursor?: [{x, y, at, click?}] in image fractions; at = when it clicks (it travels for ~0.85s before). view?: {x, y} resting camera centre for cropped views (default 0.5, 0.5). crop?: false to always show the whole screenshot. video?: asset id of a screen recording to play in the frame instead of a still (use with start?, speed?, end?, loop?; focus and cursor fractions are of the video frame). tilt?: "none" | "left" | "right" | "back" for a 3D-leaning frame (glass and neon looks lean by default; it flattens when the camera zooms to a focus region). macro?: {x, y, w, h, out?} open right on that detail of the screenshot (the camera fills the frame with it) and pull back to the whole screen at out seconds (default 1.1): the macro-then-context move; put a cursor click inside the macro region before out.`,
    example: { image: "<asset-id>", kicker: "Dashboard", title: "Every Tax In One View", focus: [{ x: 0.6, y: 0.19, w: 0.18, h: 0.23, at: 1.4, label: "VAT payable" }], cursor: [{ x: 0.69, y: 0.33, at: 2.2 }] },
    seconds: [4, 8],
  },
  {
    name: "obituary",
    use: "Manual Has Expired: an obituary poster for a manual habit (the paper ledger, the receipts box, the Excel VAT schedule, the trip to the tax office), printed in TaxStreem's colours with a black-and-white portrait, the habit's dates and an epitaph; an EXPIRED stamp slams onto it and the campaign line lands. Mock the habit, never a person.",
    props: `name: the habit, Title Case ("The Paper Ledger"). dates?: "1960 – 2026". epitaph?: one wry line ("Survived by receipts nobody could find."). kicker?: default "In loving memory of". media?: a photo or clip of the habit (shown in black and white in an oval frame); without it, icon?: an icon name for the portrait (file-spreadsheet, receipt, book-open, files, landmark...). stamp?: default "Expired". stampAt?: seconds (default about half the scene). line?: default "Manual has expired." (keep it word for word). signoff?: default "TaxStreem files it.". In 16:9 the line sits beside the poster; in 9:16 and 1:1 it is printed on it.`,
    example: { name: "The Paper Ledger", dates: "1960 – 2026", epitaph: "Survived by receipts nobody could find.", icon: "book-open" },
    seconds: [5, 8],
  },
  {
    name: "versus",
    use: "Manual vs TaxStreem: a split screen (stacked in 9:16). The manual side runs slowly in black and white while its steps pile up; the TaxStreem side ticks its steps off in colour; then the manual side fades back and takes an EXPIRED stamp. Times appear only when the team supplies real recordings.",
    props: `kicker?, title?, highlight?. left: {label?: default "Manual", media?: photo or clip of the manual way, items: 2-5 short steps ("Match bank alerts by hand", "Rebuild the VAT schedule"), time?: the real time it took, e.g. "3h 40m"}. right: {label?: default "TaxStreem", media?: a screenshot or clip of the same task in TaxStreem, items: 2-5 steps, time?}. verdictAt?: seconds when the manual side is stamped (default about two thirds in). stamp?: default "Expired".`,
    example: { title: "Same Month, Two Ways", left: { items: ["Match bank alerts by hand", "Rebuild the VAT schedule", "Queue to file"] }, right: { items: ["Bank lines matched", "VAT worked out", "You approve, it files"] } },
    seconds: [6, 10],
  },
  {
    name: "flow",
    use: "A user journey across real product screens: the main way to show TaxStreem working. The cursor (a fingertip on phone screens) presses real buttons cut out of the screenshot, text types into real fields, figures on the screen roll up and land on their real value, cards lift out of the page, a whole screen can build itself from its parts (cards, rows and charts rising into place), a full-page picture scrolls inside the device, confirmations slide in, and the next screen arrives as a side sheet, a pop-up growing from the clicked button, a page push or a dissolve. The camera follows each step (wide, in on the action, wide again when the screen changes) and a caption beside or above the frame swaps with each step. Use flow whenever a scene shows someone using the product; use screenshot for a single look at one screen.",
    props: `screens: 1-4 asset ids of screenshots from the same device, in the order they appear (or {image, url} to set each browser bar); the first shows at the start. A library screen with a full page can use "<id>#full" (the whole page, taller than the device): it scrolls. frame?: "browser" | "phone" | "none" (auto: phone for tall screens). url?: browser bar text (default app.taxstreem.com). kicker?: short label above the captions. title?: headline shown until the first caption. camera?: false keeps the whole scene wide.
steps: [{at, do, box?, target?, caption?, ...}] the timetable, at = seconds into the scene, every step a real action on the screen showing then. Boxes are {x, y, w, h} fractions of the screen image (of the full page for "#full" screens). On library screens, target: a part's exact label from the screen's parts list can replace box (the studio fills the box in).
  assemble: the screen builds itself: its cards, panels, charts, rows and buttons rise into place one after another in reading order (about 1.5s), while the side bar and top bar wait. parts? [{x,y,w,h}] (left out on library screens: taken from the labels). Best as a screen's first step, at 0.5-0.8s, with no other step for 1.6s.
  scroll: to (0 = top of the page, 1 = bottom) or target/box (the part to bring into view); the page glides there in about 1.2s. Only "#full" screens scroll; a step aimed lower on a full page scrolls there by itself.
  click: box of the button, row, tab or card. at = the press; the cursor travels there in the 0.6s before, the part dips and springs back.
  type: box of the field, text (1-30 characters). at = the field is clicked; typing starts 0.3s later at about 17 characters a second; the placeholder clears.
  count: box of the card or row that holds a figure, value (the figure as the screen shows it, as a number), prefix? ("₦"), suffix?, decimals?, from? (default 0). The figure reads from 0 while the screen shows, rolls up in 1.25s from at and lands on the screenshot's own pixels. The renderer finds the biggest figure in the box. digits?: "roll" rolls it digit by digit like a mechanical counter.
  lift: box of a card or panel, label? (1-4 words). It rises out of the page while the rest dims, then settles back before the next action (or at until). beam?: true runs a line of light round its edge while lifted.
  point: box, label? (1-4 words): a ring round it, the rest dimmed, until the next step. beam?: true makes the ring a travelling line of light (for the one part that matters most).
  toast: text (2-4 words: a confirmation the product really shows, e.g. "Payment recorded"), sub?, icon?. Slides in at the top of the screen for about 2.5s.
  go: to (asset id of the next screen; it must be in screens), via: "sheet" (a side panel slides in from the right; box = the panel's area on the new screen) | "grow" (the new screen, or its pop-up at box, grows out of the part clicked just before) | "push" (page navigation) | "fade" | "cut".
  caption?: 2-6 words saying what the step achieves (*word* for the accent); it replaces the headline just before the step. zoom?: camera zoom for the step (1 stays wide). until?: when a lift, point or toast ends.`,
    example: {
      kicker: "Sales",
      screens: [{ image: "<sales-list-id>", url: "app.taxstreem.com/sell/sales" }, "<invoice-opened-id>"],
      steps: [
        { at: 1.3, do: "click", box: { x: 0.206, y: 0.462, w: 0.772, h: 0.055 }, caption: "Open *any* invoice" },
        { at: 1.65, do: "go", to: "<invoice-opened-id>", via: "sheet", box: { x: 0.55, y: 0.01, w: 0.44, h: 0.98 } },
        { at: 2.7, do: "count", box: { x: 0.564, y: 0.379, w: 0.411, h: 0.192 }, value: 3096000, prefix: "₦", decimals: 2, caption: "VAT worked out on every line" },
        { at: 5.6, do: "click", box: { x: 0.564, y: 0.855, w: 0.098, h: 0.036 }, caption: "Get paid in one step" },
        { at: 6.05, do: "toast", text: "Payment recorded" },
      ],
    },
    seconds: [6, 14],
  },
  {
    name: "features",
    use: "2-6 benefits or features as cards with icons, appearing one after another. List on 9:16, grid on 16:9.",
    props: `kicker?, title?, highlight?. items: [{title (2-5 words), body? (one short sentence), icon? (one of ICONS)}].`,
    example: { title: "Built For Nigerian Businesses", items: [{ title: "VAT, WHT and CIT", body: "Schedules prepared from real transactions.", icon: "receipt" }, { title: "Deadline reminders", body: "Never miss the 21st again.", icon: "calendar-clock" }] },
    seconds: [3.5, 6],
  },
  {
    name: "steps",
    use: "A 2-5 step process that activates one step at a time along a progress line. How-it-works, filing walkthroughs.",
    props: `kicker?, title?, highlight?. steps: [{title (2-5 words), body? (one short sentence)}]. Give each step about 1.2-1.6s of scene time.`,
    example: { kicker: "How it works", title: "Three Steps To Filed", steps: [{ title: "Link your bank", body: "Transactions flow in daily." }, { title: "Review the schedule" }, { title: "File on Rev360" }] },
    seconds: [4, 7],
  },
  {
    name: "chart",
    use: "Bar or line chart that draws itself. Only with real data the user supplied.",
    props: `kicker?, title?, highlight?. kind?: "bar" | "line". data: [{label, value}] (2-10 points). prefix?, suffix?, compact?, decimals?. highlight?: index of the point to colour (default last). source?: short source note shown under the chart.`,
    example: { title: "Hours Back Every Month", data: [{ label: "Manual", value: 14 }, { label: "TaxStreem", value: 1 }], suffix: "h", highlight: 1 },
    seconds: [3.5, 5],
  },
  {
    name: "compare",
    use: "Before/after or without/with: a muted card of pains, then a strong blue card of gains.",
    props: `kicker?, title?, highlight?. left: {title, items: string[] (2-5, 2-4 words each)}. right: {title, items: string[]}.`,
    example: { title: "Filing, Before And After", left: { title: "Without TaxStreem", items: ["Receipts in folders", "Manual VAT sums"] }, right: { title: "With TaxStreem", items: ["Bank-linked records", "Schedules prepared"] } },
    seconds: [4, 5.5],
  },
  {
    name: "deadline",
    use: "Tax deadline callout: a calendar card flips to the date, with title, note and a countdown pill. Use real statutory dates only.",
    props: `day: number. month: "Nov" etc. year?: string. title: Title Case. sub?: one sentence. kicker?: label. countdown?: e.g. "5 days left".`,
    example: { kicker: "Next deadline", day: 21, month: "Nov", title: "October VAT Is Due", sub: "File by the 21st to avoid penalties.", countdown: "19 days left" },
    seconds: [3, 4.5],
  },
  {
    name: "quote",
    use: "A quote or tip, revealed word by word, with optional author. Only real quotes the user provides; never invent testimonials.",
    props: `text: the quote (max ~30 words). highlight?: words in blue. author?: name. role?: role/company. kicker?.`,
    example: { text: "We closed our books and filed VAT the same afternoon.", author: "Name", role: "Founder" },
    seconds: [3.5, 5.5],
  },
  {
    name: "cta",
    use: "Closing call to action: logo, headline, pill button, URL. Optional cursor that clicks the button.",
    props: `headline?: Title Case. highlight?. sub?. cta?: button label (default "Start now"). url?: (default "taxstreem.com"; "" hides it). logo?: false to hide the logo. click?: true for a cursor that presses the button. shine?: false turns off the light that sweeps across the button once it has settled.`,
    example: { headline: "Make Taxes Clearer For Everyone", cta: "Start now", url: "taxstreem.com" },
    seconds: [3, 4.5],
  },
  {
    name: "logo",
    use: "Logo sting: the icon mark assembles, then the wordmark wipes in. Opener or final card.",
    props: `tagline?: one short line (sentence case). mode?: "assemble" (default) | "draw" (the mark traces itself on as an outline, fills, then the wordmark fades in under it: the Soft Launch close). wordmark?: false hides the wordmark in draw mode. cta?: in draw mode, a button label under the logo ("Start now"); url?: the web address under it (app.taxstreem.com). Use them when the drawn logo is the final card, so the call to action reads as a button, not a small line. outro?: "grey" | "black" fades the last second down to grey, or to black, to end the film.`,
    example: { tagline: "Make taxes clearer for everyone." },
    seconds: [2, 3],
  },
  {
    name: "media",
    use: "Full-bleed photo or video clip (footage, b-roll, a recording) with a slow camera move and an optional headline over a soft scrim. Use for real-world scenes, people, places and footage the user uploaded or picked from stock.",
    props: `media: asset id of an image or video (required). start?, speed?, end?, loop?: which part of a clip plays (seconds into the file; speed 0.5 = slow motion). volume?: 0..1 to keep the clip's own sound (default 0, silent). motion?: "in" | "out" | "left" | "right" | "up" | "down" | "none" (slow camera; default "in" for photos, "none" for clips). focus?: {x, y} 0..1 point to keep in view when cropping. fit?: "cover" | "contain". frame?: "card" to show it as a rounded card instead of full-bleed. overlay?: "dark" | "light" | "brand" | "none" (default dark when there is text). grade?: "mono" (black and white, for hype montages) | "dark" | "warm" | "cool". position?: "bottom" | "center" | "top" for the text. kicker?, headline?, sub?, highlight?, align?. defocus?: true pulls the shot into focus as it arrives (a soft blur-in, Soft Launch footage). tags?: up to 3 labels [{text, icon?, at?}] stacked in the middle of the shot as dark glass panels with crosshair corners and faint guide lines (the camera reading the scene: "Reading the receipt", "Matching the bank line"); tagStyle?: "light" for small white tags instead. tagsAt?: {x, y} where the stack's centre sits, in fractions of the frame (default the middle; move it off faces). caption?: {label?, icon?, text, at?, y? (0.2-0.9 of the frame height; default clears a face in the upper middle)} a small label over a line typed in big white type inside four corner dots ("Filing plan" / "getting your VAT ready").`,
    example: { media: "<asset-id>", kicker: "Real businesses", headline: "Built For The Way Lagos Works", highlight: ["Lagos"], position: "bottom" },
    seconds: [2.5, 6],
  },
  {
    name: "split",
    use: "Photo or clip on one side, message on the other (stacked in 9:16): a person with a story, a product shot with three benefits.",
    props: `media: asset id (required). frame?: "card" (rounded, default) | "bleed" (fills half the screen edge to edge). side?: "left" | "right" (where the media sits on 16:9 and 1:1). kicker?, title?, sub?, highlight?. bullets?: up to 4 short lines with check marks. cta?: pill label. tilt?: "none" | "left" | "right" | "back". start?, speed?, end?, loop?, volume?, motion?, focus?, fit? as in media.`,
    example: { media: "<asset-id>", kicker: "Meet Ada", title: "She Files VAT In Ten Minutes", bullets: ["Linked her bank once", "Reviews every return", "Never misses the 21st"] },
    seconds: [3.5, 6],
  },
  {
    name: "collage",
    use: "Two to five photos or clips that slide together into a collage, with a bold headline (people-led campaigns, community, events, 'Send. Save. Grow.' style ads).",
    props: `items: [{media, caption?, start?, volume?, focus?}] 1-5 asset ids (images or clips). headline?, highlight?, kicker?. position?: "top" (default) | "bottom" for the headline on 9:16/1:1 (16:9 puts it at the left).`,
    example: { headline: "Send. Save. File.", highlight: ["File."], items: [{ media: "<asset-id>", caption: "Ada, Lagos" }, { media: "<asset-id>" }, { media: "<asset-id>" }] },
    seconds: [3.5, 6],
  },
  {
    name: "icons",
    use: "Icon tiles (or uploaded logos) that pop in as a row, grid or slow orbit: everything the product covers, integrations, tax types, partner banks.",
    props: `items: [{icon? (one of ICONS), image? (asset id of a logo), label?, highlight? (true for the one to emphasise)}] 2-8 items. layout?: "row" | "grid" | "orbit" (orbit circles the TaxStreem mark, or the title if given). kicker?, title?, highlight?.`,
    example: { title: "Every Tax You Pay", items: [{ icon: "receipt", label: "VAT" }, { icon: "landmark", label: "CIT" }, { icon: "book-open", label: "Books", highlight: true }, { icon: "percent", label: "WHT" }] },
    seconds: [3, 5],
  },
  {
    name: "kinetic",
    use: "Big kinetic type: short phrases that replace each other on the beat (\"Meet\" → \"Martina\"), or stack line by line. Hooks, reveals, music-led openers, keynote moments.",
    props: `lines: ["phrase", ...] or [{text, at?, highlight?}] 1-8 short phrases (1-4 words each). at = seconds into the scene when the phrase lands (default: spread evenly; match them to voiceover word times or music beats when you have them). highlight?: true for the whole phrase in the accent, or an array of words. mode?: "replace" (default, one phrase at a time, huge) | "stack" (each lands under the last, older ones dim). size?: "xl" (default) | "l". align?: "center" | "left". media?: an image or clip behind the words (with overlay?).`,
    example: { lines: ["Meet", { text: "Martina", highlight: true }, "Your Tax Assistant"] },
    seconds: [2, 5],
  },
  {
    name: "ui",
    use: "Native product UI drawn in the video's style, no screenshot needed: a button being clicked, an AI prompt being typed, notifications arriving, a picker landing on a choice, settings switching on, a payment receipt, a chat. Great for showing what the product does without exposing real screens.",
    props: `kind: "button" | "prompt" | "notifications" | "picker" | "choices" | "slider" | "toggles" | "payment" | "chat" | "status" | "success". kicker?, title?, sub?, highlight? above the component. tilt?: "none" | "left" | "right" | "back".
  button: label, icon?, after? (label after the click, e.g. "Filed"), at? (seconds when the hand clicks).
  prompt: placeholder?, text (typed in), icon? (default sparkles), chips? (up to 4 suggestion pills).
  notifications: items [{title, body?, icon? (or "taxstreem" for the mark), time?}] up to 4, arriving newest on top.
  picker: items [{label, icon?}] up to 7, selected (index it lands on), result? (text that appears once chosen).
  choices: heading?, items [{label, icon?}] 2-6 buttons in a grid, columns? (default 2), selected (index the hand presses), pressAt? (seconds after the card lands, default 1.1), cta? (a dark full-width button that appears after the press). A time picker ("Morning", "Afternoon"...), a filing period, a plan.
  slider: heading?, min, max, from and to (numbers for one knob, or [low, high] pairs for a range), prefix? ("₦"), suffix?, chips? (up to 4 small pills under the track), note?, done? (true shows a green tick by the heading once the drag ends). The hand drags the knob while the value above it counts: a spending limit, a threshold, an alert amount.
  toggles: items [{label, sub?, icon?, on? (false to leave off)}] up to 6, switching on one by one.
  payment: title?, amount, prefix?, decimals?, rows [{label, value}] up to 5, status? (pill at the bottom).
  chat: messages [{from: "user" | "bot", text}] up to 6; the bot shows typing dots before each reply.
  status: items [{text, sub?, icon?}] up to 6 rows landing one by one, each spinner turning into a green tick (checks running, approvals, "Reading the bank lines… Working out VAT… Waiting for your approval"); heading?, right? (column labels), style?: "card" | "terminal", every? (seconds between rows).
  success: label (the button, e.g. "File return"), busy? ("Filing…"), done ("Return filed"), sub? (small pill under it), at? (seconds when it is clicked): the cursor presses the button, it turns into a shimmering pill, shrinks into a ring that fills, a tick draws, and the result rises under it. Needs ~4.5s.`,
    example: { kind: "notifications", title: "Never Miss A Deadline", items: [{ title: "VAT due in 5 days", body: "Your return is ready to review.", icon: "calendar-clock" }, { title: "Return filed", body: "Your June VAT is on Rev360." }] },
    seconds: [3, 6],
  },
  {
    name: "sentence",
    use: "Kinetic sentences, the main actor of modern launch videos: one short phrase per beat landing word by word, with chips, icons, pictures or the logo living inside the line, swaps in place, brackets, selection highlights and letters assembling. Use it for hooks, setups, payoffs and the voice of the video between product moments.",
    props: `lines: ["phrase", ...] or [{text, at?}] 1-10 phrases of 1-7 words. Inside a phrase: *word* puts it in the accent; ~word~ puts it in the accent and flickers it between a script italic and the display face for a second (the word that matters: "~answer~"); {chip:+ New} a UI button inside the sentence; {icon:sparkles} an icon; {image:<asset-id>} a small picture inside the sentence; {cutout:<asset-id>} a transparent cut-out object (a receipt, a calculator, a phone) sitting in the line like a word, bobbing with a soft shadow; {dot} a black dot that shrinks into place and leads the line ("{dot} Get things done."); {logo} the TaxStreem mark. at = seconds into the scene when the phrase lands (default: spread evenly). mode?: "build" (default: words land one at a time, the line re-centres) | "dolly" (the phrase lands big and keeps easing away, next one blurs in: calm, cinematic) | "type" (typewriter with a tall caret) | "scroll" (all phrases continue one line that slides left as words arrive) | "rotate" (the last word swaps through words[]: "Meet your {chip:+ New} *bookkeeper*" → tax desk → filing robot) | "brackets" (the phrase is framed by brackets that then squeeze it away; squeeze?: true to squeeze the last phrase too) | "select" (a selection highlight sweeps across the accent words) | "assemble" (fragments fly in from scattered spots and click together, then scatter) | "stack" (phrases land under each other, older ones dim). words?: for rotate. sparkles?: true for small four-point sparkles by the accent words. settle?: true lands the accent words in the accent, then eases them to the text colour once the line is complete (Soft Launch). frame?: true draws four selection corner dots round the line. cursor?: true brings an ink arrow cursor in a small tilted square up under the line, pressing once. glyphs?: true sends code glyphs ({ [ ( ) ] }) sweeping in an arc round the line ("You stay in control"). size?: "xl" (default) | "l" | "m" | "s". align?: "center" | "left". media?: a photo or clip behind (with overlay?).`,
    example: { mode: "rotate", lines: ["Meet your {chip:+ New} *bookkeeper*"], words: ["tax desk", "filing robot"] },
    seconds: [1.5, 5],
  },
  {
    name: "prompt",
    use: "Soft Launch typing moment: the first word types in huge behind a tall gradient caret, the line shrinks and keeps typing, a prompt bar forms round it with a send button, and app icons burst out of the button in an arc. 'Ask TaxStreem anything', 'Works with your bank', the AI assistant moment.",
    props: `text: the line typed (sentence case, 3-8 words). big?: how many opening words type huge before the shrink (default 1; 0 types it small from the start). rate?: letters per second (default 13). icons?: up to 8 tiles, each a string icon name or {icon?, image? (asset id of a logo), label?}, that burst from the send button once the text is typed. burstAt?: seconds into the scene when they burst.`,
    example: { text: "Work out my VAT for June", big: 1, icons: ["landmark", "receipt", "percent", "file-check", "calendar-clock"] },
    seconds: [3, 5],
  },
  {
    name: "hub",
    use: "The assistant at the centre of your world: a centre (a photo of a person, an icon or the TaxStreem mark) with a soft glow; app bubbles burst out and spread round it on thin curved lines while the constellation turns slowly; chat pills arrive one by one (a shimmering 'Reading your bank lines' and a blue 'File it please'); an optional named cursor drifts across. Soft Launch hubs, orbit networks, 'everything in one place'.",
    props: `items: 3-12 bubbles, each an icon name or {icon?, image? (asset id), label?}. center?: {image? (asset id of a person or product photo), icon?} (default: the TaxStreem mark). bubbles?: up to 4 chat pills [{text, style?: "accent" | "light", at? (seconds)}] ("light" shimmers like work in progress). progress?: 0-100 draws a ring filling round the centre. lines?: false hides the connecting lines. labels?: true shows bubble labels. spin?: ring speed (default 1, 0 holds still). cursor?: a short label for a named cursor drifting in ("Filing agent"). kicker?, title?, sub?, highlight? (beside the hub in 16:9, above it otherwise).`,
    example: { center: { image: "<asset-id>" }, items: [{ icon: "landmark" }, { icon: "receipt" }, { icon: "percent" }, { icon: "calendar-clock" }, { icon: "file-check" }, { icon: "store" }], bubbles: [{ text: "Reading your bank lines", style: "light" }, { text: "File it please", at: 1.6 }], progress: 72 },
    seconds: [3.5, 6],
  },
  {
    name: "depth",
    use: "Depth type: giant words slide in behind a person in a photo (the studio cuts the person out from a plain or even backdrop), then shrink to a headline at the top with an icon inside the line. The hero beat of a Soft Launch film: 'Manage everyday [icon] tax for you'. Needs a photo of a person against a plain, evenly lit backdrop (studio wall, sky); busy backgrounds fall back to the words sitting in front.",
    props: `photo: asset id of the photo (required). cutout?: asset id of the same photo with its background removed, as a transparent PNG with the same framing (best quality; skips the automatic cut; make one with a background-removal model). tolerance?: 0.05-0.4 how far from the backdrop colour still counts as backdrop (default 0.13). As the words settle the photo eases down, opening a band of backdrop colour above the head for the headline. focus?: {x, y} point of the photo kept in view. text: 1-2 big words that pass behind the person. headline?: the line it becomes at the top; {icon} in it marks where the icon sits ("Manage everyday {icon} tax for you"). icon?: the icon name for {icon}. settleAt?: seconds when the big words shrink into the headline (default about half the scene).`,
    example: { photo: "<asset-id>", text: "Manage everyday", headline: "Manage everyday {icon} tax for you", icon: "receipt" },
    seconds: [3.5, 6],
  },
  {
    name: "select",
    use: "Design-tool moment: a label sits in a tinted box with selection handles on a faint dot grid, the label lands in the accent then settles to ink, a connector with an arrow draws to a second element and a hand cursor drags it into place. Showing that the product connects one thing to the next ('Link your bank' → 'VAT worked out').",
    props: `label: the first element's text (2-4 words, required). to?: the second element's text the connector reaches (2-4 words). kicker?, title?, sub?, highlight? above it.`,
    example: { label: "Link your bank", to: "VAT worked out" },
    seconds: [3, 5],
  },
  {
    name: "agents",
    use: "Several helpers at work at once: real product screens floating at depth with a slight lean and a progress bar, while labelled cursors ('Agent 1', 'Agent 2') glide between them and click with a ripple. The 'it does the work for you' beat, multi-step automation, many returns at once.",
    props: `screens: 1-3 library screen or screenshot asset ids (required). agents: 1-3 cursor labels (short, e.g. "Filing agent", "Books agent"). kicker?, title?, sub?, highlight? above them.`,
    example: { screens: ["<screen-id>", "<screen-id>"], agents: ["Books agent", "Filing agent"], title: "Many returns, one afternoon" },
    seconds: [3.5, 6],
  },
  {
    name: "verbs",
    use: "Type that acts out its verb, one short phrase per beat on the music (Apple-style): 'File it.' stamps down, 'Track it.' is scanned sharp, 'Relax.' glows, 'Scrap the spreadsheets.' drops away. Fast, rhythmic, best on a dark or plain ground.",
    props: `items: [{text (1-4 words), effect?, at?, accent? (true for the accent colour)}] 2-10 beats, 0.5-1.5s each. effect: "stamp" | "scan" | "glow" | "bounce" | "select" (marquee) | "write" (pen) | "drop" (letters land, fall away) | "glitch" | "strike" (struck through) | "dissolve" (breaks into specks) | "count" (the number in the phrase rolls up) | "type" | "slide". Pick the effect that means the word. size?: "l" for long phrases.`,
    example: { items: [{ text: "Track it.", effect: "scan" }, { text: "File it.", effect: "stamp" }, { text: "Relax.", effect: "glow", accent: true }] },
    seconds: [2, 7],
  },
  {
    name: "doc",
    use: "Document scan: a receipt, invoice or bank statement spins in between two halves of a sentence, straightens, scan brackets snap round it, a scan line passes and its key fields light up, with the extracted values popping out beside it. TaxStreem reading receipts, invoices, payslips and statements.",
    props: `image?: asset id of the document (without one, a clean invoice is drawn; set rows [{label, value}], vat, total, docTitle, docFrom for it). before?, after?: the two halves of the sentence either side ("It reads", "every receipt"). fields?: [{x, y, w, h, label?}] boxes on the document in 0..1 fractions of it, lit in order. values?: [{label, value}] up to 4 extracted values that pop out as cards. title?, kicker?: when there is no sentence. Needs ~5-6s.`,
    example: { before: "It reads", after: "every invoice", values: [{ label: "Vendor", value: "Adaeze Pharmacy" }, { label: "VAT (7.5%)", value: "₦8,662.50" }, { label: "Total", value: "₦124,162.50" }] },
    seconds: [4.5, 7],
  },
  {
    name: "prop",
    use: "Real-looking everyday objects, the actual thing instead of an icon or a card: a creased till receipt, an A4 invoice or a bank statement on a desk, a spreadsheet window with cells filling in, a chat arriving on a phone, a bank's credit alert on a lock screen. Any of them can sit on the screen of a real photo of a phone or laptop, and a real screenshot the team supplies (a WhatsApp chat, an Excel sheet, a bank app) can take the drawn one's place there. Use this for every receipt, invoice, statement, spreadsheet, chat or alert in a video unless the team gave a real photo or clip of it.",
    props: `kind: "receipt" | "invoice" | "statement" | "sheet" | "chat" | "alert". kicker?, title?, sub?, highlight?: header beside (16:9) or above (9:16, 1:1); leave them out to let the object fill the frame. stamp?: word stamped on it ("Expired", "Paid", "Filed") at stampAt? seconds. seed?: number that changes the paper's creases and tilt.
  receipt: merchant, address? (string or lines), date?, ref?, items [{name, amount, qty?, each?: true when amount is per unit}] up to 12, vat?: rate (default 7.5; false for none), total?, paid? ("PAID: POS"), footer?, highlightTotal?: true. A long receipt runs off the frame and the camera travels down it.
  invoice: from {name, address?}, to {name, address?}, number?, date?, due?, items [{name, qty, rate}] up to 8, vat?: rate (default 7.5), wht?: rate deducted, total?, payment?, note?, highlightTotal?.
  statement: bank? (a made-up name, never a real bank's), holder?, account? ("•••• 4417"), period?, opening?: balance, rows [{date, desc, debit?, credit?, balance?}] up to 10.
  sheet: file? (the file name in the title bar, e.g. "VAT schedule – November (final) (2).xlsx"), columns (up to 6), rows (arrays of cell text, up to 14), fill?: column index that fills down one row at a time from fillAt? seconds, error?: {row, col, text?: "#REF!"}, markColumn?: index to tint, tabs?: sheet tab names.
  chat: name (the contact), status?, messages [{from: "them" | "me", text, time?, at?: seconds}] up to 8; their messages show typing dots first, yours get read ticks. align?: "top" stacks them under the header (when a hand in the photo covers the bottom of the screen).
  alert: from? (sender), lines (the SMS: ["Credit Alert", "Amt: ₦450,000.00", "Desc: ...", "Bal: ..."]), date?, time?, at?; or notifications [{from, lines, at?}] up to 3.
  Paper kinds: tick?: true ticks every row in turn from tickAt?, or marks [{row, at, label?}] ticks chosen rows (highlightMarked?: true also tints them).
  photo?: asset id of a real photo of a phone, laptop or monitor (ideally with a blank screen); chat, alert, sheet and screenshots are shown on its screen, found automatically (fingers over the screen stay in front). screen?: [[x, y] ×4] the screen's corners in fractions of the photo (top-left, top-right, bottom-right, bottom-left) if it isn't found. seed?: [x, y] a point on the screen to help find it. fit?: "cover" (the photo fills the frame, centred on the screen) | "frame" (the whole photo as a print over a blurred copy; automatic when filling the frame would cut the screen off). screenshot?: asset id of a real screenshot to show instead of the drawn prop (on the photo's screen, in a drawn phone, or in the window for sheet); a tall one scrolls down unless scroll: false.`,
    example: { kind: "receipt", merchant: "Mama Nkechi Provisions", address: ["14 Ojuelegba Road, Lagos"], items: [{ name: "Noodles (carton)", amount: 9800 }, { name: "Powdered milk 400g", amount: 7650 }, { name: "Sugar 1kg", amount: 2400 }], paid: "PAID: CASH", stamp: "Expired" },
    seconds: [3, 6],
  },
  {
    name: "wall",
    use: "Showcase of screens or photos: a tilted endless wall drifting diagonally (scale, 'everything in one place'), a filmstrip that steps card to card with the label above swapping (features, use cases), or a mosaic that slides in and lifts one card to fill the frame (hand-over into a product scene).",
    props: `items: [asset id or {media, label?}] 3-12 uploaded screenshots or photos. layout?: "wall" (default) | "carousel" | "mosaic". title?, kicker?, highlight?: over the wall. portraitCards?: true for phone screens. focus?: index of the mosaic card that lifts; liftAt?: seconds.`,
    example: { layout: "carousel", items: [{ media: "<asset-id>", label: "VAT" }, { media: "<asset-id>", label: "CIT" }, { media: "<asset-id>", label: "WHT" }] },
    seconds: [3, 6],
  },
  {
    name: "hero",
    use: "Device hero: the product on a phone, laptop or browser rising in with a gentle 3D lean, small UI pieces (notifications, balances, ticks, chat bubbles) floating around it at different depths, headline beside it. App launches, feature reveals.",
    props: `image?: asset id of a screenshot for the screen. device?: "phone" (default) | "laptop" | "browser". chips?: [{text, sub?, icon?}] up to 6 floating pieces (e.g. {text: "VAT filed", icon: "circle-check"}). kicker?, title?, sub?, highlight?. tilt?: "none" | "left" | "right" | "back".`,
    example: { device: "phone", image: "<asset-id>", title: "Your Taxes, On Autopilot", chips: [{ text: "VAT filed", icon: "circle-check" }, { text: "₦100,379 due", sub: "21 Nov", icon: "calendar-clock" }] },
    seconds: [3.5, 6],
  },
  {
    name: "network",
    use: "How things flow into TaxStreem and what comes out: input nodes (banks, sales channels, receipts) joined by curved lines to a glowing hub with the TaxStreem mark, light pulses travelling along the lines, then outputs lighting up (VAT worked out, books kept, return filed). Integrations, 'connect your bank', how the engine works.",
    props: `inputs: 2-5 nodes, each a string or {label, icon} (labels 1-2 words, e.g. {label: "Bank", icon: "landmark"}). outputs?: 1-3 nodes on the other side. hub?: {label?, icon?} (default: the TaxStreem mark). kicker?, title?, sub?, highlight?. period?: seconds between pulses (default 2.2). Lays out left to right in 16:9 and 1:1, top to bottom in 9:16.`,
    example: { kicker: "How it works", title: "Every Naira Finds Its Way", highlight: ["Every", "Naira"], inputs: [{ label: "Bank", icon: "landmark" }, { label: "Sales", icon: "store" }, { label: "Receipts", icon: "receipt" }], outputs: [{ label: "VAT", icon: "percent" }, { label: "Books", icon: "book-open" }] },
    seconds: [4, 7],
  },
  {
    name: "orbit",
    use: "Everything TaxStreem covers, circling it: icon nodes on one or two slow rings around a centre (the mark by default). Feature breadth, 'one place for every tax', integrations.",
    props: `items: 4-12 nodes, each a string or {label, icon}; more than 6 make a second ring. center?: {label?, icon?}. labels?: false hides node labels. speed?: ring speed (default 1). kicker?, title?, sub?, highlight? (beside the orbit in 16:9, above it otherwise).`,
    example: { title: "Every Tax, One Place", items: [{ label: "VAT", icon: "percent" }, { label: "WHT", icon: "receipt" }, { label: "CIT", icon: "building-2" }, { label: "PAYE", icon: "users" }, { label: "Books", icon: "book-open" }, { label: "Filing", icon: "file-check" }] },
    seconds: [4, 7],
  },
  {
    name: "marquee",
    use: "Rows of cards gliding past in opposite directions with soft faded edges, the headline above. Volume and breadth: the transactions TaxStreem sorts, the kinds of business it serves, the questions Martina answers. Not for testimonials (never invent quotes).",
    props: `items: 6-24 cards, each a string or {title, sub?, icon?} (titles 1-4 words). rows?: 1-5 (default 4 in 9:16, 3 otherwise). speed?: default 1. tilt?: true leans the rows back in 3D. kicker?, title?, sub?, highlight?.`,
    example: { title: "Every Transaction, Sorted", items: [{ title: "POS sale", sub: "₦12,500", icon: "store" }, { title: "Diesel", sub: "Expense", icon: "truck" }, { title: "Rent", sub: "Expense", icon: "house" }, { title: "Transfer in", sub: "Sales", icon: "banknote" }, { title: "Data bundle", sub: "Expense", icon: "wifi" }, { title: "Invoice paid", sub: "Sales", icon: "receipt" }] },
    seconds: [3.5, 6],
  },
  {
    name: "lottie",
    use: "A Lottie animation (from LottieFiles or uploaded) playing frame by frame, recoloured to the video's colours, with an optional headline. Small illustrated moments: a tick landing, a document being stamped, money moving, a calendar flipping. Use one only when it says something the product screens can't.",
    props: `lottie: the id of a Lottie asset, or "lottie:<2-5 search words>" to have the studio find a free one on LottieFiles (e.g. "lottie:success check", "lottie:invoice document"). kicker?, title?, sub?, highlight?. titlePosition?: "below" (default) | "above". size?: "s" | "m" (default) | "l". at?: seconds before it starts (default 0.15). speed?: playback speed (default 1). loop?: false plays it once and holds the last frame. recolor?: "brand" (default: the video's colours) | "none" (the animation's own colours).`,
    example: { lottie: "lottie:success check", title: "Filed. Done.", highlight: ["Done."], loop: false },
    seconds: [2.5, 4.5],
  },
  {
    name: "talk",
    use: "UGC: a presenter from the cast talking to camera, lip-synced to the video's own voiceover (the studio makes each take from the voice after the build, so the voiceover must be in that presenter's voice). Layouts: the face full frame like a selfie video, split with a product screen, or the screen full frame with the presenter in a corner window. Every talk scene carries a small AI-generated tag.",
    props: `presenter: a cast id. layout?: "full" (default) | "split" (product screen above, presenter below; beside in 16:9) | "pip" (screen fills the frame, presenter in a corner window). screen?: an image asset id (a library screen or screenshot) for split and pip. focus?: {x, y} point of the screen kept in view. hook?: a short line in creator-style boxed text near the top, in sentence case like a creator's caption (3-9 words). Only on the opening talk scene, or one key turn later; the captions carry the rest. Leave take and still alone: the studio fills them in.`,
    example: { presenter: "<cast id>", layout: "full", hook: "POV: it's the 20th and VAT isn't done" },
    seconds: [2, 9],
  },
  {
    name: "story",
    use: "Illustrated story panel: one illustration filmed like a shot in an animated short. A directed camera moves across it (establishing pull-back, push-in on a feeling, pan, rise), the air in the shot moves (dust in lamplight, Lagos rain, embers, fireflies, haze), a soft light breathes, optional cut-out layers slide at their own depth (parallax), and a short storybook line lands word by word. The building block of illustrated stories; the picture is an AI illustration made from the video's illustration bible (spec.story) or the team's own art.",
    props: `media: asset id of the illustration (an image, or a short clip), or a generate:<shot> request in a spec (required). camera?: "reveal" (starts close on focus and pulls back: the establishing shot) | "push" (slowly in on focus: tension, a realisation) | "pull" (slowly out: relief, letting go) | "pan-left" | "pan-right" (follow movement, travel through a place) | "rise" (tilt up: hope, scale) | "fall" (tilt down: weight, a drop) | "drift" (default: a slow diagonal float) | "hold" (almost still: a quiet moment), or {from: {x, y, zoom}, to: {x, y, zoom}, span?} for a move you direct (x, y: the point of the picture at the centre, 0..1; zoom 1-4; span: share of the scene the move takes, default 1). focus?: {x, y} the point of the picture that matters (the face, the phone, the open ledger), used by the camera presets. beat?: "open" | "sting" | "turn" | "after" | "end" (the story beat: sets a camera when none is given and cues the sound; "turn" gets a soft swell). air?: "dust" | "rain" | "embers" | "fireflies" | "haze" | "none" (default none); airIntensity?: 0.2-1.6. light?: {x, y (0..1 of the picture), r? (0.05-1, size), tone?: "soft" | "accent", strength?}: a breathing glow on a lamp, a window, a phone screen. layers?: up to 3 cut-outs [{media (transparent PNG asset id), depth 0..1 (1 = nearest, slides most), x, y (0..1 of the frame), w (share of the frame width), anchor?: "bottom" | "center"}]. frame?: "full" (default, edge to edge) | "letterbox" (cinema bars slide in: the big moments) | "panel" (a framed plate on the page, settling from a tilt: a storybook page; the line sits under it). chapter?: a small tracked label (a time or place: "Lagos, 11:48 pm"). line?: the storybook line, sentence case, up to about 12 words, *word* for the accent; omit when the narration carries the beat. position?: "top" (default on the picture) | "bottom" | "center"; put lines at the top when captions are on. align?: "left" | "center". lineAt?: seconds into the scene the line starts (default 0.5). size?: text scale (default 1). grade?: "warm" | "cool" | "night" | "dark" | "mono". vignette?: false or 0-1.5. grain?: 0-0.3 (default 0.07).`,
    example: { media: "<asset-id>", beat: "open", camera: "reveal", focus: { x: 0.42, y: 0.46 }, air: "dust", light: { x: 0.36, y: 0.3, r: 0.4 }, chapter: "Yaba, 11:48 pm", line: "Bisi's shop was closed. Her *books* were not." },
    seconds: [2.5, 8],
  },
  {
    name: "custom",
    use: "Escape hatch for a visual no template covers (a bespoke diagram, a tax-form illustration, a map). Prefer templates; use custom for at most one or two scenes.",
    props: `code: the BODY of a JavaScript function that receives one argument "api" and draws ONE frame. api = {ctx (2D canvas context), t (seconds into the scene), d (scene duration), W, H, u (1 unit = 1px at 1080 on the short side; size everything in u), stage {safe:{x,y,w,h}, portrait, landscape, square}, palette {fg, muted, accent, highlight, card, cardFg, cardMuted, iconTile, iconFg, pillFill, pillFg}, theme, props, brand (colour hexes), lib {clamp, lerp, ease.{outCubic,outExpo,inOutCubic,smooth}, spring(t, settle, bounce), sp(t, settle, bounce) (spring with the look's feel), tween(t, start, dur, fn), remap}, look (the active style: fonts, motion), colors {primary, secondary, tertiary, ink, paper}, drawMedia(assetId, x, y, w, h, {fit?: "cover"|"contain", zoom? (1 = fitted, 1.2 = 20% closer), focusX?, focusY? (0..1 point kept in view), radius?, at? (seconds into a clip), motion?: "in"|"out"|"left"|"right"|"up"|"down", k? (0..1 progress of that motion)}) draws an uploaded picture or clip frame cropped into a box (the easy, safe way to show the team's pictures; animate x, y, w, h, zoom and k with lib.spring/tween), media(assetId, seconds) returns {source, width, height} for an image or video frame (draw its .source) or null while loading, mediaInfo(assetId) gives {width, height, duration, video}, draw {text(ctx,s,x,y,size,weight,color,align,tracking,role "display"|"head"|"body"|"mono"), layoutText, drawLayout, card(ctx,x,y,w,h,r,fill,u,{border}), pill(ctx,x,y,h,label,fill,fg,{align}), icon(ctx,name,x,y,size,color,progress), logo(ctx,x,y,h,variant), mark(ctx,x,y,h,color,alpha), rrect, kicker(ctx,s,x,y,size,color,ruleColor,progress)}, image(assetId)}. The background is already drawn. Everything must be a pure function of t: no Math.random, no Date, no timers, no state between calls. Respect stage.safe and all three aspect ratios.`,
    example: { code: "const {ctx,t,W,H,u,lib,draw,palette}=api; const p=lib.spring(t-0.2,0.8); ctx.globalAlpha=p; draw.text(ctx,'Hello',W/2,H/2+(1-p)*40*u,120*u,500,palette.fg,'center');" },
    seconds: [2, 6],
  },
];

export const ICON_NAMES = [
  "check", "circle-check", "x", "circle-x", "file-text", "receipt", "shield-check", "clock", "calendar", "calendar-clock",
  "chart-column", "trending-up", "trending-down", "wallet", "landmark", "zap", "sparkles", "users", "building-2", "calculator",
  "triangle-alert", "arrow-right", "chevron-right", "bell", "lock", "refresh-cw", "upload", "download", "search", "briefcase",
  "percent", "banknote", "credit-card", "smartphone", "globe", "mail", "file-check", "files", "scan-line", "bot",
  "link", "store", "package", "truck", "hand-coins", "piggy-bank", "scale", "gavel", "badge-check", "timer",
  "layout-dashboard", "list-checks", "message-circle", "send", "star", "heart", "rocket", "target", "eye", "settings",
  "play", "circle-play", "image", "film", "video", "camera", "mic", "music", "headphones", "arrow-up",
  "arrow-down", "arrow-up-right", "chevron-down", "minus", "plus", "ellipsis", "paperclip", "languages", "moon", "sun",
  "cloud", "wifi", "user", "user-check", "house", "map-pin", "phone", "chart-pie", "chart-line", "coins",
  "circle-dollar-sign", "badge-percent", "receipt-text", "file-spreadsheet", "fingerprint", "scan-face", "key-round", "shield", "qr-code", "shopping-cart",
  "gift", "award", "trophy", "flag", "book-open", "graduation-cap", "lightbulb", "megaphone", "hourglass", "inbox",
  "folder", "folder-open", "pen-line", "stamp", "factory", "handshake", "circle-alert", "info", "circle-help", "thumbs-up",
  "smile", "message-square", "layers", "layout-grid", "sliders-horizontal", "toggle-right", "repeat", "external-link", "share-2", "cpu",
  "database", "code", "terminal", "webhook", "mouse-pointer-click", "wand-sparkles", "brain-circuit",
];

export const TRANSITIONS = ["cut", "fade", "push", "slide-up", "wipe", "zoom", "star", "mark", "stack", "blob", "whip", "through", "ink", "dissolve", "blur", "caret"] as const;

/** Scene-level props any template accepts, documented once for the prompt. */
export const SCENE_FX = `Any scene's props may also carry these (use sparingly; restraint is what makes them look designed):
- backdrop: an animated ground behind the scene, drawn in the video's colours. "${["aurora", "beams", "meteors", "spotlight", "lamp", "grid-glow", "dots", "ripple", "stars", "pixels", "code"].join('" | "')}". aurora: slow ribbons of light from a corner (calm openers, mission lines). beams: thin curves with light running along them (data, connections). meteors: a few streaks falling diagonally (launch energy). spotlight: a soft cone of light onto the headline. lamp: a bright line with a glow spilling down (reveals, the product name). grid-glow: a faint grid with a glow passing over it (technical, developer, numbers). dots: a dot field breathing outwards (quiet texture). ripple: rings spreading from the centre (a single thing happening, a hub). stars: a slow field of tiny points (night, ambition). pixels: drifting dot-matrix specks (the Soft Launch texture, on any look). code: out-of-focus lines of code scrolling behind the words (safeguards, security, developer). backdropAt?: [x, y] fractions for where its light sits. backdropIntensity?: 0.3-1.5 (default 1). Text and cards sit on top, so keep it behind short text; one or two scenes per video, never every scene.
- textFx: how the highlighted words behave (needs highlight or emphasis words). "shimmer": a band of light runs through them once. "scramble": they resolve from scrambled letters (tech, AI, Atlas). "marker": a highlighter stroke sweeps behind them. "underline": a hand-drawn line draws under them. "gradient": they fill with the palette's gradient. One textFx per scene, two or three scenes per video at most.
- overlay: {lottie, x?, y?, w?, at?, speed?, loop?, hold?, recolor?, front?} a Lottie added to the scene, e.g. confetti when a return is filed or a tick beside a total. lottie is an asset id or "lottie:<search words>"; x, y are the centre and w the width as fractions of the frame (default 0.5, 0.5, 0.4); at is seconds into the scene; it plays once and holds its last frame (a tick stays ticked); hold: false fades it away once played (confetti, bursts, sparkles); loop: true repeats it. It sits behind the scene's words and cards; front: true puts it on top (only where it can't cover text).`;
