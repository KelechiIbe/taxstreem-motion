// Names of the effects in fx.ts, kept apart so the spec checker (also used on the server) needs no drawing code.
export const BACKDROPS = ["aurora", "beams", "meteors", "spotlight", "lamp", "grid-glow", "dots", "ripple", "stars", "pixels", "code"] as const;
export type Backdrop = (typeof BACKDROPS)[number];
export const TEXT_FX = ["shimmer", "scramble", "marker", "underline", "gradient"] as const;
export type TextFx = (typeof TEXT_FX)[number];
