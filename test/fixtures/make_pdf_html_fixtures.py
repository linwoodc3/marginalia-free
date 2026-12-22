"""Build PDF and saved-web-page test files for the PDF and HTML tools.

    python make_pdf_html_fixtures.py <output dir>

The PDFs are written by hand (no PDF library is a dependency): a page with
a ruled table, a sticky-note comment and a highlight from two reviewers; a
scanned (image-only) page; and a password-protected file. Every expected
value in test/fileAnalysisTools.test.mjs comes from this file.
"""
import sys
import zlib
from pathlib import Path

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)


def build_pdf(objects, trailer_extra=""):
    """objects: list of bytes bodies for objects 1..n. Returns a valid PDF with an xref table."""
    out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    for offset in offsets:
        out += b"%010d 00000 n \n" % offset
    out += b"trailer\n<< /Size %d /Root 1 0 R /Info 2 0 R %s>>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, trailer_extra.encode(), xref)
    return bytes(out)


def stream(data, extra=b""):
    return b"<< /Length %d %s>>\nstream\n" % (len(data), extra) + data + b"\nendstream"


def table_content():
    rows = [["Region", "Cases", "Change"], ["North", "120", "+4%"], ["South", "95", "-2%"], ["West", "143", "+11%"]]
    ops = ["BT /F1 16 Tf 72 740 Td (Quarterly results) Tj ET", "BT /F1 11 Tf 72 715 Td (Cases rose in the West while the South fell.) Tj ET"]
    x0, top, cw, rh = 72, 680, 120, 22
    for r, row in enumerate(rows):
        for c, cell in enumerate(row):
            x, y = x0 + c * cw, top - (r + 1) * rh
            ops.append("%d %d %d %d re S" % (x, y, cw, rh))
            ops.append("BT /F1 10 Tf %d %d Td (%s) Tj ET" % (x + 6, y + 7, cell))
    return "\n".join(ops).encode()


def reviewed_pdf():
    scan = bytes([200 - (i % 50) for i in range(64 * 64)])
    objects = [
        b"<< /Type /Catalog /Pages 3 0 R >>",
        b"<< /Title (Quarterly results) /Author (Data team) /Creator (Word) /Producer (Test PDF writer) /CreationDate (D:20260901090000Z) >>",
        b"<< /Type /Pages /Kids [4 0 R 8 0 R] /Count 2 >>",
        b"<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> /Annots [7 0 R 10 0 R 11 0 R] >>",
        stream(table_content()),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Type /Annot /Subtype /Text /Rect [300 700 320 720] /T (Erin) /Contents (Is 143 the final West figure?) /M (D:20260902100000Z) >>",
        b"<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents 9 0 R /Resources << /XObject << /Im1 12 0 R >> >> >>",
        stream(b"q 400 0 0 400 100 200 cm /Im1 Do Q"),
        b"<< /Type /Annot /Subtype /Highlight /Rect [70 710 330 728] /QuadPoints [70 728 330 728 70 710 330 710] /T (Frank) /Contents (Source for this claim?) /M (D:20260903110000Z) >>",
        b"<< /Type /Annot /Subtype /Link /Rect [72 100 200 112] /A << /S /URI /URI (https://example.org/report) >> >>",
        stream(scan, b"/Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 8 "),
    ]
    (OUT / "reviewed.pdf").write_bytes(build_pdf(objects))


def protected_pdf():
    objects = [
        b"<< /Type /Catalog /Pages 3 0 R >>",
        b"<< /Producer (Test) >>",
        b"<< /Type /Pages /Kids [4 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents 5 0 R >>",
        stream(zlib.compress(b"BT ET")),
        b"<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <" + b"11" * 32 + b"> /U <" + b"22" * 32 + b"> >>",
    ]
    (OUT / "protected.pdf").write_bytes(build_pdf(objects, "/Encrypt 6 0 R /ID [<0123456789abcdef0123456789abcdef> <0123456789abcdef0123456789abcdef>] "))


ARTICLE = """<!DOCTYPE html>
<!-- saved from url=(0038)https://example.org/news/water-report -->
<html lang="en"><head><meta charset="utf-8">
<title>Water report | Example News</title>
<meta name="author" content="Dana Reyes">
<meta property="article:published_time" content="2026-08-14T09:30:00Z">
<meta property="og:site_name" content="Example News">
<meta name="description" content="Reservoir levels fell for a third year.">
<link rel="canonical" href="https://example.org/news/water-report">
<script>var tracking = "ignore me";</script>
</head><body>
<nav><a href="/">Home</a> <a href="/news">News</a></nav>
<header><p>Subscribe for updates</p></header>
<article>
<h1>Reservoirs fall for a third year</h1>
<p>Reservoir levels across the region fell again this summer, according to figures released on Thursday.</p>
<h2>What the figures show</h2>
<p>The largest drop was in the north, where storage is now at 41% of capacity. <a href="https://data.example.gov/reservoirs">Full data</a>.</p>
<table><tr><th>Region</th><th>Capacity used</th></tr><tr><td>North</td><td>41%</td></tr><tr><td>South</td><td>63%</td></tr><tr><td>East</td><td>58%</td></tr></table>
<img src="chart.png">
<p>Officials said restrictions would stay in place <a href="/news/restrictions">until spring</a>.</p>
</article>
<footer><p>Copyright Example News</p></footer>
</body></html>"""


def html_files():
    (OUT / "article.html").write_text(ARTICLE, encoding="utf-8")
    mhtml = (
        "From: <Saved by Blink>\r\n"
        "Snapshot-Content-Location: https://example.org/news/water-report\r\n"
        "Subject: Water report\r\n"
        "Date: Fri, 15 Aug 2026 10:00:00 -0000\r\n"
        "MIME-Version: 1.0\r\n"
        'Content-Type: multipart/related; type="text/html"; boundary="----BOUNDARY"\r\n\r\n'
        "------BOUNDARY\r\n"
        "Content-Type: text/html\r\n"
        "Content-Location: https://example.org/news/water-report\r\n"
        "Content-Transfer-Encoding: 8bit\r\n\r\n"
        + ARTICLE.replace("\n", "\r\n")
        + "\r\n------BOUNDARY--\r\n"
    )
    (OUT / "article.mhtml").write_bytes(mhtml.encode("utf-8"))


reviewed_pdf()
protected_pdf()
html_files()
print("ok")
