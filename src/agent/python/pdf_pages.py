# marginalia_pdf_pages: chosen PDF pages saved as images (for reading scans,
# charts and diagrams with a vision model, or for a quick visual skim).
# Requires tool_common.py + pdf_common.py and ARGS = {"inputName", "pages"?, "dpi"?, "folderName"}.
import os

try:
    import pypdfium2 as pdfium
except Exception as exc:  # pragma: no cover
    fail("missing_package", "pypdfium2 is not importable (it comes with pdfplumber): %s" % exc, "Run the analysis setup again.", "setup")

DEFAULT_PAGES = 30
MAX_PAGES = 100


def main():
    name = ARGS["inputName"]
    try:
        doc = pdfium.PdfDocument(name)
        count = len(doc)
    except Exception as exc:
        explain_open_error(name, exc)
    requested = ARGS.get("pages")
    pages = page_list(requested, count)
    if not requested and len(pages) > DEFAULT_PAGES:
        warn("The document has %d pages; the first %d were saved. Ask for specific pages (for example 31-60) to see more." % (count, DEFAULT_PAGES))
        pages = pages[:DEFAULT_PAGES]
    if len(pages) > MAX_PAGES:
        warn("Only the first %d requested pages were saved; ask again for the rest." % MAX_PAGES)
        pages = pages[:MAX_PAGES]
    dpi = max(50, min(int(ARGS.get("dpi") or 110), 300))
    folder = output_folder()
    saved = []
    for number in pages:
        try:
            page = doc[number - 1]
            text_chars = page.get_textpage().count_chars()
            image = page.render(scale=dpi / 72.0).to_pil()
            if image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            file_name = "page-%03d.png" % number
            image.save(os.path.join(folder, file_name), optimize=True)
            width_in, height_in = page.get_size()
            saved.append({
                "page": number,
                "file": "%s/%s" % (ARGS.get("folderName"), file_name),
                "widthPx": image.width,
                "heightPx": image.height,
                "hasText": text_chars > 0,
                "sizeInches": [round(width_in / 72.0, 2), round(height_in / 72.0, 2)],
            })
        except Exception as exc:
            warn("page %d could not be rendered (%s: %s)" % (number, type(exc).__name__, cap(str(exc), 120)))
    scanned = [p["page"] for p in saved if not p["hasText"]]
    emit({
        "ok": True,
        "file": name,
        "pages": count,
        "dpi": dpi,
        "summary": {"saved": len(saved), "scannedPages": len(scanned)},
        "images": saved,
        "notes": ([
            "Pages %s have no text layer (scanned or image-only); read them from the images." % ", ".join(map(str, scanned[:20]))
        ] if scanned else []) + ["Images are PNG at %d dots per inch; ask for a higher dpi (up to 300) for small print." % dpi],
    })


run(main)
