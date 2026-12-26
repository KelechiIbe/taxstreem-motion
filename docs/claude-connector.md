# The TaxStreem Motion connector

The studio is also a remote MCP server, so a team member's own Claude (Claude Duet, claude.ai, the Claude apps, Claude Code) can run it: plan a video from a brief, show the plan, start production when the person approves, follow it, and fetch the Envato media the video asks for. Everything it does goes through the same row-level security as the studio, as the team member who connected.

## Connecting

1. In Claude, open **Settings → Connectors → Add custom connector**. Name it TaxStreem Motion and give it the address `https://<the studio's address>/mcp` (Settings in the studio shows it with a Copy button).
2. Press **Connect**. A TaxStreem page opens: sign in with the studio email and password and press **Sign in and allow**. Only people on the studio team (a `profiles` row in The Bridge) can connect.
3. Add **Envato**'s own connector as a custom connector (Settings → Connectors → Add custom connector) named Envato, with the URL `https://app.envato.com/api/public/v1/mcp`, and sign in to Envato. (The older `https://mcp.envato.com/mcp` only searches.) Envato only lets its listed assistants (Claude among them) license and download, which is why the Envato steps run in Claude and not in the studio.
4. For Claude Duet: the connectors on the Claude account are available to Duet, so nothing else is needed. Ask it, for example, "Plan a 30-second walkthrough for Lagos pharmacies on filing VAT, and once I approve, produce it and get the music from Envato."

Claude Code: `claude mcp add --transport http taxstreem-motion https://<studio>/mcp`, then `/mcp` to sign in.

## What Claude can do

| Tool | What it does |
| --- | --- |
| `studio_guide` | The kinds of video, audiences, products, platforms, formats, templates and looks, and the workflow. |
| `list_videos` | Recent videos with their stage and link. |
| `find_screens` | Searches the product screens library and gives each screen's key. |
| `get_screen` | One library screen in full: its facts, parts with their boxes, text, full page and the videos that show it. |
| `add_screen` | Adds a new screen to the library from an https link or an uploaded file, with its caption, tags, parts and full page. |
| `update_screen` | Changes a library screen's facts, parts, picture or full page; what's left out stays as it is. |
| `get_screen_upload_link` | A one-time upload link for a screenshot Claude has as a file, for `add_screen` or `update_screen`. |
| `list_cast` | The presenters for UGC videos, each with their voice and the videos planned with them (`include_retired` adds those taken out). |
| `add_presenter` | Adds a presenter (AI-made, or a real person with their consent) with a portrait, a voice and an optional character sheet, as the Cast window does. |
| `update_presenter` | Changes a presenter's name, role, style, voice, portrait or character sheet, or takes them out of the cast or brings them back. |
| `get_cast_upload_link` | A one-time upload link for a presenter's portrait or character sheet, for `add_presenter` or `update_presenter`. |
| `add_voice` | Adds a voice from ElevenLabs' Voice Library to the studio's ElevenLabs account, so voiceovers and presenters can use it. |
| `plan_video` | Creates a video from a brief and starts the plan (about a minute). |
| `revise_plan` | Changes the plan in the person's words; a revised plan needs approving again. |
| `get_video` | The plan, script, latest version, the task running now, Envato items still needed and the link. |
| `approve_plan` | Approves the plan for the person who said yes, then produces on its own (script, voiceover, music, build) or stops after the script. |
| `approve_script` | Approves the script and builds the video. |
| `build_video` | Changes the video from notes, or rebuilds from the script after media were added. |
| `media_needs` | The Envato items the plan or script asks for that aren't in yet, with the Envato project name to license them to. |
| `add_media` | Adds a licensed file from a download link (ZIPs are fine) with its licence certificate. |
| `get_upload_link` | A one-time upload link for a file Claude has rather than a link. |

It can't delete videos or library screens, change Settings or export: deleting stays with producers and admins in the studio, and MP4 export runs in a browser (open the link, press Export).

## The Envato hand-off

`media_needs` lists each request with an id (for example `envato:music:calm corporate 104 bpm`) and the Envato project to license to (`TaxStreem Motion · <video title>`), which is how the Elements licence ties each download to one project. Claude searches with Envato's connector, picks what fits the plan, licenses and downloads it, and passes the download link, the licence certificate link, the item's page and the request id to `add_media` straight away, because Envato's links expire after about an hour.

`add_media` runs in the background (`motion-ingest`): it downloads the file (up to 700 MB), picks the full-length MP3 out of a music ZIP (or the clip or picture out of other ZIPs), converts clips to a 1080p H.264 MP4 under the 48 MB storage limit with a poster frame, pictures to a JPEG with a preview, and music and sounds to MP3. The licence certificate is stored beside the file (`meta.licence`), the script's request is replaced by the new file, and a note appears in the video's chat. Music gets its tempo and beats the next time someone opens the video. Then `build_video` without notes rebuilds from the script with everything in.

## Changing the screen library

`add_screen` and `update_screen` call `motion-screen`, which stores a screen the way Import library does, through the same builders (`screenMetaFor`, `screenLabelsFile`, `screenRow` in `src/runtime/screens.ts`): the picture as `media/motion/library/screens/<key>.png` (JPEG and WebP are converted with ffmpeg), a JPEG preview of at most 1568 px on white, the labels file with the parts and text, the full page when given, and the `motion_assets` row with `project_id` null and `meta.library` "screens". A key is `product/device/name` (for example `business/iphone/payroll-run`); adding a key that's there is refused, so a replacement is always a deliberate `update_screen`. An update keeps what it isn't given, replaces the picture in place (so videos that show the screen pick it up at their next render, and the tool names them), and warns when a new picture keeps the old parts. Files uploaded with `get_screen_upload_link` wait under `media/motion/library/screens/_incoming/` and are removed once stored. There is no tool to remove a screen: videos refer to screens by asset id, so removing one could break a video.

## Changing the cast

`add_presenter` and `update_presenter` call `motion-cast` (actions `save` and `update`), the same function as the Cast window, as the signed-in team member. Pictures are uploaded with `get_cast_upload_link` to `media/motion/library/cast/uploads/` and moved into `media/motion/library/cast/` when saved: the portrait (what Creatify Aurora animates; 9:16, facing the camera) becomes the presenter's `portrait`, and a character sheet becomes a team-library image with `meta` `{ library: "cast", cast: <presenter id>, view: "sheet" }`, shown on the presenter's card. Voices are matched by name or id against the same list as the studio's voice picker (`motion-voices`). A real person needs a consent statement. Taking a presenter out sets `active` false, like the Cast window's Remove: videos keep their takes, and the row can be brought back.

## Adding voices

Voiceovers, presenters and the studio's voice picker use the voices in the team's ElevenLabs account (`motion-voices` lists them, every page). ElevenLabs only speaks a shared Voice Library voice through the API once it is in the account, so `add_voice` adds one: `motion-voices` with `{ action: "add", id, name }` (`addLibraryVoice` in `netlify/functions/_lib/audiogen.ts`) finds the voice in `/v1/shared-voices` (by name, then by id, matching the voice id exactly), and adds it with `/v1/voices/add/{owner}/{voice id}` under its library name. A voice already in the account is left alone. A library voice id given to `plan_video`, `add_presenter` or `update_presenter` (or named by a plan) is added the same way the first time it's picked. Adding is free on ElevenLabs but uses one of the plan's custom voice slots; when they run out, ElevenLabs refuses and the tool says so.

## How sign-in works

There is no table of connector clients or tokens. `netlify/functions/mcp-oauth.mts` serves the OAuth metadata (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), dynamic client registration (`/oauth/register`), the sign-in page (`/oauth/authorize`) and the token endpoint (`/oauth/token`). Client ids, codes and tokens are sealed with AES-256-GCM under a key derived from `APP_SECRET` (`netlify/functions/_lib/oauth.ts`). Signing in makes a Supabase session of its own for the connector; the access token wraps that session's access token and the refresh token wraps its refresh token, so refreshing goes through Supabase and a removed team member loses access at the next refresh. PKCE (S256) is required. Rotating `APP_SECRET` signs every connector out.

`netlify/functions/mcp.mts` is the MCP endpoint (stateless Streamable HTTP, JSON responses). The tools are in `netlify/functions/_lib/mcptools.ts`; long work starts the studio's own jobs through `motion-start`, so the chat shows the requests (marked as coming through Claude) and the studio picks up running tasks while it's open.
