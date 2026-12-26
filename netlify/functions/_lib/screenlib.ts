// Changes to the product screens library from outside the studio's Import library: what a request to add or
// update one screen holds. Shared by the connector's tools (mcptools.ts) and the function that stores the
// screen (motion-screen.mts), which checks every request again because anyone on the team can call it.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { LIBRARY_DIR, SCREEN_KEY } from "../../../src/runtime/screens";

/** Where files uploaded for the library wait until motion-screen stores them. */
export const SCREEN_INCOMING = `${LIBRARY_DIR}/_incoming/`;

const frac = z.number().min(0).max(1);

export const ElementSchema = z.object({
  label: z.string().min(1).max(200).describe("The words on the part, as shown (a button's label, a heading, a field's name)."),
  kind: z.string().min(1).max(30).describe("heading, button, tab, chart, panel, input, row, link or navigation."),
  box: z.object({ x: frac, y: frac, w: frac, h: frac }).describe("Where it sits, in fractions of the picture from its top-left corner."),
});

export const SourceSchema = z
  .object({
    url: z.string().url().optional().describe("An https link to the picture (PNG, JPEG or WebP)."),
    uploaded_path: z.string().optional().describe("The path get_screen_upload_link returned, after the picture was uploaded there."),
  })
  .refine((s) => !!s.url !== !!s.uploaded_path, "Give either url or uploaded_path for the picture.");

export const FullPageSchema = z.object({
  image: SourceSchema.optional().describe("The tall picture of the whole scrolling page."),
  elements: z.array(ElementSchema).max(400).optional().describe("Its parts, in fractions of the full-page picture."),
});

/** The facts of a screen a request can set. Every one is optional on an update, where what's left out stays as it is. */
export const FieldsSchema = {
  product: z.string().min(1).max(80).optional().describe("The product's name as the library shows it, e.g. 'TaxStreem Business'. Defaults to the name the product's other screens use."),
  module: z.string().min(1).max(80).optional().describe("The part of the product, e.g. 'VAT', 'Invoices', 'Payroll'."),
  screen: z.string().min(1).max(120).optional().describe("The screen's name, e.g. 'VAT returns'."),
  state: z.string().max(120).optional().describe("A state of the screen, e.g. 'Filing confirmed', 'Empty'. An empty string clears it."),
  caption: z.string().min(1).max(600).optional().describe("One or two sentences on what the screen shows; search and the planner read it."),
  tags: z.array(z.string().min(1).max(40)).max(30).optional().describe("Search words, e.g. ['vat', 'returns', 'filing']."),
  url: z.string().max(400).optional().describe("The screen's address in the product, e.g. 'https://app.taxstreem.com/vat'."),
  business: z.string().max(120).optional().describe("The demo business shown on the screen."),
  visible_text: z.string().max(20000).optional().describe("The text on the screen, for search and for Claude."),
};

export const ScreenSaveSchema = z.object({
  mode: z.enum(["add", "update"]),
  key: z.string().regex(SCREEN_KEY, "A key is product/device/name in lower case, e.g. business/iphone/vat-returns."),
  ...FieldsSchema,
  elements: z.array(ElementSchema).max(400).optional(),
  image: SourceSchema.optional(),
  full_page: FullPageSchema.optional(),
});

export type ScreenSave = z.infer<typeof ScreenSaveSchema>;
export type ScreenSaveResult = {
  added: boolean;
  id: string;
  key: string;
  name: string;
  width: number;
  height: number;
  elements: number;
  full?: { width: number; height: number; elements: number };
  /** Videos that show this screen (titles), when its picture or parts changed. */
  usedBy: string[];
  notes: string[];
};

/** Titles of the videos (not archived) whose current build, script or plan uses a library screen, by asset id or key. */
export async function videosShowing(db: SupabaseClient, assetId: string, key: string): Promise<string[]> {
  const { data } = await db.from("motion_projects").select("title, spec, script, plan").or("archived.is.null,archived.eq.false").order("updated_at", { ascending: false }).limit(300);
  return (data ?? [])
    .filter((p: any) => {
      const s = JSON.stringify([p.spec, p.script, p.plan]);
      return s.includes(assetId) || s.includes(`"${key}"`);
    })
    .map((p: any) => p.title);
}
