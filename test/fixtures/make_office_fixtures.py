"""Build Office test files for the Office analysis tools.

    python make_office_fixtures.py <output dir>

Writes revisions.docx, deck.pptx and workbook.xlsx. Libraries create the
base documents; tracked changes, comment threading and a stale chart are
then written into the XML directly, because no library writes those. Every
expected value in test/fileAnalysisTools.test.mjs comes from this file.
"""
import io
import re
import sys
import zipfile
from pathlib import Path

from PIL import Image

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)

W14 = "http://schemas.microsoft.com/office/word/2010/wordml"
W15 = "http://schemas.microsoft.com/office/word/2012/wordml"


def png_bytes(color, size=(40, 30)):
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "PNG")
    return buf.getvalue()


def jpeg_with_gps():
    img = Image.new("RGB", (64, 48), (200, 30, 30))
    exif = Image.Exif()
    exif[271] = "TestCam"
    exif[272] = "Model 9"
    gps = exif.get_ifd(0x8825)
    gps[1] = "N"
    gps[2] = (38.0, 53.0, 24.0)
    gps[3] = "W"
    gps[4] = (77.0, 2.0, 0.0)
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def rewrite_zip(path, edits, additions=None):
    """Apply {member: fn(str) -> str} edits and add new members, in place."""
    src = zipfile.ZipFile(path)
    members = {name: src.read(name) for name in src.namelist()}
    src.close()
    for name, fn in edits.items():
        members[name] = fn(members[name].decode("utf-8")).encode("utf-8")
    for name, data in (additions or {}).items():
        members[name] = data.encode("utf-8") if isinstance(data, str) else data
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as dst:
        for name, data in members.items():
            dst.writestr(name, data)


def replace_run(xml, marker, replacement):
    pattern = re.compile(r"<w:r>(?:(?!</w:r>).)*?%s(?:(?!</w:r>).)*?</w:r>" % re.escape(marker), re.S)
    new, count = pattern.subn(replacement, xml, count=1)
    assert count == 1, marker
    return new


# ---------------------------------------------------------------------------
# revisions.docx
# ---------------------------------------------------------------------------

def build_docx():
    from docx import Document
    from docx.shared import Cm

    doc = Document()
    doc.add_heading("Budget", level=1)
    para = doc.add_paragraph()
    anchor_run = para.add_run("Total cost")
    para.add_run("@@REV1@@")
    doc.add_paragraph("@@REV2@@")
    doc.add_heading("Staffing", level=1)
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Role"
    table.cell(0, 1).text = "Count"
    table.cell(1, 0).text = "Analyst"
    table.cell(1, 1).text = "@@REV3@@"
    doc.add_heading("Figures", level=1)
    blue = io.BytesIO(png_bytes((20, 60, 200)))
    doc.add_picture(blue, width=Cm(4))
    doc.add_picture(io.BytesIO(png_bytes((20, 60, 200))), width=Cm(2))  # same bytes: one image, two placements
    doc.add_picture(io.BytesIO(jpeg_with_gps()), width=Cm(3))

    doc.add_comment(anchor_run, text="Source?", author="Erin", initials="E")
    doc.add_comment(anchor_run, text="Finance sheet, tab 2", author="Frank", initials="F")
    risk_para = doc.paragraphs[2]
    doc.add_comment(risk_para.runs, text="Reword", author="Erin", initials="E")
    path = OUT / "revisions.docx"
    doc.save(path)

    rev1 = (
        '<w:r><w:t xml:space="preserve"> is </w:t></w:r>'
        '<w:del w:id="101" w:author="Bob" w:date="2026-09-01T10:00:00Z"><w:r><w:delText>$4.2M</w:delText></w:r></w:del>'
        '<w:ins w:id="102" w:author="Bob" w:date="2026-09-01T10:00:00Z"><w:r><w:t>$4.5M</w:t></w:r></w:ins>'
        '<w:r><w:t xml:space="preserve"> this year.</w:t></w:r>'
        '<w:ins w:id="103" w:author="Alice" w:date="2026-09-02T09:00:00Z"><w:r><w:t xml:space="preserve"> Pending </w:t></w:r></w:ins>'
        '<w:ins w:id="104" w:author="Alice" w:date="2026-09-02T09:05:00Z"><w:r><w:t>approval.</w:t></w:r></w:ins>'
    )
    rev2 = (
        '<w:r><w:rPr><w:b/><w:rPrChange w:id="105" w:author="Carol" w:date="2026-09-03T08:00:00Z"><w:rPr/></w:rPrChange></w:rPr>'
        '<w:t>Key risk</w:t></w:r>'
    )
    rev3 = (
        '<w:r><w:t xml:space="preserve">4 </w:t></w:r>'
        '<w:del w:id="106" w:author="Dana" w:date="2026-09-04T12:00:00Z"><w:r><w:delText>(was 6)</w:delText></w:r></w:del>'
    )

    def edit_document(xml):
        xml = replace_run(xml, "@@REV1@@", rev1)
        xml = replace_run(xml, "@@REV2@@", rev2)
        xml = replace_run(xml, "@@REV3@@", rev3)
        # Alt text on the first placed picture only.
        xml = xml.replace('descr=""', "", 1)
        return re.sub(r'(<wp:docPr id="\d+" name="[^"]*")', r'\1 descr="Blue status bar"', xml, count=1)

    def edit_comments(xml):
        if "xmlns:w14=" not in xml:
            xml = xml.replace("<w:comments ", '<w:comments xmlns:w14="%s" ' % W14, 1)
        counter = iter(range(1, 100))

        def tag_para(match):
            return '<w:p w14:paraId="0000000%d"%s' % (next(counter), match.group(1))
        return re.sub(r"<w:p(\s|>)", tag_para, xml)

    def edit_settings(xml):
        return re.sub(r"(<w:settings[^>]*>)", r"\1<w:trackRevisions/>", xml, count=1)

    def edit_rels(xml):
        return xml.replace(
            "</Relationships>",
            '<Relationship Id="rIdX1" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/></Relationships>',
        )

    def edit_types(xml):
        return xml.replace(
            "</Types>",
            '<Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/></Types>',
        )

    # Comment 0 (Erin) has Frank's reply (comment 1); comment 2 (Erin) is resolved.
    extended = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w15:commentsEx xmlns:w15="%s">'
        '<w15:commentEx w15:paraId="00000001" w15:done="0"/>'
        '<w15:commentEx w15:paraId="00000002" w15:paraIdParent="00000001" w15:done="0"/>'
        '<w15:commentEx w15:paraId="00000003" w15:done="1"/>'
        "</w15:commentsEx>" % W15
    )
    rewrite_zip(
        path,
        {
            "word/document.xml": edit_document,
            "word/comments.xml": edit_comments,
            "word/settings.xml": edit_settings,
            "word/_rels/document.xml.rels": edit_rels,
            "[Content_Types].xml": edit_types,
        },
        {"word/commentsExtended.xml": extended},
    )


# ---------------------------------------------------------------------------
# deck.pptx: slide 1 picture with alt text, slide 2 a chart whose stored
# numbers no longer match its embedded workbook (a "stale" chart).
# ---------------------------------------------------------------------------

def build_pptx():
    from pptx import Presentation
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE
    from pptx.util import Inches

    prs = Presentation()
    blank = prs.slide_layouts[6]
    slide1 = prs.slides.add_slide(blank)
    pic = slide1.shapes.add_picture(io.BytesIO(png_bytes((0, 150, 0))), Inches(1), Inches(1))
    pic._element.nvPicPr.cNvPr.set("descr", "Green box")
    slide2 = prs.slides.add_slide(blank)
    data = CategoryChartData()
    data.categories = ["Q1", "Q2", "Q3"]
    data.add_series("Revenue", (10, 12, 15))
    graphic = slide2.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(1), Inches(1), Inches(6), Inches(4), data)
    graphic.chart.has_title = True
    graphic.chart.chart_title.text_frame.text = "Quarterly revenue"
    path = OUT / "deck.pptx"
    prs.save(path)

    zf = zipfile.ZipFile(path)
    chart_part = next(n for n in zf.namelist() if re.match(r"ppt/charts/chart\d+\.xml$", n))
    zf.close()

    def make_stale(xml):
        # The Q2 value the slide displays becomes 99; the workbook still says 12.
        new, count = re.subn(r'(<c:val>.*?<c:pt idx="1">\s*<c:v>)12(?:\.0)?(</c:v>)', r"\g<1>99\2", xml, count=1, flags=re.S)
        assert count == 1, "chart value not found"
        return new

    rewrite_zip(path, {chart_part: make_stale})


# ---------------------------------------------------------------------------
# workbook.xlsx: a bar chart over a data range (no stored copy of the numbers,
# as openpyxl writes it) and one image anchored at E2.
# ---------------------------------------------------------------------------

def build_xlsx():
    from openpyxl import Workbook
    from openpyxl.chart import BarChart, Reference
    from openpyxl.drawing.image import Image as XLImage

    wb = Workbook()
    ws = wb.active
    ws.title = "Data"
    ws.append(["Region", "Cases"])
    for row in (["North", 5], ["South", 7], ["West", 3]):
        ws.append(row)
    chart = BarChart()
    chart.title = "Cases by region"
    chart.add_data(Reference(ws, min_col=2, min_row=1, max_row=4), titles_from_data=True)
    chart.set_categories(Reference(ws, min_col=1, min_row=2, max_row=4))
    ws.add_chart(chart, "H2")
    img_path = OUT / "_logo.png"
    img_path.write_bytes(png_bytes((120, 120, 0)))
    ws.add_image(XLImage(str(img_path)), "E2")
    wb.save(OUT / "workbook.xlsx")
    img_path.unlink()


# ---------------------------------------------------------------------------
# Bad inputs: files a user could plausibly hand the tools. Each should come
# back as a clear "problem with the file" (or a partial result with a
# warning), never as a crash or a hang.
# ---------------------------------------------------------------------------

def build_bad_inputs():
    bad = OUT / "bad"
    bad.mkdir(exist_ok=True)
    good_docx = (OUT / "revisions.docx").read_bytes()

    (bad / "empty.docx").write_bytes(b"")
    (bad / "truncated.docx").write_bytes(good_docx[: len(good_docx) // 2])
    (bad / "renamed-pdf.docx").write_bytes(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<<>>\nendobj\n")
    (bad / "web-page.xlsx").write_bytes(b"<html><body><table><tr><td>1</td></tr></table></body></html>")
    (bad / "zeros.docx").write_bytes(b"\x00" * 4096)
    ole = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 504
    (bad / "old-format.docx").write_bytes(ole + "WordDocument".encode("utf-16le") + b"\x00" * 512)
    (bad / "password.docx").write_bytes(ole + "EncryptionInfo".encode("utf-16le") + b"\x00" * 64 + "EncryptedPackage".encode("utf-16le") + b"\x00" * 512)
    (bad / "labelled.docx").write_bytes(
        ole + "EncryptedPackage".encode("utf-16le") + b"\x00" * 64 + "\x06DataSpaces".encode("utf-16le") + b"\x00" * 64 + "DRMEncryptedTransform".encode("utf-16le") + b"\x00" * 512
    )
    (bad / "~$revisions.docx").write_bytes(b"\x05Erin" + b"\x00" * 157)
    (bad / "folder.docx").mkdir(exist_ok=True)

    with zipfile.ZipFile(bad / "opendocument.docx", "w") as zf:
        zf.writestr("mimetype", "application/vnd.oasis.opendocument.text")
        zf.writestr("content.xml", "<office:document-content/>")
    with zipfile.ZipFile(bad / "plain-zip.docx", "w") as zf:
        zf.writestr("notes.txt", "just a zip")

    # "Strict Open XML": same structure, different namespaces.
    shutil_copy(OUT / "revisions.docx", bad / "strict.docx")
    rewrite_zip(bad / "strict.docx", {
        "word/document.xml": lambda xml: xml.replace(
            "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
            "http://purl.oclc.org/ooxml/wordprocessingml/main",
        ),
    })

    # One chart's XML is broken; the deck's other content is fine.
    shutil_copy(OUT / "deck.pptx", bad / "broken-chart.pptx")
    zf = zipfile.ZipFile(bad / "broken-chart.pptx")
    chart_part = next(n for n in zf.namelist() if re.match(r"ppt/charts/chart\d+\.xml$", n))
    zf.close()
    rewrite_zip(bad / "broken-chart.pptx", {chart_part: lambda xml: xml[: len(xml) // 2]})

    # One image's compressed bytes are corrupted; the other images are fine.
    damaged = bytearray(good_docx)
    zf = zipfile.ZipFile(io.BytesIO(good_docx))
    info = zf.getinfo("word/media/image2.jpg")
    zf.close()
    header_len = 30 + len(info.filename.encode()) + len(info.extra)
    data_start = info.header_offset + header_len
    for i in range(data_start + 10, data_start + 40):
        damaged[i] ^= 0xFF
    (bad / "damaged-image.docx").write_bytes(bytes(damaged))


# ---------------------------------------------------------------------------
# messy.xlsx / messy.csv: realistic data problems, each planted on purpose.
# ---------------------------------------------------------------------------

def build_messy_data():
    import random
    from datetime import datetime as dt
    from openpyxl import Workbook

    rng = random.Random(3)
    wb = Workbook()
    ws = wb.active
    ws.title = "Cases"
    ws.append(["Quarterly case report"])          # title row (row 1)
    ws.append(["Prepared by the data team"])      # title row (row 2)
    ws.append([])                                  # blank row (row 3)
    ws.append(["Case ID", "Region", "Amount", "Opened", "Approved", "Score", "ZIP", "", "Notes"])  # header (row 4)
    regions = ["North", "South", "West", "East"]
    for i in range(1, 41):
        region = regions[i % 4]
        if i == 5:
            region = "north "            # same label, different spelling
        if i == 9:
            region = "NORTH"
        amount = round(1000 + rng.random() * 500, 2)
        if i == 7:
            amount = "TBD"               # not a number
        if i in (11, 12):
            amount = str(amount)         # number stored as text
        if i == 15:
            amount = "#DIV/0!"           # openpyxl stores this as a real error cell
        if i == 20:
            amount = "N/A"               # placeholder
        if i == 21:
            amount = None                # blank
        opened = "%02d/%02d/2026" % ((i % 9) + 1, (i % 7) + 1)  # all <= 12: ambiguous order
        approved = "Yes" if i % 3 else "No"
        score = round(50 + rng.gauss(0, 5), 1)
        if i == 30:
            score = 990.0                # outlier (typo for 99.0)
        zipcode = "0%04d" % (2100 + i)   # leading zeros
        notes = "Follow-up call scheduled with the regional office about this case."
        row = ["C-%04d" % i, region, amount, opened, approved, score, zipcode, None, notes]
        ws.append(row)
        if i == 2:
            duplicate = list(row)
    ws.append(duplicate)                 # exact copy of case C-0002
    ws.append(["Total", None, 999999, None, None, None, None, None, None])
    wb.save(OUT / "messy.xlsx")

    lines = ["Name;Amount;When", "Café Lumière;1.5;2026-01-02", "Zoë;2.5;2026-01-03", "Ana;3,5;2026-01-04;extra", "Bo;4.5;2026-01-05"]
    (OUT / "messy.csv").write_bytes("\n".join(lines).encode("cp1252"))


def shutil_copy(src, dst):
    Path(dst).write_bytes(Path(src).read_bytes())


build_docx()
build_pptx()
build_xlsx()
build_bad_inputs()
build_messy_data()
print("ok")
