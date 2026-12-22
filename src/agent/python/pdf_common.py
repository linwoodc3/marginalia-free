# PDF helpers for the PDF tools. Assembled after tool_common.py.
import os
import re

try:
    import pdfplumber
except Exception as exc:  # pragma: no cover - environment problem
    fail("missing_package", "pdfplumber is not importable in the analysis Python: %s" % exc, "Run the analysis setup again (npm run setup:analysis-python).", "setup")

MAX_PAGES_PER_CALL = 200


def open_pdf(name):
    """pdfplumber document, or a structured failure that names the cause."""
    try:
        pdf = pdfplumber.open(name)
        _ = len(pdf.pages)
        return pdf
    except Exception as exc:
        explain_open_error(name, exc)


def explain_open_error(name, exc):
    # pdfplumber wraps pdfminer's errors (PdfminerException(PDFPasswordIncorrect()))
    # with an empty message, so look at everything it wraps.
    chain = [exc] + [a for a in getattr(exc, "args", ()) if isinstance(a, BaseException)]
    for linked in (exc.__cause__, exc.__context__):
        if linked is not None:
            chain.append(linked)
    kind = type(chain[-1] if len(chain) > 1 else exc).__name__
    text = " ".join("%s %s" % (type(e).__name__, e) for e in chain)
    if re.search(r"password|encrypt", text, re.I):
        fail("password_protected", "%s is password-protected, so its contents are encrypted." % name, "Open it with the password, save a copy without one (Print to PDF works), and try again.")
    if re.search(r"PDFSyntaxError|PSEOF|No /Root|xref|startxref|EOF", text):
        fail("damaged_file", "%s is damaged or incomplete and could not be read (%s)." % (name, kind), "Download or export it again; if it opens in a PDF reader, Print to PDF a fresh copy and try again.")
    fail("damaged_file", "%s could not be read as a PDF (%s: %s)." % (name, kind, cap(str(exc), 200)), "Check that it opens in a PDF reader; if it does, save a fresh copy and try again.")


def page_list(spec, count):
    """'1-3,7' -> [1, 2, 3, 7] (1-based, within the document). None -> every page."""
    if spec in (None, "", "all"):
        pages = list(range(1, count + 1))
    else:
        pages = []
        for part in str(spec).replace(" ", "").split(","):
            if not part:
                continue
            m = re.fullmatch(r"(\d+)(?:-(\d+))?", part)
            if not m:
                fail("bad_pages", "'%s' is not a page list. Use numbers and ranges such as 1-3,7." % spec, "Ask again with pages like 1-3,7.", "marginalia")
            start, end = int(m.group(1)), int(m.group(2) or m.group(1))
            pages.extend(range(min(start, end), max(start, end) + 1))
        outside = [p for p in pages if p < 1 or p > count]
        if outside and len(outside) == len(pages):
            fail("bad_pages", "The document has %d pages; none of the requested pages (%s) exist." % (count, spec), "Ask again with pages between 1 and %d." % count)
        pages = sorted({p for p in pages if 1 <= p <= count})
    return pages


def page_has_text(page):
    try:
        return len(page.chars) > 0
    except Exception:
        return False


def pdf_metadata(pdf):
    meta = {}
    for key, label in (("Title", "title"), ("Author", "author"), ("Subject", "subject"), ("Creator", "createdWith"), ("Producer", "convertedWith"), ("CreationDate", "created"), ("ModDate", "modified"), ("Keywords", "keywords")):
        value = (pdf.metadata or {}).get(key)
        if isinstance(value, bytes):
            value = value.decode("utf-8", "replace")
        if value not in (None, ""):
            value = str(value).strip()
            if key in ("CreationDate", "ModDate"):
                value = pdf_date(value)
            meta[label] = value
    return meta


def pdf_date(value):
    """D:20260103120000+05'00' -> 2026-01-03 12:00:00+05:00 (left as-is if it isn't that shape)."""
    m = re.match(r"D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+\-])?(\d{2})?'?(\d{2})?", value)
    if not m:
        return value
    y, mo, d, h, mi, s = (m.group(i) or default for i, default in zip(range(1, 7), ["", "01", "01", "00", "00", "00"]))
    tz = m.group(7)
    zone = "" if not tz else ("Z" if tz in "Zz" else "%s%s:%s" % (tz, m.group(8) or "00", m.group(9) or "00"))
    return "%s-%s-%s %s:%s:%s%s" % (y, mo, d, h, mi, s, zone)


def output_folder():
    folder = os.path.join("output", ARGS.get("folderName") or "pdf")
    os.makedirs(folder, exist_ok=True)
    return folder
