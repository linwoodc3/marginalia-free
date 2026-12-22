# marginalia_pdf_tables: every table in a PDF, saved as CSV and one workbook.
# Requires tool_common.py + pdf_common.py and ARGS = {"inputName", "pages"?, "strategy"?, "folderName"}.
import csv
import os

try:
    import pandas as pd
except Exception as exc:  # pragma: no cover
    fail("missing_package", "pandas is not importable: %s" % exc, "Run the analysis setup again.", "setup")


def clean(cell):
    if cell is None:
        return ""
    return " ".join(str(cell).split())


def table_settings(strategy):
    if strategy == "text":
        # Borderless tables: columns inferred from text alignment. Finds more,
        # but also mistakes multi-column prose for tables.
        return {"vertical_strategy": "text", "horizontal_strategy": "text", "snap_tolerance": 3, "join_tolerance": 3, "min_words_vertical": 3, "min_words_horizontal": 2}
    return {"vertical_strategy": "lines", "horizontal_strategy": "lines"}


def main():
    pdf = open_pdf(ARGS["inputName"])
    total_pages = len(pdf.pages)
    pages = page_list(ARGS.get("pages"), total_pages)
    if len(pages) > MAX_PAGES_PER_CALL:
        warn("Only the first %d of the %d requested pages were searched; ask again for the rest." % (MAX_PAGES_PER_CALL, len(pages)))
        pages = pages[:MAX_PAGES_PER_CALL]
    strategy = ARGS.get("strategy") if ARGS.get("strategy") in ("lines", "text") else "lines"
    folder = output_folder()
    tables, scanned, empty_pages = [], [], []
    for number in pages:
        try:
            page = pdf.pages[number - 1]
            if not page_has_text(page):
                (scanned if page.images else empty_pages).append(number)
                continue
            found = page.find_tables(table_settings(strategy))
        except Exception as exc:
            warn("page %d could not be searched (%s)" % (number, type(exc).__name__))
            continue
        for index, table in enumerate(found, start=1):
            rows = [[clean(c) for c in row] for row in (table.extract() or [])]
            rows = [r for r in rows if any(r)]
            if len(rows) < 2 or max((len(r) for r in rows), default=0) < 2:
                continue
            width = max(len(r) for r in rows)
            rows = [r + [""] * (width - len(r)) for r in rows]
            cells = len(rows) * width
            empty = sum(1 for r in rows for c in r if not c)
            name = "page-%03d-table-%d.csv" % (number, index)
            with open(os.path.join(folder, name), "w", newline="", encoding="utf-8-sig") as handle:
                csv.writer(handle).writerows(rows)
            confidence = "high" if strategy == "lines" and empty / cells < 0.3 else ("low" if empty / cells > 0.5 else "medium")
            tables.append({
                "n": len(tables) + 1,
                "page": number,
                "file": "%s/%s" % (ARGS.get("folderName"), name),
                "rows": len(rows),
                "columns": width,
                "emptyCellsPercent": round(100.0 * empty / cells, 1),
                "confidence": confidence,
                "header": rows[0],
                "preview": rows[:6],
                "position": [round(v, 1) for v in table.bbox],
            })
    if tables:
        with pd.ExcelWriter(os.path.join(folder, "tables.xlsx"), engine="openpyxl") as writer:
            index = pd.DataFrame([{"sheet": "T%d p%d" % (t["n"], t["page"]), "page": t["page"], "rows": t["rows"], "columns": t["columns"], "confidence": t["confidence"], "first row": " | ".join(t["header"])} for t in tables])
            index.to_excel(writer, sheet_name="Index", index=False)
            for t in tables:
                with open(os.path.join(folder, os.path.basename(t["file"])), encoding="utf-8-sig") as handle:
                    rows = list(csv.reader(handle))
                pd.DataFrame(rows).to_excel(writer, sheet_name="T%d p%d" % (t["n"], t["page"]), index=False, header=False)
    notes = []
    if scanned:
        notes.append("%d page(s) are scanned images with no text layer (%s), so tables there cannot be read as text. Use marginalia_pdf_pages to view them." % (len(scanned), ", ".join(map(str, scanned[:20]))))
    if not tables and strategy == "lines":
        notes.append("No ruled tables were found. If the tables have no lines between cells, ask again with strategy 'text' (finds more, but can mistake columns of text for tables).")
    if any(t["confidence"] == "low" for t in tables):
        notes.append("Tables marked 'low' confidence are mostly empty cells; check them against the page before relying on them.")
    emit({
        "ok": True,
        "file": ARGS["inputName"],
        "pages": total_pages,
        "searchedPages": len(pages),
        "strategy": strategy,
        "summary": {"tables": len(tables), "scannedPages": len(scanned), "blankPages": len(empty_pages)},
        "tables": tables[:100],
        "scannedPages": scanned,
        "workbook": "%s/tables.xlsx" % ARGS.get("folderName") if tables else None,
        "notes": notes + ["Each table is saved as its own CSV and as a sheet in tables.xlsx. Check numbers against the page: table extraction can split or merge cells."],
    })


run(main)
