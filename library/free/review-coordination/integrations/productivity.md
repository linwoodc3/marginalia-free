# Productivity Integration

Review Coordination exposes `review-status`, `review-attention`, `review-events`, and `review-closeout` to Productivity. Productivity may surface a review case as work that needs attention; it must not copy or reimplement review adjudication logic.

## Handoff into Review Coordination

Pass the review/case reference, current status, material due dates or obligations, and the specific review capability requested. Keep reviewer comments, adjudication state, and lineage in Review Coordination's case model.

## Handoff back to Productivity

Return only work-management signals needed for the user's operating picture: material status change, unresolved blocker, next obligation, owner when known, due/revisit date, and closeout state. Preserve a reference to the authoritative review case instead of flattening all review content into productivity state.

## Boundary

Productivity can remind, prioritize, and summarize obligations. It does not decide reviewer correctness or the author's adjudication. Review Coordination can determine case state. It does not infer task priority for the user's broader portfolio unless asked through Productivity.
