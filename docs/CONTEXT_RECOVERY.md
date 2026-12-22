# Context-limit recovery

Marginalia keeps the current chat window and saved conversation when OpenCode, Claude Code or Codex reaches a hard context limit. Normal compaction remains the runtime's responsibility. Modern Codex contextCompaction items and Claude compact_boundary notifications now reach the shared compaction notice.

## Hard-limit fallback

After the interrupted turn ends and its visible reply has been finalized, Marginalia makes one automatic recovery attempt per user request:

1. Save a local checkpoint of at most 12,000 characters. It contains the interrupted request, runtime/model/access metadata, guided-task context, selected historical excerpts, partial reply, tool-status references, and attachment paths. Sections may be shortened and say so. This is an excerpt-based handoff, not a model-generated complete summary.
2. Persist the checkpoint in the existing conversation record before replacing its native runtime session ID. The full original SQLite transcript stays intact. No summarization model or API key is required for this step.
3. Register a fresh runtime context under the same Marginalia conversation ID. Use the checkpoint instead of resending the entire history or making an API-based history-summary call. Preserve the selected provider/model and existing access; Plan First stays read-only and guided-task review requirements remain in force.
4. Send a bounded continuation instruction. It references the original saved message and directs the agent to retrieve missing constraints with the conversation-history tool and reconcile outputs before repeating a side effect. Large attachments are referenced by their existing paths instead of being inlined again.

The automatic continuation is synthetic and does not duplicate the user's original message in history. It does not manufacture a successful action, approval or completed result. Native fresh-session recovery can lose unsaved runtime-only details, so the handoff explicitly marks partial historical material and requires source/history retrieval when needed.

## Controls and stopping

Stop and conversation changes cancel continuation at the asynchronous checkpoints. A second hard context error does not trigger an endless reset loop. The error note offers **Compact and continue** and **Pick another model** in the same chat. Clicking Compact and continue explicitly permits one new handoff attempt. If the base instructions/tools or essential inputs still exceed the selected model's window, reduce scope or choose a model with more room; repeated compaction cannot make an oversized minimum request fit.

Usage quotas, rate limits, authentication failures and context capacity are different. Recovery does not reset a subscription usage limit or switch billing methods. No automatic switch to another runtime, provider or API billing is part of this mechanism.

## Verification scope

Tests exercise oversized checkpoint inputs, all three runtime identities, original-message references, persistence-before-restart ordering, unchanged access and Plan First, duplicate-attempt prevention, Stop and conversation switching, restart failures, native compaction notices, and the same-window Compact and continue control in a browser host. These inject context errors rather than deliberately exhausting a live paid/subscription context window. Reload the installed plugin before judging the running Obsidian pane.
