# Backend Selection

For Microsoft Word review workflows, use the application with the highest fidelity to the review semantics.

- **Windows + Word installed:** Word COM is primary.
- **macOS + Word installed:** prefer reliable Word-native automation if the host supports it.
- **macOS or other platform without a reliable Word-native automation path:** direct OOXML inspection + Python; use python-docx for ordinary document construction/editing.

Keep a lightweight OOXML structural verifier even with Word COM. It should detect suspicious mismatches such as Word returning zero revisions when revision markup exists or unexpected comment-count changes. OOXML is a sanity check, not a competing interpretation layer.

## Authority principle

For a Word-originated document, the platform's installed Word application is the preferred semantic interpreter where reliable automation is available.

- Word-native automation interprets Word review constructs.
- OOXML inspection is the structural verification layer.
- python-docx is primarily for ordinary document construction/editing and should not be treated as the sole authority for tracked-review semantics.

The plugin may report both native-application counts and OOXML structural counts when useful. Material disagreement between them is a warning requiring investigation.

## Host update

The current integration target explicitly has **no LibreOffice dependency**. Do not add one back as a hidden convenience.

DOCX preview may expose tracked changes directly. Treat that as a high-value verification surface, but capability-probe it and keep structured extraction separate unless the host exposes structured review APIs.

## Default backend revision

The default operational strategy is now **Python-first with Word COM escalation**.

The availability of a qualified tracked-revision library materially reduces the need to invoke Word for ordinary insert/delete/replace review workflows.

Use COM because fidelity requires Word, not merely because the machine is Windows.
