/** OpenCode's file hooks use the same host checks and approval cards as Claude and Codex. */
export function openCodeFileGuardSource(endpoint: string, vaultPath: string, connectorNames: string[] = []): string {
  return `import path from "node:path";
const endpoint = ${JSON.stringify(endpoint)};
const vault = ${JSON.stringify(vaultPath)};
const connectors = ${JSON.stringify(connectorNames.filter(name => name !== 'marginalia').sort((a, b) => b.length - a.length))};
const request = async (event) => {
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event), signal: AbortSignal.timeout(660000) });
  if (!response.ok) throw new Error("Marginalia's file check is unavailable. The change was stopped.");
  return response.json();
};
const pending = new Map();
export default async () => ({
  "tool.execute.before": async (input, output) => {
    const args = output.args ?? {};
    const tool = input.tool;
    const connector = connectors.find(name => tool.startsWith(name + "_"));
    if (connector) {
      const result = await request({ hook_event_name: "PreToolUse", tool_name: "mcp__" + connector + "__" + tool.slice(connector.length + 1), tool_use_id: input.callID, tool_input: args });
      const decision = result.hookSpecificOutput;
      if (decision?.permissionDecision !== "allow") throw new Error(decision?.permissionDecisionReason || "Marginalia did not approve this connected-service action.");
      return;
    }
    if (tool === "bash") {
      const result = await request({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_use_id: input.callID, tool_input: { command: args.command } });
      const decision = result.hookSpecificOutput;
      if (decision?.permissionDecision !== "allow") throw new Error(decision?.permissionDecisionReason || "Marginalia did not approve this command.");
      args.run_in_background = false;
      return;
    }
    if (tool === "marginalia_run_python" && Array.isArray(args.databases) && args.databases.length) {
      const result = await request({ hook_event_name: "PreToolUse", tool_name: "mcp__marginalia__run_python", tool_use_id: input.callID, tool_input: args });
      const decision = result.hookSpecificOutput;
      if (decision?.permissionDecision !== "allow") throw new Error(decision?.permissionDecisionReason || "Marginalia did not approve this database change.");
      return;
    }
    if ((tool === "apply_patch" || tool === "patch") && typeof args.patchText === "string") {
      throw new Error("A patch can change several files at once. Change one file at a time so Marginalia can review the destination and keep a backup.");
    }
    if (!["write", "edit", "multiedit"].includes(tool) || typeof args.filePath !== "string") return;
    const file = path.resolve(vault, args.filePath);
    const type = tool === "write" ? "Write" : "Edit";
    const payload = { hook_event_name: "PreToolUse", tool_name: type, tool_use_id: input.callID, tool_input: {
      file_path: file, ...(type === "Write" ? { content: args.content } : {
        old_string: args.oldString, new_string: args.newString, replace_all: args.replaceAll === true,
      }),
    } };
    const result = await request(payload);
    const decision = result.hookSpecificOutput;
    if (decision?.permissionDecision !== "allow") throw new Error(decision?.permissionDecisionReason || "Marginalia did not approve this file change.");
    args.filePath = decision.updatedInput?.file_path || file;
    pending.set(input.callID, type);
  },
  "tool.execute.after": async (input) => {
    const type = pending.get(input.callID);
    if (!type) return;
    pending.delete(input.callID);
    try { await request({ hook_event_name: "PostToolUse", tool_name: type, tool_use_id: input.callID }); } catch { /* The file tool already finished. */ }
  },
});
`;
}
