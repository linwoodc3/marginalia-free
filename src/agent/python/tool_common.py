# Shared helpers for every Marginalia file-analysis tool script. The server
# (src/agent/fileAnalysisTools.ts) assembles each run as: an `ARGS = ...`
# line, this file, any format helpers (ooxml_common.py), then the tool. It
# runs inside the analysis sandbox with the input file copied into the
# current directory by basename, and prints exactly one JSON object.
import json
import posixpath
import re
import sys
import traceback
import zipfile
import zlib

# Windows consoles default to a legacy code page; the MCP server decodes
# stdout as UTF-8, so force it here or any non-ASCII name/text crashes print().
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


# Problems with individual parts of an otherwise readable file (a damaged
# image, an unreadable chart). Reported alongside the results instead of
# failing the whole run, so one bad part never hides everything else.
WARNINGS = []


def warn(message):
    if message not in WARNINGS and len(WARNINGS) < 50:
        WARNINGS.append(message)


def emit(payload):
    if WARNINGS and payload.get("ok"):
        payload["warnings"] = WARNINGS
    print(json.dumps(payload, ensure_ascii=False, default=str))


def fail(code, message, what_to_do, problem_with="file"):
    """Stop with a structured explanation. problem_with: file | setup | marginalia."""
    emit({"ok": False, "error": code, "problemWith": problem_with, "message": message, "whatToDo": what_to_do})
    sys.exit(2)


def run(main):
    """Run a tool's main(), turning anything unexpected into a structured result."""
    try:
        main()
    except SystemExit:
        raise
    except MemoryError:
        fail("too_complex", "The file is too large or complex to read in the memory available.", "Split the file into smaller parts and try again.")
    except (zipfile.BadZipFile, zlib.error, EOFError):
        fail("damaged_file", "The file is damaged: part of its contents could not be decompressed.", "Open it in the program that made it (which can often repair it), save a fresh copy, and try again.")
    except Exception as exc:
        emit({
            "ok": False,
            "error": "unexpected",
            "problemWith": "marginalia",
            "message": "The tool hit something in this file it does not handle: %s: %s" % (type(exc).__name__, exc),
            "whatToDo": "Try saving a fresh copy from the program that made the file. If it still fails, report it with this message.",
            "trace": traceback.format_exc()[-2000:],
        })
        sys.exit(3)



def cap(text, limit):
    if text is None:
        return None
    if len(text) <= limit:
        return text
    return text[: limit - 1] + "…"
