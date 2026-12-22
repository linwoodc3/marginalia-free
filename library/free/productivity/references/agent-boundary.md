# Agent Boundary

Productivity v1.3 deliberately ships no subagent.

The current workflows depend heavily on the user's active work state and ongoing
conversation. Creating a separate worker would often discard exactly the context that
makes the routine useful.

Add a Productivity subagent only when a bounded operation clearly benefits from
isolation, such as a future large-corpus morning synthesis or portfolio scan.
