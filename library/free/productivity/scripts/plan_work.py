"""Build a capacity-respecting proposal from offset-aware availability and tasks.

Uses only the standard library. No calendar writes, automatic effort estimates,
or claim of global schedule optimality. See references/daily-execution.md.
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
import sys
from pathlib import Path


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("timestamps must be strings with an explicit UTC offset")
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError(f"invalid timestamp: {value}") from exc
    if result.tzinfo is None:
        raise ValueError(f"timestamp has no UTC offset: {value}")
    return result.astimezone(timezone.utc)


def integer(value, label, minimum=0):
    if type(value) is not int or value < minimum:
        raise ValueError(f"{label} must be an integer >= {minimum}")
    return value


def intervals(rows):
    spans = []
    for row in rows:
        start, end = timestamp(row["start"]), timestamp(row["end"])
        if end <= start:
            raise ValueError("interval end must follow start")
        spans.append((start, end))
    merged = []
    for start, end in sorted(spans):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return merged


def subtract(spans, busy):
    result = spans[:]
    for bs, be in busy:
        remaining = []
        for start, end in result:
            if be <= start or bs >= end:
                remaining.append((start, end))
            else:
                if start < bs:
                    remaining.append((start, bs))
                if be < end:
                    remaining.append((be, end))
        result = remaining
    return result


def plan(spec):
    buffer = integer(spec.get("buffer_minutes", 0), "buffer_minutes")
    free = []
    busy = intervals(spec.get("busy", []))
    for window in intervals(spec["windows"]):
        slots = subtract([window], busy)
        # Reserve buffer from the tail of this window, across gaps if necessary.
        reserve = timedelta(minutes=buffer)
        for index in range(len(slots) - 1, -1, -1):
            start, end = slots[index]
            taken = min(end - start, reserve)
            slots[index] = (start, end - taken)
            reserve -= taken
        free.extend((s, e) for s, e in slots if e > s)
    capacity = sum((e - s).total_seconds() for s, e in free) / 60
    tasks = {}
    for raw in spec["tasks"]:
        task = dict(raw)
        ident = task["id"]
        if not isinstance(ident, str) or not ident.strip() or ident in tasks:
            raise ValueError("task IDs must be unique nonempty strings")
        if not isinstance(task.get("title"), str) or not task["title"].strip():
            raise ValueError("each task needs a title")
        task["minutes"] = integer(task["minutes"], "minutes", 1)
        task["priority"] = integer(task.get("priority", 100), "priority")
        if type(task.get("splittable", False)) is not bool:
            raise ValueError("splittable must be boolean")
        deps = task.get("depends_on", [])
        if not isinstance(deps, list) or any(not isinstance(d, str) or not d for d in deps):
            raise ValueError("depends_on must be a list of task IDs")
        task["depends_on"] = list(dict.fromkeys(deps))
        task["due"] = timestamp(task["due"]) if task.get("due") else None
        task["not_before"] = timestamp(task["not_before"]) if task.get("not_before") else None
        tasks[ident] = task
    completed = spec.get("completed_ids", [])
    if not isinstance(completed, list) or any(not isinstance(x, str) or not x for x in completed):
        raise ValueError("completed_ids must be a list of IDs")
    if set(completed) & set(tasks):
        raise ValueError("completed IDs must not also be active tasks")
    done = {ident: None for ident in completed}
    pending, failures, blocks = dict(tasks), {}, []
    for ident, task in list(pending.items()):
        unknown = set(task["depends_on"]) - set(tasks) - set(done)
        if unknown:
            failures[ident] = {"reason": "missing_dependency", "dependencies": sorted(unknown)}
            del pending[ident]
    far_future = datetime.max.replace(tzinfo=timezone.utc)
    while pending:
        for ident, task in list(pending.items()):
            blocked = set(task["depends_on"]) & set(failures)
            if blocked:
                failures[ident] = {"reason": "blocked_dependency", "dependencies": sorted(blocked)}
                del pending[ident]
        ready = [t for t in pending.values() if all(d in done for d in t["depends_on"])]
        if not ready:
            for ident in pending:
                failures[ident] = {"reason": "dependency_cycle_or_downstream"}
            break
        task = min(ready, key=lambda t: (t["priority"], t["due"] or far_future, t["id"]))
        earliest = [done[d] for d in task["depends_on"] if done[d] is not None]
        if task["not_before"]:
            earliest.append(task["not_before"])
        release = max(earliest) if earliest else None
        left = timedelta(minutes=task["minutes"])
        selected = []
        for start, end in free:
            start = max(start, release) if release else start
            end = min(end, task["due"]) if task["due"] else end
            if end <= start:
                continue
            if not task.get("splittable", False) and end - start < left:
                continue
            take = min(end - start, left)
            selected.append((start, start + take))
            left -= take
            if not left:
                break
        ident = task["id"]
        if left:
            failures[ident] = {"reason": "no_slot_before_due" if task["due"] else "insufficient_capacity"}
        else:
            done[ident] = selected[-1][1]
            free = subtract(free, selected)
            blocks.extend({"task_id": ident, "title": task["title"], "start": s.isoformat(),
                           "end": e.isoformat(), "minutes": (e - s).total_seconds() / 60}
                          for s, e in selected)
        del pending[ident]
    return {"status": "proposal", "scheduled": sorted(blocks, key=lambda b: (b["start"], b["task_id"])),
            "unscheduled": [{"task_id": ident, "title": tasks[ident]["title"], **reason}
                            for ident, reason in sorted(failures.items())],
            "capacity_minutes": capacity,
            "remaining_minutes": sum((e - s).total_seconds() for s, e in free) / 60,
            "assumptions": {"buffer_minutes_per_window": buffer, "effort": "supplied estimates",
                            "ordering": "priority, deadline, ID among ready tasks",
                            "time_encoding": "UTC; display in the person's local timezone",
                            "optimality": "heuristic, not proof of feasibility or infeasibility"}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    try:
        result = plan(json.loads(args.input.read_text(encoding="utf-8-sig")))
        content = json.dumps(result, indent=2) + "\n"
        if args.out:
            with args.out.open("x", encoding="utf-8") as handle:
                handle.write(content)
        else:
            print(content, end="")
    except (ValueError, KeyError, TypeError, OSError) as exc:
        parser.exit(2, f"Cannot plan: {exc}\n")


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):  # Windows pipes default to a legacy code page
        _stream.reconfigure(encoding="utf-8", errors="replace")
    main()
