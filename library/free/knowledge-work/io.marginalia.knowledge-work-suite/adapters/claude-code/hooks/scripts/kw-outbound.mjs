// Claude Code PreToolUse hook: recipient disclosure at the moment text leaves the machine.
// Silent when the message carries the person's AI-assistance line, when disclosure is off, or when there is
// no body to inspect (for example, sending an existing draft, which was checked when it was drafted).
// When the line is missing it asks the person ONCE (they may have asked to drop it for this message);
// when the organization locked disclosure on, it blocks with a reason so the model adds the line.
// It never edits message content and never fails a tool call because of its own error.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(here, "../../../../..");
const OUTBOUND = /(^|__)(send_message|send_email|send_mail|reply|reply_all|forward|create_draft|update_draft|post_message|chat_postmessage|create_message)$/i;

export function textOf(input) {
  if (!input || typeof input !== "object") return "";
  const parts = ["body", "htmlBody", "html_body", "forwardText", "text", "message", "content"]
    .map((k) => (typeof input[k] === "string" ? input[k] : ""))
    .filter(Boolean);
  return parts.join("\n");
}

export function normalize(s) {
  // NFKC: a disclosure line pasted from macOS or Word (decomposed accents, full-width or non-breaking spaces) still matches.
  return String(s || "")
    .normalize("NFKC")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function hasDisclosure(text, disclosure, name) {
  const t = normalize(text);
  const want = normalize(String(disclosure || "").replaceAll("{name}", name || "")).replace(/[.\s]+$/, "");
  if (want && t.includes(want)) return true;
  // Accept the person's own rewording as long as it plainly discloses AI help, near the end of the message
  // (so an email that merely discusses "AI-assisted coding" in its body doesn't count as disclosure).
  const tail = t.slice(-280);
  return /\b(ai|artificial intelligence)[- ](assist|assisted|assistance|help|helped|generated|drafted)|drafted (with|by) (an )?ai|with (help from )?(an )?ai assistant/.test(tail);
}

export function decide(payload, loaded) {
  const tool = String(payload?.tool_name || "");
  if (!tool.startsWith("mcp__") || !OUTBOUND.test(tool)) return null;
  const text = textOf(payload.tool_input);
  if (!text.trim()) return null; // e.g. send_message with draftId: checked when drafted
  const p = loaded.profile;
  const locked = loaded.locked.includes("disclosure.recipients");
  if (p.disclosure.recipients !== "footer") return null;
  if (hasDisclosure(text, p.disclosure.text, p.name)) return null;
  const line = String(p.disclosure.text || "Drafted with AI assistance.").replaceAll("{name}", p.name || "the sender");
  if (locked) {
    return {
      permissionDecision: "deny",
      permissionDecisionReason: `Knowledge Work: your organization requires the AI-assistance line on messages you send. Add "${line}" at the end of the message and try again.`,
    };
  }
  return {
    permissionDecision: "ask",
    permissionDecisionReason: `Knowledge Work: this message is missing your AI-assistance line ("${line}"). Approve to send it without the line (for example, if you asked to drop it this time), or decline and it will be added.`,
  };
}

async function main() {
  let payload = {};
  try {
    const raw = fs.readFileSync(0, "utf8").replace(/^\uFEFF/, "").trim();
    if (raw) payload = JSON.parse(raw);
  } catch { return; }
  try {
    const mod = await import(pathToFileURL(path.join(pluginRoot, "scripts", "kw_profile.mjs")).href);
    const cwd = typeof payload.cwd === "string" && fs.existsSync(payload.cwd) ? payload.cwd : process.cwd();
    const result = decide(payload, mod.loadProfile({ cwd }));
    if (result) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", ...result } }));
  } catch {
    // Never block a tool call because this hook failed.
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
