// The illustration bible of an illustrated story (see StoryBible in types.ts). Image models draw each picture on its
// own, so a story only looks drawn by one hand when every prompt carries the same style and the same description of
// each character and place. This file tidies a bible and writes it into a picture's prompt. Pure: no I/O.
import type { StoryBible } from "./types";

/** The story template's choices (story.ts draws them; validate.ts checks them). */
export const STORY_CAMERAS = ["reveal", "push", "pull", "pan-left", "pan-right", "rise", "fall", "drift", "hold"] as const;
export const STORY_AIR = ["dust", "rain", "embers", "fireflies", "haze", "none"] as const;
export const STORY_BEATS = ["open", "sting", "turn", "after", "end"] as const;

const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** The casting rule for every person the studio draws or generates. */
export const CASTING = "Every person shown is Black, with Nigerian features, clothes and settings.";

/** A clean bible, or undefined when there's no style to keep. */
export function cleanBible(raw: unknown): StoryBible | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const style = clip(r.style, 600);
  if (!style) return undefined;
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .map((x: any) => ({ name: clip(x?.name, 40), look: clip(x?.look, 320) }))
      .filter((x) => x.name && x.look)
      .slice(0, 6);
  const characters = list(r.characters);
  const places = list(r.places);
  return { style, ...(characters.length ? { characters } : {}), ...(places.length ? { places } : {}) };
}

const mentions = (prompt: string, name: string) => {
  const first = name.split(/\s+/)[0];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b(${esc(name)}|${esc(first)})\\b`, "i").test(prompt);
};

/**
 * A picture's prompt with the bible written into it: the shot first (what the model weighs most), then the look of
 * each character and place the shot names, then the style, the casting rule and no readable text.
 */
export function storyPrompt(prompt: string, bible: StoryBible | undefined): string {
  const shot = prompt.trim();
  if (!bible) return `${shot}. ${CASTING}`;
  const end = (v: string) => v.replace(/[.\s]+$/, "") + ".";
  const who = (bible.characters ?? []).filter((c) => mentions(shot, c.name)).map((c) => `${c.name}: ${end(c.look)}`);
  const where = (bible.places ?? []).filter((c) => mentions(shot, c.name)).map((c) => `${c.name}: ${end(c.look)}`);
  return [
    end(shot),
    who.length ? `Characters (keep exactly this look): ${who.join(" ")}` : "",
    where.length ? `Places: ${where.join(" ")}` : "",
    `Art style for the whole story, identical in every picture: ${end(bible.style)}`,
    CASTING,
    "An illustration, not a photograph. No readable text, letters, numbers, logos or signs anywhere.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1900);
}
