# marginalia_html_page: what a saved web page says and where it came from —
# title, author, dates, original address, headings, main text, links and
# tables. Reads .html/.htm and single-file .mhtml saves.
# Requires tool_common.py and ARGS = {"inputName", "folderName"?}.
import email
import io
import json as _json
import os
import re
from email import policy
from urllib.parse import urljoin, urlparse

try:
    import lxml.html
    from lxml import etree
except Exception as exc:  # pragma: no cover
    fail("missing_package", "lxml is not importable: %s" % exc, "Run the analysis setup again.", "setup")

TEXT_LIMIT = 20000
DROP = ("script", "style", "noscript", "template", "svg", "iframe", "form", "button", "nav", "header", "footer", "aside")
SAVED_FROM = re.compile(r"<!--\s*saved from url=\(\d+\)(\S+)\s*-->", re.I)


def read_page(name):
    """(html bytes, saved-from address, saved date) for .html or .mhtml."""
    with open(name, "rb") as handle:
        data = handle.read()
    head = data[:4000].decode("latin-1", "replace")
    if re.search(r"^(MIME-Version|From|Snapshot-Content-Location|Content-Type):", head, re.I | re.M) and re.search(r"multipart/related", head, re.I):
        msg = email.message_from_bytes(data, policy=policy.default)
        origin = msg.get("Snapshot-Content-Location") or msg.get("Content-Location")
        saved = msg.get("Date")
        for part in msg.walk():
            if part.get_content_type() == "text/html":
                origin = origin or part.get("Content-Location")
                return part.get_payload(decode=True) or b"", origin, saved
        fail("not_a_page", "%s is a web archive with no web page inside it." % name, "Save the page again with your browser's 'Save as > Webpage, Single File'.")
    m = SAVED_FROM.search(head)
    return data, (m.group(1) if m else None), None


def meta(doc, *names):
    for key in names:
        for attr in ("name", "property", "itemprop"):
            found = doc.xpath("//meta[translate(@%s,'ABCDEFGHIJKLMNOPQRSTUVWXYZ','abcdefghijklmnopqrstuvwxyz')='%s']/@content" % (attr, key.lower()))
            if found and found[0].strip():
                return found[0].strip()
    return None


def json_ld(doc):
    items = []
    for block in doc.xpath("//script[@type='application/ld+json']/text()"):
        try:
            value = _json.loads(block)
        except ValueError:
            continue
        stack = value if isinstance(value, list) else [value]
        while stack:
            item = stack.pop()
            if isinstance(item, dict):
                items.append(item)
                stack.extend(v for v in item.get("@graph", []) if isinstance(v, dict))
    return items


def ld_value(items, key):
    for item in items:
        value = item.get(key)
        if isinstance(value, dict):
            value = value.get("name")
        if isinstance(value, list) and value:
            value = value[0].get("name") if isinstance(value[0], dict) else value[0]
        if value:
            return str(value)
    return None


def main_block(doc):
    """The element most likely to hold the article: <article>/<main>, else the
    block with the most paragraph text."""
    for xpath in ("//article", "//main", "//*[@role='main']"):
        found = doc.xpath(xpath)
        if found:
            return max(found, key=lambda el: len(el.text_content()))
    best, best_len = doc.body if doc.body is not None else doc, 0
    for el in doc.xpath("//div|//section"):
        length = sum(len(p.text_content()) for p in el.xpath("./p"))
        if length > best_len:
            best, best_len = el, length
    return best


def block_text(el):
    lines = []
    for node in el.iter("h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "blockquote", "pre", "tr", "figcaption"):
        if any(anc.tag in ("li", "td", "th", "blockquote") for anc in node.iterancestors()):
            continue
        if node.tag == "tr":
            cells = [" ".join(c.text_content().split()) for c in node if c.tag in ("td", "th")]
            if any(cells):
                lines.append(" | ".join(cells))
            continue
        text = " ".join(node.text_content().split())
        if not text:
            continue
        prefix = "#" * int(node.tag[1]) + " " if node.tag in ("h1", "h2", "h3", "h4", "h5", "h6") else ("- " if node.tag == "li" else "")
        lines.append(prefix + text)
    deduped = []
    for line in lines:
        if not deduped or deduped[-1] != line:
            deduped.append(line)
    return "\n\n".join(deduped)


def main():
    name = ARGS["inputName"]
    data, saved_from, saved_date = read_page(name)
    try:
        doc = lxml.html.document_fromstring(data)
    except (etree.ParserError, ValueError) as exc:
        fail("not_a_page", "%s has no readable web page content (%s)." % (name, exc), "Check that it opens in a browser; if it does, save it again.")
    ld = json_ld(doc)
    title = (meta(doc, "og:title", "twitter:title") or (doc.findtext(".//title") or "").strip() or ld_value(ld, "headline")) or None
    canonical = next(iter(doc.xpath("//link[@rel='canonical']/@href")), None) or meta(doc, "og:url")
    base = canonical or saved_from or ""
    for el in doc.xpath("//" + "|//".join(DROP)):
        if el.getparent() is not None and el.tag in DROP:
            el.drop_tree()
    block = main_block(doc)
    text = block_text(block)
    words = len(text.split())
    headings = [{"level": int(h.tag[1]), "text": cap(" ".join(h.text_content().split()), 200)} for h in block.iter("h1", "h2", "h3", "h4") if h.text_content().strip()][:80]

    links, seen = [], set()
    site = urlparse(base).netloc if base else ""
    for a in doc.xpath("//a[@href]"):
        href = a.get("href").strip()
        if not href or href.startswith(("#", "javascript:", "mailto:")):
            continue
        url = urljoin(base, href) if base else href
        if url in seen:
            continue
        seen.add(url)
        host = urlparse(url).netloc
        links.append({"text": cap(" ".join(a.text_content().split()), 120) or None, "url": url, "external": bool(site and host and host != site)})
    images = doc.xpath("//img")
    no_alt = sum(1 for img in images if not (img.get("alt") or "").strip())

    tables = []
    try:
        import pandas as pd
        frames = pd.read_html(io.StringIO(lxml.html.tostring(doc, encoding="unicode")), flavor="lxml")
    except Exception:
        frames = []
    folder = None
    if ARGS.get("folderName"):
        folder = os.path.join("output", ARGS["folderName"])
        os.makedirs(folder, exist_ok=True)
    kept = [f for f in frames if f.shape[0] >= 2 and f.shape[1] >= 2]
    for index, frame in enumerate(kept[:50], start=1):
        frame.columns = [" ".join(str(c) for c in col) if isinstance(col, tuple) else str(col) for col in frame.columns]
        preview = [list(map(str, frame.columns))] + [[("" if str(v) == "nan" else str(v)) for v in row] for row in frame.head(5).itertuples(index=False)]
        tables.append({"n": index, "rows": int(frame.shape[0]), "columns": int(frame.shape[1]), "preview": preview})
    if folder:
        with open(os.path.join(folder, "text.md"), "w", encoding="utf-8") as handle:
            handle.write(("# %s\n\n" % title if title else "") + ("Source: %s\n\n" % base if base else "") + text)
        if kept:
            import pandas as pd
            with pd.ExcelWriter(os.path.join(folder, "tables.xlsx"), engine="openpyxl") as writer:
                for index, frame in enumerate(kept[:50], start=1):
                    frame.to_excel(writer, sheet_name="Table %d" % index, index=False)

    published = meta(doc, "article:published_time", "datePublished", "date", "dc.date", "publish-date", "pubdate") or ld_value(ld, "datePublished") or next(iter(doc.xpath("//time/@datetime")), None)
    emit({
        "ok": True,
        "file": name,
        "page": {
            "title": title,
            "site": meta(doc, "og:site_name") or ld_value(ld, "publisher") or (site or None),
            "author": meta(doc, "author", "article:author", "dc.creator") or ld_value(ld, "author"),
            "published": published,
            "updated": meta(doc, "article:modified_time", "dateModified", "last-modified") or ld_value(ld, "dateModified"),
            "description": meta(doc, "description", "og:description"),
            "language": (doc.get("lang") or "").strip() or None,
            "address": canonical or saved_from,
            "savedFrom": saved_from,
            "savedOn": saved_date,
        },
        "summary": {"words": words, "readingMinutes": max(1, round(words / 230)), "headings": len(headings), "links": len(links), "externalLinks": sum(1 for l in links if l["external"]), "tables": len(tables), "images": len(images), "imagesWithoutAltText": no_alt},
        "headings": headings,
        "text": text[:TEXT_LIMIT],
        "textTruncated": len(text) > TEXT_LIMIT,
        "links": links[:150],
        "tables": tables,
        "notes": ([
            "No author or publication date is stated in the page; cite it with the date you saved it."
        ] if not published else []) + ([
            "The page's original address is not recorded in the file." 
        ] if not (canonical or saved_from) else []) + [
            "Main text is the page's article or main section, with menus, headers, footers and scripts removed; check the original if something seems missing.",
        ],
    })


run(main)
