# Page examples

Real, renderable page specs for the house-style renderer
(`knowledge-work/scripts/kw_render.py`, spec format in
`references/page-spec.md`). Skills copy the shape that fits; the
validator renders every example on each release.

| File | Who | Type |
| --- | --- | --- |
| `examples/ic-morning-rollup.json` | Individual contributor | status |
| `examples/manager-morning-rollup.json` | Manager to their director | status, with an overview chart |
| `examples/leadership-decision-brief.json` | Executive decision | brief |
| `examples/support-queue-triage.json` | Service desk | actions |
| `examples/handoff.json` | Anyone going on leave or ending a shift | handoff |
| `examples/day-plan.json` | Anyone planning a day | generic, with a day-view calendar |
| `examples/calendar-week.json` | Anyone, or an assistant for their executive | calendar (opens in work week; double-booking and a missing pre-read carry the accent) |
| `examples/calendar-quarter.json` | Anyone tracking deadlines | calendar, quarter view |

Any schedule, agenda, deadlines or leave uses the `calendar` block or
page: day, work week, week, 2 weeks, month, quarter or year, chosen from
the dates unless the person asked for a view (`page-spec.md`, Calendars).

These replace the v1.5 `good-morning.html`, `manager-morning.html` and
`leadership-brief.html` stubs, which had placeholders and no data binding.
