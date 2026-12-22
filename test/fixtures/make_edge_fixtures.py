"""Edge-case inputs for every file tool: tiny, empty, constant, very wide,
long labels, negative and huge numbers, non-Latin text, and documents with
nothing to report. Used by test/fileAnalysisTools.test.mjs to check that
every tool returns a sensible result and every report renders cleanly.

    python make_edge_fixtures.py <output dir>
"""
import io
import random
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
rng = random.Random(11)


def write(name, text):
    (OUT / name).write_text(text, encoding="utf-8")


def csv_rows(header, rows):
    return "\n".join([",".join(header)] + [",".join(str(c) for c in r) for r in rows]) + "\n"


# --- data files -------------------------------------------------------------
write("one-row.csv", "Name,Score\nAlpha,5\n")
write("header-only.csv", "Name,Score,When\n")
write("constant.csv", csv_rows(["Status", "Region"], [["Open", "North"]] * 12))
write("ratings.csv", csv_rows(["Team", "Rating"], [[rng.choice(["Ops", "Legal", "Finance"]), rng.choice([1, 2, 3, 4, 4, 5, 5, 5])] for _ in range(60)]))
write("text-only.csv", csv_rows(["Name", "Note"], [["Person %d" % i, "Called back about the renewal and asked for a revised quote"] for i in range(15)]))
write("all-missing.csv", csv_rows(["Name", "Budget"], [["Item %d" % i, "N/A"] for i in range(10)]))
write("two-dates.csv", csv_rows(["Event", "Date"], [["Kickoff", "2026-01-05"], ["Review", "2026-02-10"], ["Review", "2026-02-10"]]))
write("wide.csv", csv_rows(["Metric %02d" % c for c in range(40)], [[round(rng.gauss(100, 15) + c * r * 0.3, 2) for c in range(40)] for r in range(25)]))
long_labels = ["The regional office responsible for %s coordination and oversight" % w for w in ["procurement", "logistics", "training", "facilities", "records", "compliance", "outreach", "security", "budget", "planning", "audit", "travel", "hiring", "legal", "research"]]
write("long-labels.csv", csv_rows(["Office", "Cases"], [[rng.choice(long_labels), rng.randint(1, 900)] for _ in range(80)]))
write("negatives.csv", csv_rows(["Account", "Change"], [["A%02d" % i, round(rng.gauss(0, 250), 2)] for i in range(40)]))
write("huge.csv", csv_rows(["Country", "Spend"], [["C%02d" % i, rng.randint(1, 900) * 10 ** 9] for i in range(30)]))
write("unicode.csv", csv_rows(["Name", "City", "Amount"], [["Zoë 🙂", "القاهرة", 12.5], ["José", "東京", 9.75], ["Ana", "São Paulo", 3.25], ["Bo", "Москва", 7.0]]))


# --- Office -------------------------------------------------------------------
def office():
    from docx import Document
    from pptx import Presentation
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE
    from pptx.util import Inches

    doc = Document()
    doc.add_paragraph("A plain document with no tracked changes, comments, images or charts.")
    doc.save(OUT / "plain.docx")

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    pie = CategoryChartData()
    pie.categories = ["Salaries", "Rent", "Travel", "Software"]
    pie.add_series("Budget", (62, 18, 7, 13))
    slide.shapes.add_chart(XL_CHART_TYPE.PIE, Inches(1), Inches(1), Inches(5), Inches(4), pie)
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    months = CategoryChartData()
    months.categories = ["2025-%02d" % m for m in range(1, 13)] + ["2026-%02d" % m for m in range(1, 13)]
    months.add_series("Backlog", [round(400 + 30 * (i % 7) - 12 * i, 1) for i in range(24)])
    months.add_series("Closed", [round(-50 + 9 * i, 1) for i in range(24)])
    slide.shapes.add_chart(XL_CHART_TYPE.LINE, Inches(0.5), Inches(1), Inches(9), Inches(5), months)
    prs.save(OUT / "edge-charts.pptx")


# --- PDF and HTML ---------------------------------------------------------------
def pdf_without_tables():
    content = b"BT /F1 12 Tf 72 720 Td (A one-page memo with no tables, comments or images.) Tj ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.7\n")
    offsets = []
    for n, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % n + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    (OUT / "memo.pdf").write_bytes(bytes(out))


write("bare.html", "<p>hello</p>")
office()
pdf_without_tables()
print("ok")
