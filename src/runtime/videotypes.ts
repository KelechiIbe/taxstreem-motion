// What the team can ask the studio to make: kinds of video, who they're for and which product they show. Each kind
// sets sensible defaults (length, formats, template, voice, music) that Claude's plan starts from and may change
// with a reason. The audiences' pains, proof and objections live in the knowledge base (internal), not here.
import type { Format, StoryBible } from "./types";

export type VideoTypeId =
  | "product-demo"
  | "walkthrough"
  | "feature"
  | "explainer"
  | "launch"
  | "obituary"
  | "versus"
  | "deadline"
  | "brand"
  | "developer"
  | "ugc"
  | "story";

export interface VideoType {
  id: VideoTypeId;
  label: string;
  /** One line on the card. */
  blurb: string;
  seconds: [number, number];
  format: Format;
  /** The template for each format. */
  blueprint: Record<Format, string>;
  voice: "yes" | "optional" | "no";
  music: string;
  /** Beat by beat, for the plan and the script. */
  structure: string;
  /** What makes this kind work, and what it must never do. */
  rules: string;
  campaign?: boolean;
}

export const VIDEO_TYPES: VideoType[] = [
  {
    id: "product-demo",
    label: "Product demo",
    blurb: "The product doing one real job end to end, on real screens.",
    seconds: [30, 45],
    format: "16:9",
    blueprint: { "16:9": "product-story", "9:16": "product-walkthrough", "1:1": "product-story" },
    voice: "optional",
    music: "Calm modern electronic, 100-115 BPM",
    structure: "Hook on the pain (one line) · the product opens on its home or the screen that matters (assemble) · 1-2 flows that do the job, each step causing a visible change · the result on screen (a figure rolling up, a return ready, a confirmation) · the one line again · call to action.",
    rules: "Every product beat is a flow on library screens. Show where the automation stops (the owner approves). No invented results or customers.",
  },
  {
    id: "walkthrough",
    label: "Walkthrough or how-to",
    blurb: "Step by step through one task, so a customer can do it too.",
    seconds: [20, 45],
    format: "9:16",
    blueprint: { "9:16": "product-walkthrough", "16:9": "product-walkthrough", "1:1": "product-walkthrough" },
    voice: "yes",
    music: "Light, unobtrusive, 95-110 BPM, low under the voice",
    structure: "What you'll do in one line · the task as one flow (or two), in the order the customer does it, a caption per step · the result · where to find it in the app.",
    rules: "Real order of real screens; the captions are the steps. One task per video. Phone screens for 9:16.",
  },
  {
    id: "feature",
    label: "Feature spotlight",
    blurb: "One feature, one pain it removes, one proof. Short and sharp.",
    seconds: [15, 30],
    format: "9:16",
    blueprint: { "9:16": "product-walkthrough", "16:9": "fintech-flow", "1:1": "product-walkthrough" },
    voice: "optional",
    music: "Bright, 110-120 BPM",
    structure: "The pain in under 3s · the feature on screen as a flow (2-4 steps) · the proof line from the claims list · call to action.",
    rules: "The feature must be Live in the claims list. Lead with the audience's own pain, in their words.",
  },
  {
    id: "explainer",
    label: "Explainer",
    blurb: "Explain a rule, a change in the law or an idea, then show TaxStreem handling it.",
    seconds: [30, 60],
    format: "16:9",
    blueprint: { "16:9": "product-story", "9:16": "verb-reel", "1:1": "product-story" },
    voice: "yes",
    music: "Calm, 90-105 BPM",
    structure: "The question people ask · the rule in plain words over 2-4 kinetic beats (sentence, stat, steps) · what it means for this audience · TaxStreem doing it on screen (one flow) · call to action.",
    rules: "Any sentence that states what the law requires goes in the plan's needs for Kelechi to sign off. Penalty figures only with the section cited. Real dates only.",
  },
  {
    id: "launch",
    label: "Product launch",
    blurb: "Announce something new: a feature, a state, a product. Premium and confident.",
    seconds: [30, 45],
    format: "16:9",
    blueprint: { "16:9": "dark-launch", "9:16": "app-launch", "1:1": "dark-launch" },
    voice: "optional",
    music: "Cinematic electronic with a build and a drop, 110-125 BPM",
    structure: "Tease (dark, one line) · the reveal on real screens · what it does (2-3 flows or a wall of screens) · the line · when and where (availability) · call to action.",
    rules: "Only launch what is Live. Anything still coming is announced with its month and never shown working.",
  },
  {
    id: "obituary",
    label: "Manual Has Expired: obituary",
    blurb: "Bury a manual habit with the campaign's obituary poster. Funny, shareable, premium.",
    seconds: [10, 20],
    format: "9:16",
    blueprint: { "9:16": "obituary", "16:9": "obituary", "1:1": "obituary" },
    voice: "no",
    music: "A solemn organ or brass sting that turns bright, 70 then 110 BPM",
    structure: "The obituary poster for one habit (the paper ledger, the receipts box, the Excel VAT schedule, the trip to the tax office, the WhatsApp chase for a credit note) with its dates and a one-line epitaph · the EXPIRED stamp · what replaced it (one quick flow on the screen that does that job) · Manual has expired. TaxStreem files it.",
    rules: "Mock the habit, never a person, an accountant or a revenue service. The line \"Manual has expired.\" appears word for word, with the sign-off \"TaxStreem files it.\" and #ManualHasExpired in the caption.",
    campaign: true,
  },
  {
    id: "versus",
    label: "Manual vs TaxStreem",
    blurb: "Split screen: the same month done by hand and in TaxStreem.",
    seconds: [30, 45],
    format: "9:16",
    blueprint: { "9:16": "manual-vs", "16:9": "manual-vs", "1:1": "manual-vs" },
    voice: "optional",
    music: "Tense ticking that resolves, 100-115 BPM",
    structure: "Two sides labelled Manual and TaxStreem · the manual side struggles (paper, spreadsheets, bank alerts, a queue) while the TaxStreem side runs the same task on real screens · the TaxStreem side finishes with the owner approving · Manual has expired.",
    rules: "Timings shown must be real recordings the team supplies; otherwise show no times. The enemy is the method, never the person doing it.",
    campaign: true,
  },
  {
    id: "deadline",
    label: "Deadline reminder",
    blurb: "A real tax date, what's due, and how TaxStreem gets it ready.",
    seconds: [12, 25],
    format: "9:16",
    blueprint: { "9:16": "deadline", "16:9": "deadline", "1:1": "deadline" },
    voice: "optional",
    music: "Steady pulse, 100-110 BPM",
    structure: "The date (a real deadline) · what is due and who it's for · TaxStreem getting it ready on screen (one flow) · call to action.",
    rules: "Only real deadlines: VAT and WHT on the 21st, PAYE on the 10th, personal returns on 31 March 2027, company returns for December year ends on 30 June 2027. No invented urgency, no penalty figures without the section.",
    campaign: true,
  },
  {
    id: "brand",
    label: "Brand or culture film",
    blurb: "People, places and the new era: Manual has expired, at full scale.",
    seconds: [20, 45],
    format: "16:9",
    blueprint: { "16:9": "brand-film", "9:16": "hype-montage", "1:1": "brand-film" },
    voice: "optional",
    music: "Afrobeats-leaning or cinematic, 100-120 BPM",
    structure: "People and places (photos or clips) · the turn (the old way expires) · one product moment on real screens · the line · logo and call to action.",
    rules: "Real-looking Nigerian scenes from stock; no actor presented as a customer. The product moment is still a real screen.",
    campaign: true,
  },
  {
    id: "developer",
    label: "Developer demo",
    blurb: "The tax engines as an API: a call, a response, the result. For builders.",
    seconds: [20, 40],
    format: "16:9",
    blueprint: { "16:9": "fintech-flow", "9:16": "verb-reel", "1:1": "fintech-flow" },
    voice: "optional",
    music: "Minimal electronic, 110-120 BPM",
    structure: "\"Nigerian tax is an API call now\" · a request typed in a terminal or code window (ui terminal) · the JSON answer · what the builder ships · call to action (get a key).",
    rules: "Mix Developer Portal screens from the library with code, terminal and API-response visuals. The calls and amounts on those screens are invented: never read them out as TaxStreem's own. Only claim what the claims list says the API does today.",
  },
  {
    id: "ugc",
    label: "UGC presenter video",
    blurb: "A presenter from the cast talks to camera, creator-style, and cuts to the product.",
    seconds: [20, 45],
    format: "9:16",
    blueprint: { "9:16": "creator-talk", "16:9": "creator-talk", "1:1": "creator-talk" },
    voice: "yes",
    music: "Light creator-style bed, 95-110 BPM, low under the voice (or none)",
    structure: "Hook to camera (talk, full, with a boxed hook line) · the problem in the presenter's words (talk) · the product doing it on phone screens while the voice carries on (flow), or the presenter beside the screen (talk, split or pip) · back to the presenter with the result in one line (talk) · call to action said to camera, then the cta card.",
    rules: "Pick one presenter from the cast; the voiceover is in their voice and every talk scene uses them. AI-made presenters speak for TaxStreem or act out an obviously staged scene, never as a customer (no first-person results, savings or praise). A real person speaks only as who they are. Short spoken lines, captions on in the bold style, a talk scene at most 9s before cutting away. Every talk scene keeps its AI-generated tag.",
  },
  {
    id: "story",
    label: "Illustrated story",
    blurb: "A short animated story about a Nigerian business owner: written, directed and illustrated from a simple brief.",
    seconds: [45, 75],
    format: "9:16",
    blueprint: { "9:16": "illustrated-story", "16:9": "illustrated-story", "1:1": "illustrated-story" },
    voice: "yes",
    music: "Cinematic and warm, Afro-soul leaning, 80-95 BPM, thinning at the low point and lifting at the turn",
    structure: "Ordinary world (meet the hero by name, one human detail) · the sting (the problem in human terms) · the low point · the turn (the hero meets the guide) · the guide at work on real screens · transformation (the opening place, changed) · a last line that calls back the opening · call to action.",
    rules: "A real story arc with one hero the viewer cares about; TaxStreem is the guide, never the hero. Every illustration comes from the plan's illustration bible (one art style, the same characters), with no readable text, logos or real people; the product beat is real library screens. Narration-led, Nigerian English, warm and specific. No invented results, customers, savings or penalties: the story is clearly a story, and the hero never quotes figures as fact.",
  },
];

export const VIDEO_TYPE_BY_ID = new Map(VIDEO_TYPES.map((t) => [t.id, t] as const));

export interface Audience {
  id: string;
  label: string;
  /** The product this audience uses. */
  product: string;
}

/** The nine ICPs, in the order of attack, plus the campaign's everyone. Details are in the knowledge base. */
export const AUDIENCES: Audience[] = [
  { id: "practices", label: "Accounting, tax and audit practices", product: "partner" },
  { id: "annual-return", label: "Small businesses that only need the annual return", product: "business" },
  { id: "partners", label: "Distribution partners (payments, banks, lenders, SME platforms)", product: "business" },
  { id: "aggregators", label: "Multi-business operators and aggregators", product: "business" },
  { id: "service", label: "Lagos service companies with monthly VAT and WHT", product: "business" },
  { id: "retail", label: "Lagos retail, wholesale and pharmacy", product: "business" },
  { id: "creators", label: "Freelancers and creators in Lagos", product: "personal" },
  { id: "software", label: "Software that computes tax but doesn't file (developers)", product: "api" },
  { id: "enterprise", label: "Enterprises and large taxpayers (from January 2027)", product: "business" },
  { id: "everyone", label: "Everyone (Manual Has Expired campaign)", product: "all" },
];

export const AUDIENCE_BY_ID = new Map(AUDIENCES.map((a) => [a.id, a] as const));

export const PRODUCTS: { id: string; label: string; screens: boolean }[] = [
  { id: "business", label: "TaxStreem Business", screens: true },
  { id: "partner", label: "Partner Portal", screens: true },
  { id: "personal", label: "TaxStreem Personal", screens: true },
  { id: "api", label: "API and developer portal", screens: true },
  { id: "all", label: "TaxStreem as a whole", screens: true },
];

export const PLATFORMS = ["Instagram and TikTok", "LinkedIn", "X", "YouTube", "WhatsApp status", "Website"];

/** What the team asked for, kept on the project. */
export interface Brief {
  type?: VideoTypeId;
  audience?: string;
  product?: string;
  platform?: string;
  goal?: string;
  /** Produce on its own once the plan is approved. */
  autopilot?: boolean;
  /** UGC: the cast member who presents. */
  presenter?: string;
  /** The ElevenLabs voice for the voiceover, by name or voice id. */
  voice?: string;
}

/** A video kind in the words Claude reads. */
export function typeGuide(t: VideoType, format: Format): string {
  return [
    `Video type: ${t.label}${t.campaign ? " (Manual Has Expired campaign)" : ""}. ${t.blurb}`,
    `Length ${t.seconds[0]}-${t.seconds[1]}s. Template for ${format}: ${t.blueprint[format]}. Voiceover: ${t.voice}. Music: ${t.music}.`,
    `Structure: ${t.structure}`,
    `Rules: ${t.rules}`,
  ].join("\n");
}

/** The menu of kinds, for a plan that has none picked. */
export function typeMenu(): string {
  return VIDEO_TYPES.map((t) => `- ${t.id}: ${t.label}. ${t.blurb} (${t.seconds[0]}-${t.seconds[1]}s, ${t.format}, template ${t.blueprint[t.format]})`).join("\n");
}

// ---------------------------------------------------------------- the production plan

export interface PlanBeat {
  label: string;
  seconds: number;
  says: string;
  shows: string;
  /** Library keys (product/device/slug, --state, #full). */
  screens?: string[];
}

export interface PlanMedia {
  kind: "photo" | "video" | "music" | "sfx";
  for?: string;
  brief: string;
  query?: string;
  source: "pexels" | "envato" | "elevenlabs" | "library" | "team";
  seconds?: number;
}

export interface Plan {
  title: string;
  type: VideoTypeId;
  audience: string;
  product: string;
  platform?: string;
  format: Format;
  alsoFormats?: Format[];
  seconds: number;
  blueprint: string;
  look: string;
  why?: string;
  goal?: string;
  message: string;
  hook: string;
  cta: string;
  claims: { claim: string; status: "live" | "coming"; basis?: string }[];
  objection?: string;
  beats: PlanBeat[];
  media: PlanMedia[];
  /** name: the ElevenLabs voice the brief names (its name or voice id); empty means the studio default. */
  voice: { use: boolean; direction?: string; name?: string };
  music: { brief?: string; bpm?: number; source: "elevenlabs" | "envato" | "team" | "none" };
  checks: { check: string; ok: boolean; note?: string }[];
  needs?: string[];
  /** UGC: the cast member who presents (their voice is the voiceover). */
  presenter?: string;
  /** Illustrated stories: the art style and recurring characters every illustration is drawn from. */
  story?: StoryBible;
  /** Set by the studio. */
  revision?: number;
  approvedAt?: string;
  approvedBy?: string;
}
