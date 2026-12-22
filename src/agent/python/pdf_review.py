# marginalia_pdf_review: who commented on or marked up a PDF, plus what the
# file says about itself (author, software, dates, scanned pages, links).
# Requires tool_common.py + pdf_common.py and ARGS = {"inputName", "maxRows"?}.

MARKUP = {"Text": "note", "FreeText": "text box", "Highlight": "highlight", "Underline": "underline", "StrikeOut": "strikethrough", "Squiggly": "squiggly underline", "Ink": "drawing", "Square": "box", "Circle": "circle", "Line": "line", "Polygon": "shape", "PolyLine": "shape", "Stamp": "stamp", "Caret": "insert mark", "FileAttachment": "attached file", "Sound": "sound", "Redact": "redaction mark"}
SKIP = {"Link", "Widget", "Popup", "PrinterMark", "TrapNet", "Watermark"}


def name_of(value):
    text = str(value or "")
    return text.lstrip("/").strip("'")


def text_of(value):
    if value is None:
        return None
    if isinstance(value, bytes):
        # PDF text strings are UTF-16 only when they start with a byte-order
        # mark; otherwise they are single-byte (PDFDocEncoding, close to Latin-1).
        if value[:2] in (b"\xfe\xff", b"\xff\xfe"):
            text = value.decode("utf-16", "replace")
        elif value[:3] == b"\xef\xbb\xbf":
            text = value[3:].decode("utf-8", "replace")
        else:
            text = value.decode("latin-1")
        return text.strip("\x00 ").strip() or None
    return str(value).strip() or None


def marked_text(page, annot):
    try:
        x0, top, x1, bottom = annot["x0"], annot["top"], annot["x1"], annot["bottom"]
        crop = page.within_bbox((max(0, x0 - 1), max(0, top - 1), min(page.width, x1 + 1), min(page.height, bottom + 1)))
        return cap(" ".join((crop.extract_text() or "").split()), 400) or None
    except Exception:
        return None


def main():
    pdf = open_pdf(ARGS["inputName"])
    max_rows = max(1, min(int(ARGS.get("maxRows") or 500), 5000))
    count = len(pdf.pages)
    comments, links = [], []
    scanned, text_pages = [], 0
    for number in range(1, count + 1):
        try:
            page = pdf.pages[number - 1]
            if page_has_text(page):
                text_pages += 1
            elif page.images:
                scanned.append(number)
            for link in page.hyperlinks or []:
                if link.get("uri") and len(links) < 300:
                    links.append({"page": number, "url": link["uri"]})
            for annot in page.annots or []:
                data = annot.get("data") or {}
                kind = name_of(data.get("Subtype"))
                if kind in SKIP:
                    continue
                comments.append({
                    "n": len(comments) + 1,
                    "page": number,
                    "type": MARKUP.get(kind, kind or "markup"),
                    "author": text_of(data.get("T")) or annot.get("title"),
                    "text": cap(text_of(data.get("Contents")) or annot.get("contents") or "", 2000) or None,
                    "markedText": marked_text(page, annot) if kind in ("Highlight", "Underline", "StrikeOut", "Squiggly", "Square", "Circle") else None,
                    "date": pdf_date(text_of(data.get("M")) or text_of(data.get("CreationDate")) or "") or None,
                    "isReply": "IRT" in data,
                    "status": text_of(data.get("State")),
                })
        except Exception as exc:
            warn("page %d could not be fully read (%s)" % (number, type(exc).__name__))
    by_author = {}
    for c in comments:
        key = c["author"] or "(no name)"
        by_author[key] = by_author.get(key, 0) + 1
    meta = pdf_metadata(pdf)
    emit({
        "ok": True,
        "file": ARGS["inputName"],
        "pages": count,
        "properties": meta,
        "summary": {
            "comments": len(comments),
            "byAuthor": by_author,
            "byType": {t: sum(1 for c in comments if c["type"] == t) for t in sorted({c["type"] for c in comments})},
            "pagesWithText": text_pages,
            "scannedPages": len(scanned),
            "links": len(links),
        },
        "comments": comments[:max_rows],
        "scannedPages": scanned,
        "links": links[:100],
        "truncated": len(comments) > max_rows,
        "notes": ([
            "No comments or markup were found." + (" Some PDF tools flatten comments into the page; those can't be told apart from the page itself." if count else "")
        ] if not comments else []) + [
            "Author names are whatever each reviewer's PDF software was set to; they show which account made a comment, not proof of who made it.",
            "'markedText' is the page text under a highlight or box, read from its position; check it against the page if it matters.",
        ],
    })


run(main)
