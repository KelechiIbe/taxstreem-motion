// LottieFiles in the studio: search the free library, and import an animation onto a video.
import { body, handle, HttpError, json } from "./_lib/http";
import { requireUser } from "./_lib/db";
import { importLottie, lottieSearch, type LottieItem } from "./_lib/lottie";

export default handle(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "POST only");
  const me = await requireUser(req);
  const b = await body<{ action?: "search" | "import"; query?: string; after?: string | null; item?: LottieItem; projectId?: string | null }>(req);
  if (b.action === "import") {
    if (!b.item?.json) throw new HttpError(400, "Pick an animation.");
    if (b.projectId) {
      const { data } = await me.db.from("motion_projects").select("id").eq("id", b.projectId).maybeSingle();
      if (!data) throw new HttpError(404, "Video not found");
    }
    return json(await importLottie(me.db, b.item, b.projectId ?? null));
  }
  return json(await lottieSearch(String(b.query ?? ""), 24, b.after ?? null));
});
