// Minimal Anthropic Messages client with a forced tool call, so replies are always structured.
import { env } from "./http";
import type { ClaudeCred } from "./keys";

export const MODEL = () => env("MOTION_MODEL") || "claude-opus-5-6";

export type Block =
  | { type: "text"; text: string; cache_control?: { type: "ephemeral" } }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string }; title?: string };

export interface Msg {
  role: "user" | "assistant";
  content: string | Block[];
}

export interface Tool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export async function callTool<T>(o: { cred: ClaudeCred; system: string; messages: Msg[]; tool: Tool; maxTokens?: number }): Promise<{ input: T; usage: { input: number; output: number } }> {
  // Opus 5.5 and 5.6 don't accept a forced tool_choice, so the tool is offered ("auto") and the
  // system prompt says to call it; if Claude answers in prose instead, it is asked once more.
  let messages = o.messages;
  const usage = { input: 0, output: 0 };
  for (let attempt = 0; attempt < 2; attempt++) {
    // streamed, so a long answer isn't dropped by the connection's idle timeout while Claude is still writing
    const out = await stream(o.cred, {
      model: MODEL(),
      max_tokens: o.maxTokens ?? 16000,
      system: [{ type: "text", text: `${o.system}\n\nAlways answer by calling the ${o.tool.name} tool exactly once.`, cache_control: { type: "ephemeral" } }],
      messages,
      tools: [o.tool],
      tool_choice: { type: "auto" },
    });
    usage.input += out.usage?.input_tokens ?? 0;
    usage.output += out.usage?.output_tokens ?? 0;
    // an answer cut off at the size limit holds only the fields written so far (often the reply without the video):
    // never use it, or the team reads a reply describing changes that were never saved
    if (out.stop_reason === "max_tokens")
      throw new Error("Claude's answer was cut off at its size limit before the video was finished, so nothing was saved. Ask again, or split the change into smaller steps.");
    const block = (out.content ?? []).find((b: any) => b.type === "tool_use" && b.name === o.tool.name);
    if (block) return { input: block.input as T, usage };
    const said = (out.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
    messages = [...o.messages, { role: "assistant", content: said || "(no answer)" }, { role: "user", content: `Call the ${o.tool.name} tool now with your complete answer.` }];
  }
  throw new Error("Claude didn't return a video. Try again.");
}

/** Turns Anthropic's error replies into something a non-engineer can act on. */
export function claudeError(status: number, msg: string): string {
  if (/not scoped to a workspace/i.test(msg))
    return "This Anthropic key works across workspaces, so Claude also needs a workspace ID. An admin can add it under Settings → Anthropic workspace ID (copy it from the ID column at platform.claude.com/settings/workspaces), or save a key created for a single workspace instead.";
  if (/must be a valid workspace ID/i.test(msg)) return "The Anthropic workspace ID in Settings isn't valid. Copy it again from the ID column at platform.claude.com/settings/workspaces.";
  if (status === 404 && /workspace/i.test(msg)) return "Anthropic can't find that workspace for this key. Check the workspace ID in Settings, or that the key's owner is a member of that workspace.";
  if (status === 401) return "Anthropic doesn't recognise this key. It may have been deleted, or a character went missing when it was copied. An admin can paste it again in Settings.";
  if (status === 403) return `Anthropic refused the request (403): ${msg}. The key may not be allowed to use this workspace or model.`;
  if (/credit balance/i.test(msg)) return "The Anthropic account is out of credit. Top it up at platform.claude.com/settings/billing.";
  if (status === 429 || status === 529) return `Claude is busy right now (${status}). Try again in a minute.`;
  return `Claude: ${msg}`;
}

export async function claudeFetch(cred: ClaudeCred, path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": cred.key, "anthropic-version": "2023-06-01" };
  if (cred.workspace) headers["anthropic-workspace-id"] = cred.workspace;
  const res = await fetch(`https://api.anthropic.com${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(claudeError(res.status, String(out?.error?.message || res.statusText)));
  return out;
}

/** One streamed Messages call, gathered into the same shape as a plain response. */
async function stream(cred: ClaudeCred, payload: Record<string, unknown>): Promise<{ content: any[]; stop_reason: string | null; usage: { input_tokens: number; output_tokens: number } }> {
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": cred.key, "anthropic-version": "2023-06-01" };
  if (cred.workspace) headers["anthropic-workspace-id"] = cred.workspace;
  const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers, body: JSON.stringify({ ...payload, stream: true }) });
  if (!res.ok || !res.body) {
    const out: any = await res.json().catch(() => ({}));
    throw new Error(claudeError(res.status, String(out?.error?.message || res.statusText)));
  }
  const content: any[] = [];
  const json: string[] = [];
  let stop: string | null = null;
  const usage = { input_tokens: 0, output_tokens: 0 };
  const take = (raw: string) => {
    const data = raw
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    const ev = JSON.parse(data);
    switch (ev.type) {
      case "message_start":
        usage.input_tokens = ev.message?.usage?.input_tokens ?? 0;
        usage.output_tokens = ev.message?.usage?.output_tokens ?? 0;
        break;
      case "content_block_start":
        content[ev.index] = { ...ev.content_block };
        json[ev.index] = "";
        if (content[ev.index].type === "text") content[ev.index].text = content[ev.index].text ?? "";
        break;
      case "content_block_delta":
        if (ev.delta?.type === "text_delta") content[ev.index].text += ev.delta.text;
        else if (ev.delta?.type === "input_json_delta") json[ev.index] += ev.delta.partial_json;
        break;
      case "content_block_stop": {
        const b = content[ev.index];
        if (b?.type === "tool_use") {
          try {
            b.input = json[ev.index] ? JSON.parse(json[ev.index]) : {};
          } catch {
            b.input = {}; // a cut-off block; stop_reason says so
          }
        }
        break;
      }
      case "message_delta":
        if (ev.delta?.stop_reason) stop = ev.delta.stop_reason;
        if (ev.usage?.output_tokens) usage.output_tokens = ev.usage.output_tokens;
        break;
      case "error":
        throw new Error(claudeError(ev.error?.type === "overloaded_error" ? 529 : 500, String(ev.error?.message || "stream error")));
    }
  };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    // CRLF is normalised over the whole buffer, so a pair split between two chunks still joins up
    buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, "\n");
    let cut: number;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      take(buf.slice(0, cut));
      buf = buf.slice(cut + 2);
    }
  }
  if (buf.trim()) take(buf);
  return { content: content.filter(Boolean), stop_reason: stop, usage };
}
