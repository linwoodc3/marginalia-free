# Instruction-to-output fidelity protocol

Every output carries a stable requirement ledger:
`{id, exactRequest, scope, priority, implementation, evidenceSource, acceptanceTest, status, verifiedArtifact}`

Priority is `hard|preference|default`. Track each user amendment instead of replacing original request text. Content/evidence requirements are separate from aesthetic choices.

## Behavior examples
- Chart with exact numbers: compare data and labels to source, correct units/qualifiers, source present; do not invent.
- Emphasis around a specified control: define target in **source asset coordinates**, transform to output view, test at responsive widths / movie camera keyframes.
- “Type in a callout”: progressively reveal glyphs in HTML/movie; width measured at completed text, no reflow; text remains readable after animation.
- “Timelapse”: source timestamps or frame sequence + monotonic time mapping; never fake passage of time with camera pans.
- PPTX callouts: shapes/text large enough for presentation distance; no spill. Requested animation requires actual slide animation support or a plainly disclosed video/HTML companion.
- DOCX: stable headings, sensible page breaks, non-fragmented tables, meaningful captions; no claims of native timing/typing animation.
- HTML: real responsive layout, keyboard and reduced-motion behavior, self-contained/offline if requested.

## Action at failure
Fail closed on missing requested content and broken numbers. Fix localized scenes/components rather than rewriting the entire artifact. If a requirement cannot be implemented in the destination format, disclose limitation and offer a compatible secondary output **without silently substituting it**.
