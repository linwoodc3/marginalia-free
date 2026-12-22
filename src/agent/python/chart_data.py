# marginalia_chart_data: the numbers behind every chart in a docx/pptx/xlsx,
# checked against the workbook the chart was built from when that is available.
# Requires ooxml_common.py (prepended) and ARGS = {"inputName"}.
import io

try:
    import openpyxl
except Exception as exc:  # pragma: no cover - reported, not fatal
    openpyxl = None
    OPENPYXL_ERROR = str(exc)
else:
    OPENPYXL_ERROR = None

CHART_RELS = ("/chart", "/chartEx")
MAX_POINTS = 1000
MAX_MISMATCHES = 20
CX = "http://schemas.microsoft.com/office/drawing/2014/chartex"


def c(tag):
    return q("c", tag)


def rich_text(el):
    if el is None:
        return None
    text = "".join(t.text or "" for t in el.iter(q("a", "t"))).strip()
    if text:
        return text
    cache = el.find(".//" + c("strCache"))
    if cache is not None:
        return " ".join(v.text or "" for v in cache.iter(c("v"))).strip() or None
    return None


def read_cache(el):
    """(values, formatCode, sourceRef) from a c:cat/c:val/c:tx/c:xVal/c:yVal element."""
    if el is None:
        return None, None, None
    ref_el = el.find(".//" + c("f"))
    ref = ref_el.text.strip() if ref_el is not None and ref_el.text else None
    cache = None
    for tag in ("numCache", "strCache", "numLit", "strLit", "multiLvlStrCache"):
        cache = el.find(".//" + c(tag))
        if cache is not None:
            break
    if cache is None:
        literal = el.find(c("v"))
        return ([literal.text] if literal is not None else None), None, ref
    numeric = local(cache) in ("numCache", "numLit")
    count_el = cache.find(c("ptCount"))
    try:
        count = int(count_el.get("val")) if count_el is not None else 0
    except (TypeError, ValueError):
        count = 0
    if local(cache) == "multiLvlStrCache":
        # Multi-level category labels: join the levels innermost-first per point.
        levels = cache.findall(c("lvl"))
        values = [[] for _ in range(count)]
        for level in levels:
            for pt in level.findall(c("pt")):
                idx = int(pt.get("idx", 0))
                if idx < count:
                    values[idx].append(pt.findtext(c("v")) or "")
        return [" / ".join(reversed(v)) if v else None for v in values][:MAX_POINTS], None, ref
    pts = cache.findall(c("pt"))
    count = max(count, max((int(p.get("idx", 0)) + 1 for p in pts), default=0))
    values = [None] * count
    for pt in pts:
        idx = int(pt.get("idx", 0))
        raw = pt.findtext(c("v"))
        if numeric:
            try:
                values[idx] = float(raw)
            except (TypeError, ValueError):
                values[idx] = raw
        else:
            values[idx] = raw
    fmt = cache.findtext(c("formatCode"))
    return values[:MAX_POINTS], fmt, ref


def parse_ref(ref):
    """'Sheet 1'!$B$2:$B$9 -> (sheet, min_col, min_row, max_col, max_row); None if not a single range."""
    if not ref:
        return None
    ref = ref.strip()
    if ref.startswith("(") and ref.endswith(")"):
        ref = ref[1:-1]
    if "," in ref.replace("''", ""):
        return None
    match = re.match(r"^(?:'((?:[^']|'')+)'|([^!]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$", ref)
    if not match:
        return None
    sheet = (match.group(1) or "").replace("''", "'") or match.group(2)
    from openpyxl.utils import column_index_from_string as from_openpyxl
    min_col, min_row = from_openpyxl(match.group(3)), int(match.group(4))
    max_col = from_openpyxl(match.group(5)) if match.group(5) else min_col
    max_row = int(match.group(6)) if match.group(6) else min_row
    return sheet, min_col, min_row, max_col, max_row


def workbook_values(workbook, ref):
    parsed = parse_ref(ref)
    if parsed is None:
        return None, "the chart refers to more than one range, so its source cells were not compared"
    sheet, min_col, min_row, max_col, max_row = parsed
    if sheet not in workbook.sheetnames:
        return None, "sheet '%s' is not in the source workbook" % sheet
    ws = workbook[sheet]
    values = []
    for row in ws.iter_rows(min_row=min_row, max_row=max_row, min_col=min_col, max_col=max_col, values_only=True):
        values.extend(row)
    return values[:MAX_POINTS], None


def same_value(shown, source):
    if shown is None and source in (None, ""):
        return True
    try:
        a, b = float(shown), float(source)
        return abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b))
    except (TypeError, ValueError):
        return str(shown).strip() == ("" if source is None else str(source).strip())


def values_with_check(shown, ref, workbook, workbook_note):
    """The values to report for a series plus how they relate to the source cells.

    A chart written by a program (not Excel) often carries no stored copy of
    its numbers until Excel opens and saves the file. Treating that as a
    mismatch on every point would be wrong, so read the source cells instead
    and say that is what happened.
    """
    if shown is None and ref and workbook is not None:
        source, problem = workbook_values(workbook, ref)
        if source is not None:
            return source, {"status": "read_from_source", "detail": "the chart stores no copy of its numbers (usually a file never opened in Office), so the values were read from its source cells"}
        return None, {"status": "not_compared", "detail": problem}
    return shown, compare(shown, ref, workbook, workbook_note)


def compare(shown, ref, workbook, workbook_note):
    if not ref:
        return {"status": "typed_into_chart", "detail": "the values are stored in the chart itself, not linked to cells"}
    if workbook is None:
        return {"status": "no_source", "detail": workbook_note}
    source, problem = workbook_values(workbook, ref)
    if source is None:
        return {"status": "not_compared", "detail": problem}
    mismatches = []
    for i in range(max(len(shown or []), len(source))):
        a = shown[i] if shown and i < len(shown) else None
        b = source[i] if i < len(source) else None
        if not same_value(a, b):
            mismatches.append({"point": i + 1, "chartShows": a, "sourceHas": b})
    if not mismatches:
        return {"status": "match"}
    return {"status": "mismatch", "mismatchCount": len(mismatches), "mismatches": mismatches[:MAX_MISMATCHES]}


def open_source_workbook(pkg, chart_part, input_name):
    """The workbook a chart's cell references point into, plus a note when there isn't one."""
    if openpyxl is None:
        return None, "openpyxl is not importable: %s" % OPENPYXL_ERROR
    if pkg.kind == "xlsx":
        return open_workbook(input_name), None
    embedded = [r for r in pkg.related(chart_part, "/package") if not r["external"]]
    if embedded and embedded[0]["target"] in pkg.names:
        try:
            return open_workbook(io.BytesIO(pkg.read(embedded[0]["target"]))), None
        except Exception as exc:
            return None, "the embedded workbook could not be read: %s" % exc
    linked = [r for r in pkg.rels(chart_part).values() if r["external"]]
    if linked:
        return None, "the chart is linked to an outside workbook (%s), which is not available here" % linked[0]["target"]
    return None, "the document does not contain the chart's source workbook"


_open_books = {}


def open_workbook(source):
    key = source if isinstance(source, str) else id(source)
    if key not in _open_books:
        _open_books[key] = openpyxl.load_workbook(source, data_only=True, read_only=True)
    return _open_books[key]


def bar_label(plot):
    direction = plot.find(c("barDir"))
    if direction is not None:
        return "bar" if direction.get("val") == "bar" else "column"
    return None


def parse_chart(pkg, part, input_name):
    root = pkg.xml(part)
    chart = root.find(c("chart")) if root is not None else None
    if chart is None:
        return {"title": None, "chartTypes": ["unreadable"], "axes": [], "series": []}
    title_el = chart.find(c("title"))
    auto_deleted = chart.find(c("autoTitleDeleted"))
    plot_area = chart.find(c("plotArea"))
    workbook, workbook_note = open_source_workbook(pkg, part, input_name)
    plots = []
    series_out = []
    if plot_area is not None:
        for plot in plot_area:
            name = local(plot)
            if not name.endswith("Chart"):
                continue
            kind = bar_label(plot) or name[:-5]
            grouping = plot.find(c("grouping"))
            plots.append(kind + (" (%s)" % grouping.get("val") if grouping is not None and grouping.get("val") not in (None, "standard", "clustered") else ""))
            for ser in plot.findall(c("ser")):
                name_vals, _, name_ref = read_cache(ser.find(c("tx")))
                cats, cat_fmt, cat_ref = read_cache(ser.find(c("cat")) if ser.find(c("cat")) is not None else ser.find(c("xVal")))
                vals, val_fmt, val_ref = read_cache(ser.find(c("val")) if ser.find(c("val")) is not None else ser.find(c("yVal")))
                vals, val_check = values_with_check(vals, val_ref, workbook, workbook_note)
                name = (name_vals or [None])[0]
                if name is None and name_ref and workbook is not None:
                    source_name, _ = workbook_values(workbook, name_ref)
                    name = source_name[0] if source_name else None
                entry = {
                    "name": name,
                    "chartType": kind,
                    "categories": cats,
                    "values": vals,
                    "numberFormat": val_fmt,
                    "categoriesRef": cat_ref,
                    "valuesRef": val_ref,
                    "nameRef": name_ref,
                    "sourceCheck": val_check,
                }
                if cat_ref:
                    entry["categories"], entry["categoriesCheck"] = values_with_check(cats, cat_ref, workbook, workbook_note)
                bubble = ser.find(c("bubbleSize"))
                if bubble is not None:
                    entry["bubbleSizes"] = read_cache(bubble)[0]
                series_out.append(entry)
    axes = []
    if plot_area is not None:
        for axis in plot_area:
            if local(axis) in ("catAx", "valAx", "dateAx", "serAx"):
                axes.append({
                    "axis": {"catAx": "category", "valAx": "value", "dateAx": "date", "serAx": "series"}[local(axis)],
                    "position": (axis.find(c("axPos")).get("val") if axis.find(c("axPos")) is not None else None),
                    "title": rich_text(axis.find(c("title"))),
                    "numberFormat": axis.find(c("numFmt")).get("formatCode") if axis.find(c("numFmt")) is not None else None,
                })
    title = rich_text(title_el)
    if title is None and (auto_deleted is None or auto_deleted.get("val") in ("0", "false")) and len(series_out) == 1:
        title = series_out[0]["name"]
    return {"title": title, "chartTypes": plots, "axes": axes, "series": series_out}


def parse_chart_ex(pkg, part):
    """Newer chart types (waterfall, treemap, sunburst, histogram, box & whisker, funnel)."""
    root = pkg.xml(part)
    if root is None:
        return {"title": None, "chartTypes": ["unreadable"], "axes": [], "series": []}
    data_blocks = {}
    for data in root.iter("{%s}data" % CX):
        dims = []
        for dim in data:
            if local(dim) not in ("strDim", "numDim"):
                continue
            ref = dim.findtext("{%s}f" % CX)
            values = []
            for level in dim.findall("{%s}lvl" % CX):
                for pt in level.findall("{%s}pt" % CX):
                    raw = pt.text
                    if local(dim) == "numDim":
                        try:
                            raw = float(raw)
                        except (TypeError, ValueError):
                            pass
                    values.append(raw)
                break
            dims.append({"role": dim.get("type"), "ref": ref, "values": values[:MAX_POINTS]})
        data_blocks[data.get("id")] = dims
    series_out = []
    for ser in root.iter("{%s}series" % CX):
        data_id = ser.find("{%s}dataId" % CX)
        name = "".join(v.text or "" for v in ser.iter("{%s}v" % CX)) or None
        series_out.append({
            "name": name,
            "chartType": ser.get("layoutId"),
            "dimensions": data_blocks.get(data_id.get("val") if data_id is not None else None, []),
            "sourceCheck": {"status": "not_compared", "detail": "newer chart types are reported as stored, without a source-cell comparison"},
        })
    title = "".join(t.text or "" for t in root.iter(q("a", "t"))).strip() or None
    return {"title": title, "chartTypes": sorted({s["chartType"] or "chartEx" for s in series_out}), "axes": [], "series": series_out}


def main():
    pkg = Package(ARGS["inputName"])
    locator = PlacementLocator(pkg)
    charts = {}
    for part, el, rel in find_placements(pkg, CHART_RELS):
        if rel["external"] or rel["target"] not in pkg.names:
            continue
        target = rel["target"]
        if target not in charts:
            try:
                parsed = parse_chart_ex(pkg, target) if rel["type"].endswith("/chartEx") else parse_chart(pkg, target, ARGS["inputName"])
            except Exception as exc:
                warn("chart %s could not be read (%s: %s)" % (target, type(exc).__name__, exc))
                parsed = {"title": None, "chartTypes": ["unreadable"], "axes": [], "series": []}
            charts[target] = dict({"n": len(charts) + 1, "part": target, "placements": []}, **parsed)
        info = locator.shape_info(el)
        charts[target]["placements"].append(dict(locator.locate(part, el), name=info["name"], altText=info["altText"]))

    chart_list = sorted(charts.values(), key=lambda ch: ch["n"])
    statuses = [s["sourceCheck"]["status"] for ch in chart_list for s in ch["series"]]
    emit({
        "ok": True,
        "file": ARGS["inputName"],
        "kind": pkg.kind,
        "summary": {
            "charts": len(chart_list),
            "series": len(statuses),
            "seriesMatchingSource": statuses.count("match"),
            "seriesNotMatchingSource": statuses.count("mismatch"),
            "seriesReadFromSource": statuses.count("read_from_source"),
            "seriesWithoutSource": len(statuses) - statuses.count("match") - statuses.count("mismatch") - statuses.count("read_from_source"),
        },
        "charts": chart_list,
        "notes": ([
            "No charts were found. A chart pasted as a picture is an image, not a chart, and has no numbers to read; use marginalia_extract_images to get it."
        ] if not chart_list else []) + [
            "'values' are the numbers the chart displays (Office stores a copy inside the chart).",
            "sourceCheck compares them with the cells the chart points to. A mismatch usually means the data changed and the chart was never refreshed.",
            "For .xlsx files, formula cells are compared using the result Excel last saved; a file never opened in Excel may have no saved results.",
        ],
    })


run(main)
