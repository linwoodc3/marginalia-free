# Office Open XML helpers (docx/pptx/xlsx) for the Office tools. Assembled
# after tool_common.py, which provides emit/fail/warn/run/cap.
import posixpath
import re
import zipfile
import zlib

try:
    from lxml import etree
except Exception as exc:  # pragma: no cover - environment problem, reported to the agent
    fail("missing_package", "lxml is not importable in the analysis Python: %s" % exc, "Run the analysis setup again (npm run setup:analysis-python) or install lxml in the registered Python.", "setup")

NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
    "c": "http://schemas.openxmlformats.org/drawingml/2006/chart",
    "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "pr": "http://schemas.openxmlformats.org/package/2006/relationships",
    "w14": "http://schemas.microsoft.com/office/word/2010/wordml",
    "w15": "http://schemas.microsoft.com/office/word/2012/wordml",
    "w16cid": "http://schemas.microsoft.com/office/word/2016/wordml/cid",
    "w16cex": "http://schemas.microsoft.com/office/word/2018/wordml/cex",
    "cp": "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
    "dc": "http://purl.org/dc/elements/1.1/",
    "dcterms": "http://purl.org/dc/terms/",
    "v": "urn:schemas-microsoft-com:vml",
    "o": "urn:schemas-microsoft-com:office:office",
}
W = NS["w"]
R = NS["r"]

# Refuse to inflate any single zip member past this size: a crafted file can
# claim a tiny compressed size and expand to gigabytes.
MAX_MEMBER_BYTES = 300 * 1024 * 1024

_PARSER = etree.XMLParser(resolve_entities=False, no_network=True, huge_tree=False, remove_blank_text=False)


def q(prefix, tag):
    return "{%s}%s" % (NS[prefix], tag)


def local(el):
    tag = el.tag
    if not isinstance(tag, str):
        return ""
    return tag.rsplit("}", 1)[-1]


def ns_of(el):
    tag = el.tag
    if not isinstance(tag, str) or not tag.startswith("{"):
        return ""
    return tag[1:].split("}", 1)[0]




class PartError(Exception):
    """One part inside the file can't be read; the rest of the file may be fine."""


class Package:
    """An Office Open XML zip package (docx/pptx/xlsx and their macro/template variants)."""

    def __init__(self, path):
        try:
            self.zip = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError, EOFError):
            fail("damaged_file", "%s is damaged and cannot be opened as an Office file." % path, "Open it in Office (which can often repair it), Save As a fresh copy, and try again.")
        self.names = set(self.zip.namelist())
        self._xml_cache = {}
        self._rels_cache = {}
        self.main_part = self._find_main_part()
        main_dir = self.main_part.split("/", 1)[0] if self.main_part else ""
        self.kind = {"word": "docx", "ppt": "pptx", "xl": "xlsx"}.get(main_dir, "unknown")
        if self.kind == "unknown":
            mimetype = self._small_text("mimetype")
            if mimetype.startswith("application/vnd.oasis.opendocument"):
                fail("opendocument", "%s is an OpenDocument file saved with an Office extension." % path, "Open it and Save As a Word, PowerPoint or Excel file, then use that copy.")
            fail("not_office", "%s is a zip file but not a Word, PowerPoint or Excel document." % path, "Check that it opens in Office; if it does, Save As a fresh copy and try again.")
        if self.main_part not in self.names:
            fail("damaged_file", "%s is missing its main document part." % path, "Open it in Office (which can often repair it), Save As a fresh copy, and try again.")
        root = self.xml(self.main_part)
        if root is None:
            fail("damaged_file", "The main content of %s is damaged and cannot be read." % path, "Open it in Office (which can often repair it), Save As a fresh copy, and try again.")
        if ns_of(root).startswith("http://purl.oclc.org/ooxml/"):
            # "Strict Open XML" uses different XML namespaces; reading it as
            # the usual format would silently find nothing, so stop instead.
            fail("strict_format", "%s was saved in the 'Strict Open XML' format, which this tool does not read." % path, "Open it in Office and Save As the standard format (for example 'Word Document (*.docx)'), then try again.")

    def _small_text(self, name):
        try:
            return self.zip.read(name)[:200].decode("ascii", "replace") if name in self.names else ""
        except Exception:
            return ""

    def _find_main_part(self):
        for rel in self.rels("").values():
            if rel["type"].endswith("/officeDocument"):
                return rel["target"]
        for candidate in ("word/document.xml", "ppt/presentation.xml", "xl/workbook.xml"):
            if candidate in self.names:
                return candidate
        return None

    def read(self, name):
        """Bytes of one part. Raises PartError (with a readable reason) if the part is damaged."""
        info = self.zip.getinfo(name)
        if info.file_size > MAX_MEMBER_BYTES:
            raise PartError("%s is too large to read safely (%d MB)" % (name, info.file_size // (1024 * 1024)))
        try:
            return self.zip.read(name)
        except (zipfile.BadZipFile, zlib.error, EOFError) as exc:
            raise PartError("%s is damaged (%s)" % (name, exc))
        except (RuntimeError, NotImplementedError) as exc:
            raise PartError("%s cannot be read (%s)" % (name, exc))

    def xml(self, name):
        if name not in self._xml_cache:
            if name not in self.names:
                self._xml_cache[name] = None
            else:
                try:
                    self._xml_cache[name] = etree.fromstring(self.read(name), _PARSER)
                except PartError as exc:
                    warn(str(exc))
                    self._xml_cache[name] = None
                except etree.XMLSyntaxError as exc:
                    warn("%s is damaged (invalid XML: %s); its contents were skipped" % (name, exc))
                    self._xml_cache[name] = None
        return self._xml_cache[name]

    def rels(self, part):
        """rId -> {type, target, external} for a part ('' = the package root)."""
        if part in self._rels_cache:
            return self._rels_cache[part]
        directory, base = posixpath.split(part)
        rels_name = posixpath.join(directory, "_rels", base + ".rels") if part else "_rels/.rels"
        result = {}
        root = self.xml(rels_name)
        if root is not None:
            for rel in root.iter(q("pr", "Relationship")):
                rid = rel.get("Id")
                target = rel.get("Target") or ""
                external = rel.get("TargetMode") == "External"
                if not external:
                    if target.startswith("/"):
                        target = target.lstrip("/")
                    else:
                        target = posixpath.normpath(posixpath.join(directory, target))
                result[rid] = {"type": rel.get("Type") or "", "target": target, "external": external}
        self._rels_cache[part] = result
        return result

    def related(self, part, type_suffix):
        return [rel for rel in self.rels(part).values() if rel["type"].endswith(type_suffix)]

    def core_properties(self):
        root = self.xml("docProps/core.xml")
        if root is None:
            return {}
        fields = {
            "creator": q("dc", "creator"),
            "lastModifiedBy": q("cp", "lastModifiedBy"),
            "created": q("dcterms", "created"),
            "modified": q("dcterms", "modified"),
            "revision": q("cp", "revision"),
            "title": q("dc", "title"),
        }
        out = {}
        for key, tag in fields.items():
            el = root.find(tag)
            if el is not None and (el.text or "").strip():
                out[key] = el.text.strip()
        return out


# ---------------------------------------------------------------------------
# Word text and locations
# ---------------------------------------------------------------------------

def word_text(el, include_deleted=True):
    """Visible text of a Word XML subtree, in document order."""
    out = []
    for node in el.iter():
        if ns_of(node) != W:
            continue
        tag = local(node)
        if tag == "t":
            out.append(node.text or "")
        elif tag == "delText" and include_deleted:
            out.append(node.text or "")
        elif tag == "tab":
            out.append("\t")
        elif tag in ("br", "cr"):
            out.append("\n")
        elif tag == "noBreakHyphen":
            out.append("-")
        elif tag == "drawing":
            out.append("[image]")
    return "".join(out)


class WordLocator:
    """Paragraph number, nearest heading and table cell for elements in a Word part."""

    def __init__(self, pkg):
        self.pkg = pkg
        self.heading_styles = self._heading_styles()
        self._parts = {}

    def _heading_styles(self):
        styles = {}
        root = self.pkg.xml("word/styles.xml")
        if root is None:
            return styles
        for style in root.iter(q("w", "style")):
            style_id = style.get(q("w", "styleId"))
            name_el = style.find(q("w", "name"))
            name = (name_el.get(q("w", "val")) if name_el is not None else "") or ""
            outline = style.find("%s/%s" % (q("w", "pPr"), q("w", "outlineLvl")))
            if re.match(r"^heading\s*\d", name, re.I) or name.lower() == "title" or outline is not None:
                styles[style_id] = name
        return styles

    def _index(self, part):
        if part in self._parts:
            return self._parts[part]
        root = self.pkg.xml(part)
        paragraphs = {}
        tables = {}
        if root is not None:
            heading = None
            for number, para in enumerate(root.iter(q("w", "p")), start=1):
                if self._is_heading(para):
                    text = word_text(para, include_deleted=False).strip()
                    if text:
                        heading = text
                    paragraphs[para] = (number, heading)
                else:
                    paragraphs[para] = (number, heading)
            for number, table in enumerate(root.iter(q("w", "tbl")), start=1):
                tables[table] = number
        self._parts[part] = (paragraphs, tables)
        return self._parts[part]

    def _is_heading(self, para):
        ppr = para.find(q("w", "pPr"))
        if ppr is None:
            return False
        if ppr.find(q("w", "outlineLvl")) is not None:
            return True
        style = ppr.find(q("w", "pStyle"))
        return style is not None and style.get(q("w", "val")) in self.heading_styles

    def paragraph_of(self, el):
        if local(el) == "p" and ns_of(el) == W:
            return el
        for anc in el.iterancestors(q("w", "p")):
            return anc
        return None

    def locate(self, part, el):
        paragraphs, tables = self._index(part)
        para = self.paragraph_of(el)
        number, heading = paragraphs.get(para, (None, None)) if para is not None else (None, None)
        if para is None:
            # Row/cell-level changes sit outside any paragraph; borrow the heading
            # from the first paragraph after them so the location still reads well.
            following = next(iter(el.iterdescendants(q("w", "p"))), None)
            if following is None:
                for tr in el.iterancestors(q("w", "tr")):
                    following = next(iter(tr.iterdescendants(q("w", "p"))), None)
                    break
            if following is not None:
                heading = paragraphs.get(following, (None, None))[1]
        loc = {"part": word_part_label(part), "paragraph": number, "heading": heading, "table": None}
        cell = next(iter(el.iterancestors(q("w", "tc"))), None) if local(el) != "tc" else el
        row = next(iter(el.iterancestors(q("w", "tr"))), None) if local(el) != "tr" else el
        table = next(iter(el.iterancestors(q("w", "tbl"))), None)
        if table is not None:
            rows = [child for child in table if local(child) == "tr"]
            row_number = rows.index(row) + 1 if row is not None and row in rows else None
            cell_number = None
            if cell is not None and row is not None:
                cells = [child for child in row if local(child) == "tc"]
                cell_number = cells.index(cell) + 1 if cell in cells else None
            loc["table"] = {"table": tables.get(table), "row": row_number, "cell": cell_number}
        return loc


def word_part_label(part):
    base = posixpath.basename(part)
    if base == "document.xml":
        return "body"
    stem = base.rsplit(".", 1)[0]
    match = re.match(r"^(header|footer)(\d*)$", stem)
    if match:
        return "%s %s" % (match.group(1), match.group(2) or "1")
    return stem


def word_content_parts(pkg):
    """Main document first, then headers, footers, footnotes and endnotes."""
    parts = [pkg.main_part]
    for suffix in ("/header", "/footer", "/footnotes", "/endnotes"):
        for rel in pkg.related(pkg.main_part, suffix):
            if not rel["external"] and rel["target"] in pkg.names and rel["target"] not in parts:
                parts.append(rel["target"])
    return parts


# ---------------------------------------------------------------------------
# Placements: where an embedded image or chart appears
# ---------------------------------------------------------------------------

def slide_numbers(pkg):
    """Slide part name -> 1-based position in the deck (file names don't follow slide order)."""
    numbers = {}
    root = pkg.xml(pkg.main_part)
    rels = pkg.rels(pkg.main_part)
    lst = root.find(q("p", "sldIdLst")) if root is not None else None
    if lst is None:
        return numbers
    for number, sld in enumerate(lst, start=1):
        rel = rels.get(sld.get(q("r", "id")))
        if rel:
            numbers[rel["target"]] = number
    return numbers


def column_letter(index):
    letters = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        letters = chr(65 + rem) + letters
    return letters


class PlacementLocator:
    """Describes where a drawing element (picture, chart) sits in a docx/pptx/xlsx."""

    def __init__(self, pkg):
        self.pkg = pkg
        self.word = WordLocator(pkg) if pkg.kind == "docx" else None
        self.slide_numbers = slide_numbers(pkg) if pkg.kind == "pptx" else {}
        self.drawing_sheets = self._drawing_sheets() if pkg.kind == "xlsx" else {}

    def _drawing_sheets(self):
        mapping = {}
        root = self.pkg.xml(self.pkg.main_part)
        rels = self.pkg.rels(self.pkg.main_part)
        if root is None:
            return mapping
        for sheet in root.iter(q("s", "sheet")):
            rel = rels.get(sheet.get(q("r", "id")))
            if not rel:
                continue
            for drawing in self.pkg.related(rel["target"], "/drawing"):
                mapping[drawing["target"]] = sheet.get("name")
        return mapping

    def container(self, el):
        """The shape/frame element that carries the name, alt text and size."""
        for anc in el.iterancestors():
            if ns_of(anc) == NS["wp"] and local(anc) in ("inline", "anchor"):
                return anc
        for anc in el.iterancestors():
            if local(anc) in ("pic", "graphicFrame", "sp") and ns_of(anc) in (NS["p"], NS["xdr"]):
                return anc
        for anc in el.iterancestors():
            if local(anc) == "shape" and ns_of(anc) == NS["v"]:
                return anc
        for anc in el.iterancestors():
            if local(anc) == "pic":
                return anc
        return None

    def shape_info(self, el):
        box = self.container(el)
        info = {"name": None, "altText": None, "title": None, "decorative": False, "displayedCm": None}
        if box is None:
            return info
        if ns_of(box) == NS["v"]:
            info["name"] = box.get("id")
            info["altText"] = box.get("alt") or None
            imagedata = el if local(el) == "imagedata" else None
            if imagedata is not None:
                info["title"] = imagedata.get(q("o", "title")) or None
            return info
        props = None
        if ns_of(box) == NS["wp"]:
            props = box.find(q("wp", "docPr"))
        if props is None:
            props = next((n for n in box.iter() if local(n) == "cNvPr"), None)
        if props is not None:
            info["name"] = props.get("name") or None
            info["altText"] = (props.get("descr") or "").strip() or None
            info["title"] = (props.get("title") or "").strip() or None
            for node in props.iter():
                if local(node) == "decorative" and node.get("val") in ("1", "true"):
                    info["decorative"] = True
        extent = box.find(q("wp", "extent")) if ns_of(box) == NS["wp"] else None
        if extent is None:
            extent = next((n for n in box.iter() if local(n) == "ext" and n.get("cx") and n.get("cy")), None)
        if extent is None:
            # Excel one-cell anchors keep the size on the anchor, beside the picture.
            anchor = box.getparent()
            if anchor is not None and local(anchor) in ("oneCellAnchor", "absoluteAnchor"):
                extent = anchor.find(q("xdr", "ext"))
        if extent is not None:
            try:
                info["displayedCm"] = [round(int(extent.get("cx")) / 360000.0, 2), round(int(extent.get("cy")) / 360000.0, 2)]
            except (TypeError, ValueError):
                pass
        return info

    def locate(self, part, el):
        if self.pkg.kind == "docx" and part.startswith("word/"):
            return self.word.locate(part, el)
        if self.pkg.kind == "pptx":
            if part in self.slide_numbers:
                return {"slide": self.slide_numbers[part]}
            for prefix, label in (("ppt/slideLayouts/", "slide layout"), ("ppt/slideMasters/", "slide master"), ("ppt/notesSlides/", "speaker notes")):
                if part.startswith(prefix):
                    return {"where": label, "part": posixpath.basename(part)}
        if self.pkg.kind == "xlsx" and part in self.drawing_sheets:
            loc = {"sheet": self.drawing_sheets[part], "cell": None}
            for anc in el.iterancestors():
                if local(anc) in ("twoCellAnchor", "oneCellAnchor"):
                    start = anc.find(q("xdr", "from"))
                    if start is not None:
                        try:
                            col = int(start.findtext(q("xdr", "col")))
                            row = int(start.findtext(q("xdr", "row")))
                            loc["cell"] = "%s%d" % (column_letter(col), row + 1)
                        except (TypeError, ValueError):
                            pass
                    break
            return loc
        return {"part": part}


def find_placements(pkg, type_suffixes):
    """Every element in every XML part that references a related part of the given type(s).

    Returns (source_part, element, relationship) tuples in a stable order: the
    main document's own reading order first (pages/slides/sheets), then any
    other parts (layouts, masters, headers) by name.
    """
    ref_attrs = (q("r", "embed"), q("r", "link"), q("r", "id"))
    sources = []
    for name in sorted(pkg.names):
        if not name.endswith(".xml") or "/_rels/" in name or name.startswith("_rels/"):
            continue
        rels = pkg.rels(name)
        if any(rel["type"].endswith(type_suffixes) for rel in rels.values()):
            sources.append(name)

    content = word_content_parts(pkg) if pkg.kind == "docx" else []
    slides = slide_numbers(pkg) if pkg.kind == "pptx" else {}

    def order_key(name):
        if name in content:
            return (0, content.index(name), _natural_key(name))
        if name in slides:
            return (0, slides[name], _natural_key(name))
        return (1, 0, _natural_key(name))

    sources.sort(key=order_key)
    found = []
    for name in sources:
        root = pkg.xml(name)
        if root is None:
            continue
        rels = pkg.rels(name)
        for el in root.iter():
            if not isinstance(el.tag, str):
                continue
            for attr in ref_attrs:
                rid = el.get(attr)
                if rid and rid in rels and rels[rid]["type"].endswith(type_suffixes):
                    found.append((name, el, rels[rid]))
                    break
    return found


def _natural_key(name):
    return [int(part) if part.isdigit() else part for part in re.split(r"(\d+)", name)]
