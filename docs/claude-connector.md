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
| `find_screens` | Searches the product screens library. |
| `plan_video` | Creates a video from a brief and starts the plan (about a minute). |
| `revise_plan` | Changes the plan in the person's words; a revised plan needs approving again. |
| `get_video` | The plan, script, latest version, the task running now, Envato items still needed and the link. |
| `approve_plan` | Approves the plan for the person who said yes, then produces on its own (script, voiceover, music, build) or stops after the script. |
| `approve_script` | Approves the script and builds the video. |
| `build_video` | Changes the video from notes, or rebuilds from the script after media were added. |
| `media_needs` | The Envato items the plan or script asks for that aren't in yet, with the Envato project name to license them to. |
| `add_media` | Adds a licensed file from a download link (ZIPs are fine) with its licence certificate. |
| `get_upload_link` | A one-time upload link for a file Claude has rather than a link. |

It can't delete videos, change Settings or export: deleting stays with producers and admins in the studio, and MP4 export runs in a browser (open the link, press Export).

## The Envato hand-off

`media_needs` lists each request with an id (for example `envato:music:calm corporate 104 bpm`) and the Envato project to license to (`TaxStreem Motion · <video title>`), which is how the Elements licence ties each download to one project. Claude searches with Envato's connector, picks what fits the plan, licenses and downloads it, and passes the download link, the licence certificate link, the item's page and the request id to `add_media` straight away, because Envato's links expire after about an hour.

`add_media` runs in the background (`motion-ingest`): it downloads the file (up to 700 MB), picks the full-length MP3 out of a music ZIP (or the clip or picture out of other ZIPs), converts clips to a 1080p H.264 MP4 under the 48 MB storage limit with a poster frame, pictures to a JPEG with a preview, and music and sounds to MP3. The licence certificate is stored beside the file (`meta.licence`), the script's request is replaced by the new file, and a note appears in the video's chat. Music gets its tempo and beats the next time someone opens the video. Then `build_video` without notes rebuilds from the script with everything in.

## How sign-in works

There is no table of connector clients or tokens. `netlify/functions/mcp-oauth.mts` serves the OAuth metadata (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), dynamic client registration (`/oauth/register`), the sign-in page (`/oauth/authorize`) and the token endpoint (`/oauth/token`). Client ids, codes and tokens are sealed with AES-256-GCM under a key derived from `APP_SECRET` (`netlify/functions/_lib/oauth.ts`). Signing in makes a Supabase session of its own for the connector; the access token wraps that session's access token and the refresh token wraps its refresh token, so refreshing goes through Supabase and a removed team member loses access at the next refresh. PKCE (S256) is required. Rotating `APP_SECRET` signs every connector out.

`netlify/functions/mcp.mts` is the MCP endpoint (stateless Streamable HTTP, JSON responses). The tools are in `netlify/functions/_lib/mcptools.ts`; long work starts the studio's own jobs through `motion-start`, so the chat shows the requests (marked as coming through Claude) and the studio picks up running tasks while it's open.
