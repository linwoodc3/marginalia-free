"""Build the pre-send draft review page for a Word document.

    python3 build_draft_review.py --document "Final.docx" --out "Final – draft review.html"
    python3 build_draft_review.py --document "Final.docx" --findings findings.json --clearance clearance.json \
        --author "Linwood" --previous "Final – draft review.html" --out "Final – draft review.html"

--document   The Word file that would be sent.
--findings   Optional JSON from the finalize-deliverable skill: {"findings": [...], "checks": [...]}.
             Each finding: {severity: blocker|should|note, problem, passage?, rule?, source?, suggested_fix?}.
--clearance  Optional JSON list of required sign-offs: [{"role": "Editor", "name": "…", "required": true}].
--author     The author's name; other names in the file's properties are flagged.
--style      house (default): bold claim, one or two framing sentences, at most three bullets, at most
             two paragraphs. none: skip style checks.
--previous   An earlier page or progress file: the author's decisions, sign-offs and release decision are
             carried forward for findings that still exist. Nothing the author decided is invented or dropped
             silently: decisions for findings that no longer exist are listed in the page's notes.

Mechanical checks only read the file. Standard library only (works offline). Contract:
../references/draft-review.md
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE.parent / "templates" / "draft-review.html"
DATA_RE = re.compile(r'(<script type="application/json" id="review-data">)(.*?)(</script>)', re.S)
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
PLACEHOLDER = re.compile(r"\b(TBD|TODO|TKTK|XXX)\b|\(draft\)|\[(insert|add|cite|source)[^\]]*\]|lorem ipsum", re.I)
PASSIVE = re.compile(r"\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(\w+(?:ed|en))\b", re.I)
# What kind of check each mechanical check is; the page summarises results by kind.
DIMENSION = {"hygiene": "clean", "tracked": "clean", "comments": "clean", "properties": "clean", "placeholders": "clean",
             "figures": "figures", "figure-captions": "figures", "figure-content": "figures", "sources": "evidence", "source-line": "evidence",
             "house-style": "style", "house-paragraphs": "style", "passive": "style"}
SENTENCE = re.compile(r"(?<=[.!?])[\"”’)]*\s+(?=[A-Z“\"‘(])")


def fid(*parts: str) -> str:
    return "k-" + hashlib.sha1("\x1f".join(parts).encode("utf-8")).hexdigest()[:10]


def read_docx(path: Path) -> dict:
    data = path.read_bytes()
    z = zipfile.ZipFile(path)
    body = ET.fromstring(z.read("word/document.xml")).find(f"{W}body")
    paragraphs = []
    for n, p in enumerate(body.iter(f"{W}p")):
        style = p.find(f"{W}pPr/{W}pStyle")
        style = style.get(f"{W}val") if style is not None else ""
        runs = []
        for r in p.iter(f"{W}r"):
            text = "".join((t.text or "") for t in r.findall(f"{W}t"))
            if not text:
                continue
            rpr = r.find(f"{W}rPr")
            b = rpr.find(f"{W}b") if rpr is not None else None
            bold = b is not None and b.get(f"{W}val") not in ("0", "false")
            runs.append((text, bold))
        deleted = {id(r) for d in p.iter(f"{W}del") for r in d.iter(f"{W}r")}
        visible = "".join((t.text or "") for r in p.iter(f"{W}r") if id(r) not in deleted for t in r.findall(f"{W}t"))
        paragraphs.append({
            "id": f"p{n + 1}", "text": visible, "style": style,
            "bullet": p.find(f"{W}pPr/{W}numPr") is not None or style.lower().startswith("list"),
            "image": p.find(f".//{W}drawing") is not None or p.find(f".//{W}pict") is not None,
            "runs": runs,
        })
    root = ET.fromstring(z.read("word/document.xml"))
    ins = [e.get(f"{W}author", "") for e in root.iter(f"{W}ins")]
    dels = [e.get(f"{W}author", "") for e in root.iter(f"{W}del")]
    comments = []
    if "word/comments.xml" in z.namelist():
        for c in ET.fromstring(z.read("word/comments.xml")).iter(f"{W}comment"):
            comments.append(c.get(f"{W}author", ""))
    props = {}
    if "docProps/core.xml" in z.namelist():
        core = ET.fromstring(z.read("docProps/core.xml"))
        for el in core:
            tag = el.tag.split("}")[1]
            if tag in ("creator", "lastModifiedBy", "title"):
                props[tag] = (el.text or "").strip()
    return {"hash": hashlib.sha256(data).hexdigest(), "paragraphs": paragraphs, "ins": ins, "dels": dels, "comments": comments, "props": props}


def mechanical(doc: dict, name: str, author: str | None, style: str) -> tuple[list, list]:
    findings, checks = [], []
    P = doc["paragraphs"]

    def finding(check_id, severity, problem, passage="", paragraph_id=None, rule="", source="", fix="", location=""):
        findings.append({"id": fid(check_id, problem, passage), "check_id": check_id, "dimension": DIMENSION.get(check_id, "other"), "severity": severity, "problem": problem, "passage": passage,
                         "paragraph_id": paragraph_id, "location": location, "rule": rule, "source": source, "suggested_fix": fix, "by": "tool"})

    def check(cid, label, ok, detail):
        checks.append({"id": cid, "label": label, "status": "passed" if ok else "failed", "by": "tool", "detail": detail, "dimension": DIMENSION.get(cid, "other")})

    # Review leftovers: the most common way a finished document embarrasses its author.
    changes = len(doc["ins"]) + len(doc["dels"])
    who = sorted({a for a in doc["ins"] + doc["dels"] if a})
    if changes:
        finding("hygiene", "blocker", f"{changes} tracked change{'s are' if changes != 1 else ' is'} still in the document", location="Whole document",
                rule="Readers see pending tracked changes, and the names on them.", fix="Accept or reject every change, then turn off Track Changes." + (f" Names on changes: {', '.join(who)}." if who else ""))
    check("tracked", "No tracked changes left", not changes, f"{changes} found" + (f" ({', '.join(who)})" if who else ""))
    notes = sum(1 for a in doc["comments"] if a == "Marginalia")
    if doc["comments"]:
        finding("hygiene", "blocker", f"{len(doc['comments'])} comment{'s are' if len(doc['comments']) != 1 else ' is'} still in the document" + (f", including {notes} note{'s' if notes != 1 else ''} from Marginalia" if notes else ""),
                location="Whole document", rule="Comments travel with the file and show reviewers’ names and words.", fix="Delete all comments once each has been handled.")
    check("comments", "No comments left", not doc["comments"], f"{len(doc['comments'])} found")
    if author:
        others = sorted({v for k, v in doc["props"].items() if k in ("creator", "lastModifiedBy") and v and v != author})
        if others:
            finding("hygiene", "should", f"The file’s properties name {', '.join(others)}", location="File properties",
                    rule="Author and last-editor fields travel with the file.", fix=f"Set the author and last-modified-by fields to {author}, or clear them.")
        check("properties", "File properties name only the author", not others, ", ".join(f"{k}: {v}" for k, v in doc["props"].items() if k != "title") or "none")
    holes = [(p, m.group(0)) for p in P for m in [PLACEHOLDER.search(p["text"])] if m]
    for p, hit in holes:
        finding("placeholders", "blocker", f"Placeholder text “{hit}” is still in the document", passage=p["text"], paragraph_id=p["id"],
                rule="Placeholders read as unfinished work.", fix="Replace or remove it.")
    check("placeholders", "No placeholder text", not holes, f"{len(holes)} found")

    # Figures: captions and the parts a reader needs.
    figures = [i for i, p in enumerate(P) if p["image"]]
    for i in figures:
        nxt = next((q for q in P[i + 1:] if q["text"].strip()), None)
        if not nxt or nxt["style"].lower() != "caption":
            finding("figures", "should", f"Figure in paragraph {i + 1} has no caption", paragraph_id=P[i]["id"], location=f"Paragraph {i + 1}",
                    rule="A caption tells the reader what the figure shows.", fix="Add a caption that states the takeaway.")
    if figures:
        check("figure-captions", "Every figure has a caption", all((next((q for q in P[i + 1:] if q["text"].strip()), {}) or {}).get("style", "").lower() == "caption" for i in figures), f"{len(figures)} figure(s)")
        checks.append({"id": "figure-content", "dimension": "figures", "label": "Figure content (axis labels, units, source line)", "status": "not_run", "by": "tool",
                       "detail": "Images are not read automatically. Look at each figure, or ask the assistant to describe it against the caption."})
    sources = [p for p in P if re.match(r"\s*Sources?\b", p["text"])]
    if not sources:
        finding("sources", "should", "No source line found", location="End of document", rule="Readers and checkers need to see where the facts came from.", fix="Add a short “Sources:” line.")
    check("source-line", "A source line is present", bool(sources), sources[0]["text"][:80] + "…" if sources else "none")
    checks[-1]["partial"] = True  # presence only: no fact is checked here

    if style == "house":
        body = [p for p in P if p["text"].strip() and not p["bullet"] and not p["image"] and p["style"].lower() not in ("title", "subtitle", "caption", "heading1", "heading2", "heading3")
                and not re.match(r"\s*Sources?\b", p["text"])]
        if len(body) > 2:
            finding("house-style", "should", f"The document has {len(body)} paragraphs; the house style allows two", location="Whole document",
                    rule="House style: no more than two paragraphs, each a claim, its framing and up to three bullets.", fix="Merge or cut paragraphs so each carries one claim.")
        check("house-paragraphs", "No more than two paragraphs", len(body) <= 2, f"{len(body)} found")
        for p in body:
            idx = P.index(p)
            sentences = [s for s in SENTENCE.split(p["text"].strip()) if s]
            claim = sentences[0] if sentences else ""
            bold_text = "".join(t for t, b in p["runs"] if b)
            if claim and not bold_text.strip().startswith(claim.strip()[: max(1, len(claim.strip()) - 1)]):
                finding("house-style", "should", f"Paragraph {idx + 1} does not open with a bold claim", passage=p["text"][:240], paragraph_id=p["id"],
                        rule="House style: the first sentence is the main claim, in bold.", fix="Put the main claim first and make that sentence bold.")
            framing = len(sentences) - 1
            if framing == 0 or framing > 2:
                finding("house-style", "should", f"Paragraph {idx + 1} has {framing} framing sentence{'s' if framing != 1 else ''} after its claim; the house style uses one or two",
                        passage=p["text"][:240], paragraph_id=p["id"], rule="House style: one or two sentences frame the claim with evidence.", fix="Keep one or two sentences that set up the evidence; move the rest into bullets.")
            bullets = 0
            for q in P[idx + 1:]:
                if q["bullet"]:
                    bullets += 1
                elif q["text"].strip() or q["image"]:
                    break
            if bullets > 3:
                finding("house-style", "should", f"Paragraph {idx + 1} has {bullets} bullets; the house style allows three", paragraph_id=p["id"], location=f"Paragraph {idx + 1}",
                        rule="House style: three bullets or fewer, each combining evidence and judgment.", fix="Combine or cut bullets.")
        passives = [(p, m.group(0)) for p in P if p["text"].strip() for m in PASSIVE.finditer(p["text"])]
        for p, hit in passives:
            finding("passive", "note", f"Possible passive voice: “{hit}”", passage=p["text"][:240], paragraph_id=p["id"],
                    rule="House style prefers active voice. This is a pattern match; it can be wrong.", fix="Name who does what, if that reads better.")
        checks.append({"id": "house-style", "dimension": "style", "label": "House style (bold claim, framing, ≤3 bullets, ≤2 paragraphs)", "status": "failed" if any(f["check_id"] == "house-style" for f in findings) else "passed", "by": "tool", "detail": "Structure and bold formatting read from the file."})
        checks.append({"id": "passive", "dimension": "style", "label": "Active voice", "status": "passed" if not passives else "failed", "by": "tool", "detail": f"{len(passives)} possible passive construction(s); pattern match, not a grammar check."})
    return findings, checks


def read_previous(path: Path) -> dict:
    m = DATA_RE.search(path.read_text(encoding="utf-8-sig"))
    return json.loads(m.group(2)) if m else {}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--document", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--findings", type=Path)
    ap.add_argument("--clearance", type=Path)
    ap.add_argument("--author")
    ap.add_argument("--title")
    ap.add_argument("--style", default="house", choices=["house", "none"])
    ap.add_argument("--previous", type=Path)
    a = ap.parse_args()

    doc = read_docx(a.document)
    findings, checks = mechanical(doc, a.document.name, a.author, a.style)
    if a.findings:
        extra = json.loads(a.findings.read_text(encoding="utf-8-sig"))
        for f in extra.get("findings", []):
            f = {**f, "by": f.get("by", "assistant"), "check_id": f.get("check_id", "assistant"), "dimension": f.get("dimension", "other")}
            if f.get("passage"):
                hits = [p["id"] for p in doc["paragraphs"] if f["passage"] in p["text"]]
                f["paragraph_id"] = f.get("paragraph_id") or (hits[0] if len(hits) == 1 else None)
            f.setdefault("id", fid(f["check_id"], f.get("problem", ""), f.get("passage", "")))
            findings.append(f)
        checks += [{**c, "by": c.get("by", "assistant"), "dimension": c.get("dimension", "other")} for c in extra.get("checks", [])]
    state = {
        "schema": "draft-review/1",
        "title": a.title or doc["props"].get("title") or next((p["text"] for p in doc["paragraphs"] if p["style"].lower() == "title" and p["text"].strip()), a.document.stem),
        "checked_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "document": {"name": a.document.name, "hash": doc["hash"], "paragraphs": [{"id": p["id"], "text": p["text"]} for p in doc["paragraphs"]]},
        "findings": findings, "checks": checks,
        "clearance": json.loads(a.clearance.read_text(encoding="utf-8-sig")) if a.clearance else [],
        "decisions": {}, "approvals": {}, "release": None,
    }
    if a.previous:
        old = read_previous(a.previous)
        ids = {f["id"] for f in findings}
        state["decisions"] = {k: v for k, v in (old.get("decisions") or {}).items() if k in ids}
        gone = [k for k in (old.get("decisions") or {}) if k not in ids]
        if gone:
            findings.append({"id": fid("carried", *gone), "check_id": "carried", "severity": "note", "by": "tool",
                             "problem": f"{len(gone)} earlier decision{'s' if len(gone) != 1 else ''} no longer match a finding (the text changed or the issue is gone)",
                             "rule": "Earlier decisions are kept in the previous file; they are not applied to new findings.", "suggested_fix": "Nothing to do unless a fixed problem came back."})
        state["approvals"] = old.get("approvals") or {}
        # A release decision applies to the file it was made on; a changed file needs a new decision.
        state["release"] = old.get("release") if (old.get("document") or {}).get("hash") == doc["hash"] else None
    html = TEMPLATE.read_text(encoding="utf-8-sig")
    data = json.dumps(state, ensure_ascii=False, indent=1).replace("<", "\\u003c")
    html = DATA_RE.sub(lambda m: m.group(1) + "\n" + data + "\n" + m.group(3), html, count=1)
    a.out.write_text(html, encoding="utf-8")
    blocking = sum(1 for f in findings if f["severity"] == "blocker")
    print(f"Wrote {a.out}: {blocking} blocker(s), {len(findings) - blocking} other finding(s), {len(checks)} check(s)")


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        _stream.reconfigure(encoding="utf-8", errors="replace")
    main()
