# marginalia_docx_revisions: tracked changes and comment threads in a Word file.
# Requires ooxml_common.py (prepended) and ARGS = {"inputName", "maxRows"}.

MAX_TEXT = 2000
MARKERS = {"proofErr", "bookmarkStart", "bookmarkEnd", "commentRangeStart", "commentRangeEnd", "permStart", "permEnd"}
CONTENT_TYPES = {"ins": "insertion", "del": "deletion", "moveFrom": "move_from", "moveTo": "move_to"}
MARK_TYPES = {"ins": "paragraph_inserted", "del": "paragraph_deleted", "moveFrom": "paragraph_moved_from", "moveTo": "paragraph_moved_to"}
ROW_TYPES = {"ins": "row_inserted", "del": "row_deleted"}
CELL_TYPES = {"cellIns": "cell_inserted", "cellDel": "cell_deleted", "cellMerge": "cell_merged"}
FORMAT_LABELS = {
    "rPrChange": "text formatting",
    "pPrChange": "paragraph formatting",
    "sectPrChange": "section layout",
    "tblPrChange": "table formatting",
    "trPrChange": "table row formatting",
    "tcPrChange": "table cell formatting",
    "tblGridChange": "table column widths",
    "numberingChange": "list numbering",
}


def changed_properties(change_el):
    """Property names that differ between the old snapshot inside a *PrChange and the current properties."""
    current_parent = change_el.getparent()
    old_container = next((child for child in change_el if isinstance(child.tag, str)), None)
    old = {}
    if old_container is not None:
        for child in old_container:
            if isinstance(child.tag, str):
                old[local(child)] = etree.tostring(child)
    new = {}
    for child in current_parent:
        if isinstance(child.tag, str) and child is not change_el and not local(child).endswith("Change"):
            new[local(child)] = etree.tostring(child)
    names = sorted(name for name in set(old) | set(new) if old.get(name) != new.get(name))
    return names


def segment_kind(node, stop):
    for anc in node.iterancestors():
        if anc is stop:
            break
        if ns_of(anc) == W and local(anc) in ("del", "moveFrom"):
            return "del"
        if ns_of(anc) == W and local(anc) in ("ins", "moveTo"):
            return "ins"
    return "plain"


_context_cache = {}


def marked_paragraph(para):
    """Paragraph text with deletions as [-old-] and insertions as {+new+}."""
    if para is None:
        return None
    if para in _context_cache:
        return _context_cache[para]
    pieces = []
    for node in para.iter(q("w", "t"), q("w", "delText"), q("w", "tab")):
        text = "\t" if local(node) == "tab" else (node.text or "")
        kind = segment_kind(node, para)
        if pieces and pieces[-1][0] == kind:
            pieces[-1][1].append(text)
        else:
            pieces.append((kind, [text]))
    out = []
    for kind, texts in pieces:
        text = "".join(texts)
        out.append("[-%s-]" % text if kind == "del" else "{+%s+}" % text if kind == "ins" else text)
    _context_cache[para] = cap("".join(out), 600)
    return _context_cache[para]


def previous_content_sibling(el):
    prev = el.getprevious()
    while prev is not None and (not isinstance(prev.tag, str) or local(prev) in MARKERS):
        prev = prev.getprevious()
    return prev


def change_text(el, kind):
    if kind in ("ins", "moveTo"):
        # Only text that is still present: a nested <w:del> inside an insertion
        # is someone else deleting it and gets its own row.
        return word_text(el, include_deleted=False)
    # Deleted runs store their text in <w:delText>; moved-from runs may use
    # either element depending on the Word version that wrote them.
    deleted = "".join(n.text or "" for n in el.iter(q("w", "delText")))
    return deleted or word_text(el, include_deleted=False)


def collect_changes(pkg, locator):
    rows = []
    for part in word_content_parts(pkg):
        try:
            collect_part_changes(pkg, locator, part, rows)
        except Exception as exc:
            warn("tracked changes in %s could not all be read (%s: %s); results for it may be incomplete" % (word_part_label(part), type(exc).__name__, exc))
    return rows


def collect_part_changes(pkg, locator, part, rows):
    root = pkg.xml(part)
    if root is None:
        return
    last = None
    for el in root.iter():
        if ns_of(el) != W:
            continue
        tag = local(el)
        parent = el.getparent()
        parent_tag = local(parent) if parent is not None else ""
        row = None
        if tag in CONTENT_TYPES:
            base = {"author": el.get(q("w", "author")), "date": el.get(q("w", "date"))}
            if parent_tag == "rPr":
                grand = parent.getparent()
                if grand is None or local(grand) != "pPr":
                    continue
                row = dict(base, type=MARK_TYPES[tag], oldText="", newText="", detail="paragraph break")
            elif parent_tag == "trPr":
                if tag not in ROW_TYPES:
                    continue
                text = word_text(parent.getparent(), include_deleted=True)
                row = dict(base, type=ROW_TYPES[tag], oldText=text if tag == "del" else "", newText=text if tag == "ins" else "", detail="table row")
            else:
                text = change_text(el, tag)
                if not text:
                    if el.find(".//" + q("w", "drawing")) is not None:
                        text = "[image]"
                    else:
                        continue
                kind = CONTENT_TYPES[tag]
                row = dict(base, type=kind, oldText=text if tag in ("del", "moveFrom") else "", newText=text if tag in ("ins", "moveTo") else "", detail=None)
                outer = next(iter(el.iterancestors(q("w", "ins"))), None) if tag == "del" else None
                if outer is not None:
                    row["detail"] = "removes text inserted by %s" % (outer.get(q("w", "author")) or "unknown")
        elif tag in CELL_TYPES:
            row = {"author": el.get(q("w", "author")), "date": el.get(q("w", "date")), "type": CELL_TYPES[tag], "oldText": "", "newText": "", "detail": "table cell"}
        elif tag in FORMAT_LABELS:
            props = changed_properties(el)
            target = parent.getparent() if parent is not None else None
            text = word_text(target, include_deleted=False) if target is not None and local(target) in ("r", "p") else ""
            row = {
                "author": el.get(q("w", "author")),
                "date": el.get(q("w", "date")),
                "type": "formatting",
                "oldText": "",
                "newText": cap(text, 200),
                "detail": "%s: %s" % (FORMAT_LABELS[tag], ", ".join(props)) if props else FORMAT_LABELS[tag],
            }
        if row is None:
            continue
        row.update(locator.locate(part, el))
        row["_el"] = el
        row["_para"] = locator.paragraph_of(el)
        if merge_into(last, row):
            continue
        rows.append(row)
        last = row


def merge_into(prev, row):
    """Join a change onto the previous one when Word split one edit across runs."""
    if prev is None or prev["_para"] is None or prev["_para"] is not row["_para"]:
        return False
    if prev["author"] != row["author"] or prev["part"] != row["part"]:
        return False
    if previous_content_sibling(row["_el"]) is not prev["_el"]:
        return False
    a, b = prev["type"], row["type"]
    same = a == b and a in ("insertion", "deletion", "move_from", "move_to")
    pair = {a, b} == {"insertion", "deletion"} or (a == "replacement" and b in ("insertion", "deletion"))
    if not (same or pair):
        return False
    prev["oldText"] += row["oldText"]
    prev["newText"] += row["newText"]
    if pair:
        prev["type"] = "replacement"
    prev["_el"] = row["_el"]
    # Keep when the edit started in "date"; record when it ended if later.
    dates = sorted(d for d in (prev["date"], prev.get("lastDate"), row["date"]) if d)
    if dates:
        prev["date"] = dates[0]
        if dates[-1] != dates[0]:
            prev["lastDate"] = dates[-1]
    return True


def collect_comments(pkg, locator):
    comments_part = next((r["target"] for r in pkg.related(pkg.main_part, "/comments") if not r["external"]), None)
    root = pkg.xml(comments_part) if comments_part else None
    if root is None:
        return []

    def part_root(suffix):
        rel = next((r for r in pkg.related(pkg.main_part, suffix) if not r["external"]), None)
        return pkg.xml(rel["target"]) if rel else None

    extended = {}
    ext_root = part_root("/commentsExtended")
    if ext_root is not None:
        for ex in ext_root.iter(q("w15", "commentEx")):
            extended[ex.get(q("w15", "paraId"))] = {"parent": ex.get(q("w15", "paraIdParent")), "done": ex.get(q("w15", "done")) == "1"}
    durable = {}
    ids_root = part_root("/commentsIds")
    if ids_root is not None:
        for cid in ids_root.iter(q("w16cid", "commentId")):
            durable[cid.get(q("w16cid", "paraId"))] = cid.get(q("w16cid", "durableId"))
    utc = {}
    cex_root = part_root("/commentsExtensible")
    if cex_root is not None:
        for cex in cex_root.iter(q("w16cex", "commentExtensible")):
            utc[cex.get(q("w16cex", "durableId"))] = cex.get(q("w16cex", "dateUtc"))

    anchors, anchor_locs = anchor_texts(pkg, locator)

    comments = []
    by_para = {}
    for comment in root.iter(q("w", "comment")):
        cid = comment.get(q("w", "id"))
        paras = list(comment.iter(q("w", "p")))
        para_id = paras[-1].get(q("w14", "paraId")) if paras else None
        text = "\n".join(word_text(p, include_deleted=False) for p in paras).strip()
        ext = extended.get(para_id, {})
        entry = {
            "id": cid,
            "author": comment.get(q("w", "author")),
            "initials": comment.get(q("w", "initials")),
            "date": comment.get(q("w", "date")),
            "dateUtc": utc.get(durable.get(para_id)),
            "text": cap(text, MAX_TEXT),
            "anchoredText": cap(anchors.get(cid, ""), 600) or None,
            "replyTo": None,
            "resolved": ext.get("done", False),
            "replies": 0,
            "_parentPara": ext.get("parent"),
        }
        entry.update(anchor_locs.get(cid, {"part": None, "paragraph": None, "heading": None, "table": None}))
        comments.append(entry)
        if para_id:
            by_para[para_id] = entry
    for entry in comments:
        parent = by_para.get(entry.pop("_parentPara"))
        if parent is not None:
            entry["replyTo"] = parent["id"]
            parent["replies"] += 1
    for entry in comments:
        root_entry = entry
        seen = set()
        while root_entry["replyTo"] is not None and root_entry["id"] not in seen:
            seen.add(root_entry["id"])
            root_entry = next((c for c in comments if c["id"] == root_entry["replyTo"]), root_entry)
            if root_entry["replyTo"] is None:
                break
        entry["status"] = "resolved" if root_entry["resolved"] else ("answered" if root_entry["replies"] else "open")
    return comments


def anchor_texts(pkg, locator):
    """Comment id -> the document text it is attached to, and where that text is."""
    texts = {}
    locs = {}
    for part in word_content_parts(pkg):
        root = pkg.xml(part)
        if root is None:
            continue
        open_ids = set()
        for el in root.iter():
            if ns_of(el) != W:
                continue
            tag = local(el)
            if tag == "commentRangeStart":
                cid = el.get(q("w", "id"))
                open_ids.add(cid)
                texts.setdefault(cid, "")
                locs.setdefault(cid, locator.locate(part, el))
            elif tag == "commentRangeEnd":
                open_ids.discard(el.get(q("w", "id")))
            elif tag == "commentReference":
                locs.setdefault(el.get(q("w", "id")), locator.locate(part, el))
            elif tag == "t" and open_ids:
                for cid in open_ids:
                    texts[cid] += el.text or ""
    return texts, locs


def people(pkg):
    rel = next((r for r in pkg.related(pkg.main_part, "/people") if not r["external"]), None)
    root = pkg.xml(rel["target"]) if rel else None
    accounts = {}
    if root is None:
        return accounts
    for person in root.iter(q("w15", "person")):
        info = person.find(q("w15", "presenceInfo"))
        if info is not None:
            accounts[person.get(q("w15", "author"))] = {"provider": info.get(q("w15", "providerId")), "account": info.get(q("w15", "userId"))}
    return accounts


def main():
    pkg = Package(ARGS["inputName"])
    if pkg.kind != "docx":
        fail("wrong_type", "This is a %s file; marginalia_docx_revisions reads Word files." % pkg.kind, "Use marginalia_extract_images or marginalia_chart_data for PowerPoint and Excel files.")
    max_rows = max(1, min(int(ARGS.get("maxRows") or 500), 5000))
    locator = WordLocator(pkg)
    changes = collect_changes(pkg, locator)
    try:
        comments = collect_comments(pkg, locator)
    except PartError as exc:
        warn("comments could not be read: %s" % exc)
        comments = []

    for row in changes:
        row["context"] = marked_paragraph(row.pop("_para"))
        row.pop("_el", None)
        row["oldText"] = cap(row["oldText"], MAX_TEXT)
        row["newText"] = cap(row["newText"], MAX_TEXT)

    by_author = {}
    for row in changes:
        stats = by_author.setdefault(row["author"] or "(no name)", {"changes": 0, "comments": 0, "types": {}, "firstDate": None, "lastDate": None})
        stats["changes"] += 1
        stats["types"][row["type"]] = stats["types"].get(row["type"], 0) + 1
        if row["date"]:
            stats["firstDate"] = min(filter(None, [stats["firstDate"], row["date"]]))
            stats["lastDate"] = max(filter(None, [stats["lastDate"], row.get("lastDate") or row["date"]]))
    for entry in comments:
        stats = by_author.setdefault(entry["author"] or "(no name)", {"changes": 0, "comments": 0, "types": {}, "firstDate": None, "lastDate": None})
        stats["comments"] += 1

    settings_rel = next((r for r in pkg.related(pkg.main_part, "/settings") if not r["external"]), None)
    settings = pkg.xml(settings_rel["target"]) if settings_rel else None
    tracking_on = settings is not None and settings.find(q("w", "trackRevisions")) is not None

    for n, row in enumerate(changes, start=1):
        row["n"] = n
    emit({
        "ok": True,
        "file": ARGS["inputName"],
        "trackChangesOn": tracking_on,
        "documentProperties": pkg.core_properties(),
        "summary": {
            "changes": len(changes),
            "comments": len(comments),
            "openComments": sum(1 for c in comments if c["replyTo"] is None and c["status"] == "open"),
            "byAuthor": by_author,
            "accounts": people(pkg),
        },
        "changes": changes[:max_rows],
        "comments": comments[:max_rows],
        "truncated": len(changes) > max_rows or len(comments) > max_rows,
        "notes": ([
            "No tracked changes or comments were found."
            + ("" if tracking_on else " Track Changes is off in this file, so edits made since it was turned off are not recorded.")
            + " Changes that were already accepted or rejected leave no trace in the file."
        ] if not changes and not comments else []) + [
            "Author names are whatever each person's copy of Word was set to; they show which account made an edit, not proof of who made it.",
            "Accepted or rejected changes are no longer in the file, so they cannot be reported.",
            "Comment 'date' is Word's local-time stamp; 'dateUtc' is the reliable time when Word recorded it.",
        ],
    })


run(main)
