# marginalia_describe_data / marginalia_data_report: what is in a table, in
# plain terms. Requires tool_common.py (prepended) and
# ARGS = {"inputName", "sheet"?, "headerRow"?, "report"?, "folderName"?}.
#
# Reads every cell as written (nothing is coerced by a library's guess),
# then decides each column's type from its values, so the report can say
# exactly which values didn't fit ("3 entries in Amount aren't numbers:
# 'TBD', 'see note'") instead of silently turning them into blanks.
import csv
import io
import math
import os
import re
from collections import Counter
from datetime import date, datetime, time

try:
    import numpy as np
    import pandas as pd
except Exception as exc:  # pragma: no cover - environment problem
    fail("missing_package", "numpy/pandas are not importable in the analysis Python: %s" % exc, "Run the analysis setup again (npm run setup:analysis-python).", "setup")

try:
    from rapidfuzz import fuzz
except Exception:  # optional: near-duplicate labels are skipped without it
    fuzz = None

MAX_ROWS = 2_000_000
MISSING_TOKENS = {"", "na", "n/a", "nan", "null", "none", "nil", "-", "--", "---", "?", "missing", "not available", "unknown", "(blank)", "blank", ".", "n.a.", "#n/a"}
EXCEL_ERRORS = {"#N/A", "#VALUE!", "#DIV/0!", "#REF!", "#NAME?", "#NUM!", "#NULL!", "#SPILL!", "#CALC!", "#GETTING_DATA"}
BOOL_WORDS = {"yes": True, "no": False, "y": True, "n": False, "true": True, "false": False, "t": True, "f": False}
TOTAL_RE = re.compile(r"^\s*(grand\s+)?(sub-?\s*)?totals?\b|^\s*sum\b|^\s*overall\b", re.I)
ID_NAME_RE = re.compile(r"(^|[\s_\-#])(id|ids|code|no|num|number|key|ref|reference|uuid|guid|#)($|[\s_\-:#])", re.I)
CURRENCY = "$€£¥₹"
DATE_SHAPE = re.compile(r"\d{1,4}[/\-.]\d{1,2}[/\-.]\d{1,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{2,4}|\d{4}-\d{2}-\d{2}")
SLASH_DATE = re.compile(r"^\s*(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})")
SEED = 7
SOURCE = {"excel": False}


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def num(x, digits=6):
    """A JSON-safe number (numpy scalars and NaN/inf would not serialize cleanly)."""
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    if f.is_integer() and abs(f) < 2 ** 53:
        return int(f)
    return float("%.*g" % (digits, f))


def show(v, limit=60):
    """A value as the user would recognise it."""
    if isinstance(v, (datetime, pd.Timestamp)):
        return v.strftime("%Y-%m-%d %H:%M") if (v.hour or v.minute) else v.strftime("%Y-%m-%d")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return cap(str(v).strip(), limit)


def plural(n, word, words=None):
    return "%s %s" % (format(n, ","), word if n == 1 else (words or word + "s"))


def is_blank(v):
    if v is None:
        return True
    if isinstance(v, float) and math.isnan(v):
        return True
    if isinstance(v, str) and not v.strip():
        return True
    return v is pd.NaT


# ---------------------------------------------------------------------------
# Loading: every cell as written, plus the row number it came from
# ---------------------------------------------------------------------------

def load(name, notes):
    with open(name, "rb") as handle:
        head = handle.read(8)
    ext = os.path.splitext(name)[1].lower()
    if head.startswith(b"PAR1"):
        return load_parquet(name, notes)
    if ext in OTHER_EXTS:
        return load_other(name, ext, head, notes)
    if head.startswith(b"PK"):
        return load_excel(name, "pyxlsb" if ext == ".xlsb" else "openpyxl", notes)
    if head.startswith(b"\xd0\xcf\x11\xe0"):
        return load_excel(name, "xlrd", notes)
    return load_text(name, ext, notes)


def plain_cell(v):
    """A Parquet cell as a plain value: nested lists and objects become text, bytes a short note, decimals numbers."""
    if isinstance(v, (list, tuple, set, dict, np.ndarray)):
        return str(v.tolist() if isinstance(v, np.ndarray) else v)
    if isinstance(v, (bytes, bytearray)):
        return "<%d bytes>" % len(v)
    if type(v).__name__ == "Decimal":
        return float(v)
    return v


def load_parquet(name, notes):
    """A Parquet file: its columns keep their stored types; the column names become the header row."""
    try:
        import pyarrow.parquet as pq
    except Exception as exc:
        fail("missing_package", "pyarrow is not importable in the analysis Python, so %s (a Parquet file) cannot be read (%s)." % (os.path.basename(name), exc), "Run the Marginalia installer again and choose Python, or ask whoever manages this Python to add pyarrow.", "setup")
    try:
        parquet = pq.ParquetFile(name)
        total = parquet.metadata.num_rows
        first = next(parquet.iter_batches(batch_size=MAX_ROWS), None)
        frame = first.to_pandas() if first is not None else pd.DataFrame(columns=parquet.schema_arrow.names)
    except Exception as exc:
        fail("damaged_file", "%s could not be opened as a Parquet file (%s)." % (os.path.basename(name), cap(str(exc), 200)), "Get a fresh copy of the file, or save it again from the program that made it.")
    if total > MAX_ROWS:
        notes.append("Only the first %s of %s rows were read." % (format(MAX_ROWS, ","), format(total, ",")))
    columns = [str(c) for c in frame.columns]
    body = frame.astype(object).where(frame.notna(), None).map(plain_cell)
    raw = pd.DataFrame([columns] + body.values.tolist(), dtype=object)
    # Column names are the header whatever they look like (a column called 2024 is still a name).
    ARGS["headerRow"] = 1
    return raw, [i + 1 for i in range(len(raw))], {"format": "Parquet file (%s rows, %d columns)" % (format(total, ","), len(columns))}


OTHER_EXTS = {".feather", ".arrow", ".ipc", ".orc", ".avro", ".sav", ".zsav", ".por", ".dta", ".sas7bdat", ".xpt",
              ".json", ".jsonl", ".ndjson", ".xml", ".ods", ".h5", ".hdf5", ".hdf", ".nc", ".mat",
              ".gz", ".bz2", ".xz", ".zst", ".zip"}


def need(module, label, name, exc):
    fail("missing_package", "%s is not importable in the analysis Python, so %s (%s) cannot be read (%s)." % (module, os.path.basename(name), label, exc), "Run the Marginalia installer again and choose Python, or ask whoever manages this Python to add %s." % module, "setup")


def frame_to_raw(frame, total, notes, label):
    """A pandas frame as the raw grid this tool shapes: the column names are the header row, whatever they look like."""
    if total > MAX_ROWS:
        frame = frame.head(MAX_ROWS)
        notes.append("Only the first %s of %s rows were read." % (format(MAX_ROWS, ","), format(total, ",")))
    if isinstance(frame.columns, pd.MultiIndex):
        frame.columns = [" / ".join(str(p) for p in c) for c in frame.columns]
    if frame.index.names != [None] and any(n is not None for n in frame.index.names):
        frame = frame.reset_index()
    columns = [str(c) for c in frame.columns]
    body = frame.astype(object).where(frame.notna(), None).map(plain_cell)
    raw = pd.DataFrame([columns] + body.values.tolist(), dtype=object)
    ARGS["headerRow"] = 1
    return raw, [i + 1 for i in range(len(raw))], {"format": "%s (%s rows, %d columns)" % (label, format(total, ","), len(columns))}


def open_compressed(name, ext):
    """Returns (bytes, inner extension) for .gz/.bz2/.xz/.zst/.zip around a data file."""
    base = os.path.basename(name)
    inner = os.path.splitext(base[: -len(ext)])[1].lower() or ".csv"
    if ext == ".zip":
        import zipfile
        with zipfile.ZipFile(name) as z:
            members = [m for m in z.infolist() if not m.is_dir() and not m.filename.startswith("__MACOSX")]
            if not members:
                fail("empty_data", "%s is a zip with no files in it." % base, "Check the archive.")
            member = max(members, key=lambda m: m.file_size)
            if len(members) > 1:
                notes_extra.append("The zip holds %d files; read the largest, %s." % (len(members), member.filename))
            return z.read(member), os.path.splitext(member.filename)[1].lower()
    if ext == ".gz":
        import gzip
        return gzip.open(name).read(), inner
    if ext == ".bz2":
        import bz2
        return bz2.open(name).read(), inner
    if ext == ".xz":
        import lzma
        return lzma.open(name).read(), inner
    try:
        import zstandard
    except Exception as exc:
        need("zstandard", "a zstd-compressed file", name, exc)
    with open(name, "rb") as handle:
        return zstandard.ZstdDecompressor().stream_reader(handle).read(), inner


notes_extra = []


def load_other(name, ext, head, notes):
    base = os.path.basename(name)
    try:
        if ext in (".gz", ".bz2", ".xz", ".zst", ".zip"):
            data, inner = open_compressed(name, ext)
            notes.extend(notes_extra)
            import tempfile
            suffix = inner if inner in OTHER_EXTS or inner in (".csv", ".tsv", ".txt", ".tab") else ".csv"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(data)
            try:
                if data.startswith(b"PAR1"):
                    return load_parquet(tmp.name, notes)
                if data.startswith(b"PK"):
                    return load_excel(tmp.name, "pyxlsb" if suffix == ".xlsb" else "openpyxl", notes)
                if suffix in OTHER_EXTS and suffix not in (".gz", ".bz2", ".xz", ".zst", ".zip"):
                    return load_other(tmp.name, suffix, data[:8], notes)
                return load_text(tmp.name, suffix, notes)
            finally:
                os.unlink(tmp.name)
        if ext in (".feather", ".arrow", ".ipc"):
            try:
                import pyarrow.feather as feather
            except Exception as exc:
                need("pyarrow", "an Arrow file", name, exc)
            frame = feather.read_table(name).to_pandas()
            return frame_to_raw(frame, len(frame), notes, "Arrow/Feather file")
        if ext == ".orc":
            try:
                import pyarrow.orc as orc
            except Exception as exc:
                need("pyarrow", "an ORC file", name, exc)
            frame = orc.read_table(name).to_pandas()
            return frame_to_raw(frame, len(frame), notes, "ORC file")
        if ext == ".avro":
            try:
                import fastavro
            except Exception as exc:
                need("fastavro", "an Avro file", name, exc)
            with open(name, "rb") as handle:
                records = []
                for i, rec in enumerate(fastavro.reader(handle)):
                    if i >= MAX_ROWS:
                        break
                    records.append(rec)
            return frame_to_raw(pd.json_normalize(records), len(records), notes, "Avro file")
        if ext in (".sav", ".zsav", ".por"):
            try:
                import pyreadstat
            except Exception as exc:
                need("pyreadstat", "an SPSS file", name, exc)
            reader = pyreadstat.read_por if ext == ".por" else pyreadstat.read_sav
            frame, meta = reader(name, apply_value_formats=True, formats_as_category=False)
            labels = [l for l in (meta.column_labels or []) if l]
            if labels:
                notes.append("Variable labels in the file: " + "; ".join("%s = %s" % (n, l) for n, l in zip(meta.column_names, meta.column_labels or []) if l)[:600])
            return frame_to_raw(frame, len(frame), notes, "SPSS file")
        if ext == ".dta":
            frame = pd.read_stata(name, convert_categoricals=True)
            return frame_to_raw(frame, len(frame), notes, "Stata file")
        if ext in (".sas7bdat", ".xpt"):
            frame = pd.read_sas(name, format="xport" if ext == ".xpt" else "sas7bdat", encoding="latin-1")
            return frame_to_raw(frame, len(frame), notes, "SAS file")
        if ext in (".json", ".jsonl", ".ndjson"):
            return load_json(name, ext, notes)
        if ext == ".xml":
            frame = pd.read_xml(name)
            return frame_to_raw(frame, len(frame), notes, "XML file")
        if ext == ".ods":
            try:
                frame = pd.read_excel(name, engine="calamine", header=None, dtype=object)
            except ImportError:
                frame = pd.read_excel(name, engine="odf", header=None, dtype=object)
            frame = frame.astype(object).where(frame.notna(), None)
            return frame, [i + 1 for i in range(len(frame))], {"format": "OpenDocument spreadsheet (first sheet)"}
        if ext in (".h5", ".hdf5", ".hdf"):
            try:
                import h5py
            except Exception as exc:
                need("h5py", "an HDF5 file", name, exc)
            try:
                with pd.HDFStore(name, mode="r") as store:
                    keys = store.keys()
                    if keys:
                        if len(keys) > 1:
                            notes.append("The file holds %d tables (%s); read %s." % (len(keys), ", ".join(keys[:8]), keys[0]))
                        frame = store.get(keys[0])
                        return frame_to_raw(frame, len(frame), notes, "HDF5 table")
            except Exception:
                pass
            with h5py.File(name, "r") as f:
                found = []
                f.visititems(lambda n, o: found.append((n, o)) if isinstance(o, h5py.Dataset) and o.ndim in (1, 2) else None)
                if not found:
                    fail("no_data", "%s has no tables or arrays this tool can read." % base, "Open it in the program that made it and export a CSV.")
                columns = {}
                rows = None
                for n, o in found:
                    if rows is None:
                        rows = o.shape[0]
                    if o.shape[0] != rows:
                        continue
                    arr = o[()]
                    if o.ndim == 1:
                        columns[n] = arr
                    else:
                        for j in range(arr.shape[1]):
                            columns["%s[%d]" % (n, j)] = arr[:, j]
                notes.append("HDF5 arrays with %s rows were combined as columns: %s." % (format(rows, ","), ", ".join(list(columns)[:12])))
                frame = pd.DataFrame({k: (v.astype(str) if v.dtype.kind in "SO" else v) for k, v in columns.items()})
                return frame_to_raw(frame, len(frame), notes, "HDF5 file")
        if ext == ".nc":
            try:
                import xarray
            except Exception as exc:
                need("xarray", "a NetCDF file", name, exc)
            ds = xarray.open_dataset(name)
            frame = ds.to_dataframe().reset_index()
            notes.append("NetCDF dimensions: %s." % ", ".join("%s=%d" % kv for kv in ds.sizes.items()))
            return frame_to_raw(frame, len(frame), notes, "NetCDF file")
        if ext == ".mat":
            import scipy.io
            mat = scipy.io.loadmat(name)
            arrays = {k: v for k, v in mat.items() if not k.startswith("__") and getattr(v, "ndim", 0) in (1, 2) and v.dtype.kind in "iufb"}
            if not arrays:
                fail("no_data", "%s has no numeric tables this tool can read." % base, "Export the variables you need to CSV from MATLAB.")
            key = max(arrays, key=lambda k: arrays[k].size)
            arr = arrays[key]
            arr = arr.reshape(-1, 1) if arr.ndim == 1 else arr
            if len(arrays) > 1:
                notes.append("The file holds %d arrays (%s); read the largest, %s." % (len(arrays), ", ".join(list(arrays)[:8]), key))
            frame = pd.DataFrame(arr, columns=["%s_%d" % (key, j + 1) for j in range(arr.shape[1])])
            return frame_to_raw(frame, len(frame), notes, "MATLAB file")
    except SystemExit:
        raise
    except Exception as exc:
        if type(exc).__name__ == "ToolFailure":
            raise
        fail("damaged_file", "%s could not be read as a %s file (%s)." % (base, ext.lstrip("."), cap(str(exc), 200)), "Get a fresh copy of the file, or export it as CSV from the program that made it.")
    fail("wrong_type", "%s is not a data format this tool reads." % base, "Save a copy as CSV or Excel.")


def load_json(name, ext, notes):
    base = os.path.basename(name)
    with open(name, "rb") as handle:
        data = handle.read()
    text, _ = decode_text(data, notes)
    import json as _json
    records = None
    if ext in (".jsonl", ".ndjson") or "\n{" in text.strip()[:2000] and not text.lstrip().startswith("["):
        records = []
        for line in text.splitlines():
            if line.strip():
                records.append(_json.loads(line))
                if len(records) >= MAX_ROWS:
                    break
    else:
        doc = _json.loads(text)
        if isinstance(doc, list):
            records = doc
        elif isinstance(doc, dict):
            lists = {k: v for k, v in doc.items() if isinstance(v, list) and v and isinstance(v[0], dict)}
            if lists:
                key = max(lists, key=lambda k: len(lists[k]))
                if len(lists) > 1:
                    notes.append("The file holds %d record lists (%s); read the largest, %s." % (len(lists), ", ".join(lists), key))
                records = lists[key]
            elif all(isinstance(v, list) for v in doc.values()) and doc:
                records = pd.DataFrame(doc).to_dict("records")
            else:
                records = [doc]
        else:
            fail("wrong_content", "%s is JSON, but not a list of records." % base, "Use a file with one record per row, or export a CSV.")
    if not records:
        fail("empty_data", "%s has no records." % base, "Check that the file has data in it.")
    if not all(isinstance(r, dict) for r in records):
        records = [r if isinstance(r, dict) else {"value": r} for r in records]
    frame = pd.json_normalize(records)
    return frame_to_raw(frame, len(frame), notes, "JSON records")


def read_openpyxl_sheet(book, sheet):
    """Every cell as written. pandas would turn 'N/A' and error cells such as
    #DIV/0! into blanks, hiding exactly what this tool is meant to report."""
    ws = book[sheet]
    rows = []
    width = 0
    for row in ws.iter_rows():
        values = []
        for cell in row:
            value = getattr(cell, "value", None)
            if getattr(cell, "data_type", None) == "e" and value is not None:
                value = str(value)
            values.append(value)
        while values and values[-1] is None:
            values.pop()
        width = max(width, len(values))
        rows.append(values)
        if len(rows) > MAX_ROWS:
            break
    return pd.DataFrame([r + [None] * (width - len(r)) for r in rows], dtype=object)


class OpenpyxlBook:
    def __init__(self, name):
        import openpyxl
        self.book = openpyxl.load_workbook(name, read_only=True, data_only=True)
        self.sheet_names = [ws.title for ws in self.book.worksheets]

    def parse(self, sheet, **_):
        return read_openpyxl_sheet(self.book, sheet)


class PandasBook:
    def __init__(self, name, engine):
        self.book = pd.ExcelFile(name, engine=engine)
        self.sheet_names = self.book.sheet_names

    def parse(self, sheet, **_):
        # na_filter=False keeps 'N/A', 'NULL' etc. as written.
        return self.book.parse(sheet, header=None, dtype=object, na_filter=False)


def load_excel(name, engine, notes):
    try:
        book = OpenpyxlBook(name) if engine == "openpyxl" else PandasBook(name, engine)
    except Exception as exc:
        text = str(exc).lower()
        if "encrypt" in text or "password" in text:
            fail("password_protected", "%s is password-protected, so its contents are encrypted." % name, "Open it in Excel, remove the password, save, and try again.")
        fail("damaged_file", "%s could not be opened as a spreadsheet (%s)." % (name, cap(str(exc), 200)), "Open it in Excel (which can often repair it), save a fresh copy, and try again.")
    sheets = book.sheet_names
    wanted = ARGS.get("sheet")
    raws = {}

    def parse(sheet):
        if sheet not in raws:
            raws[sheet] = book.parse(sheet)
        return raws[sheet]

    if wanted not in (None, ""):
        match = next((s for s in sheets if s == str(wanted)), None) or next((s for s in sheets if s.strip().lower() == str(wanted).strip().lower()), None)
        if match is None and str(wanted).isdigit() and 1 <= int(wanted) <= len(sheets):
            match = sheets[int(wanted) - 1]
        if match is None:
            fail("no_such_sheet", "%s has no sheet named '%s'. Its sheets are: %s." % (name, wanted, ", ".join(sheets)), "Ask again with one of those sheet names.")
        sheet = match
    else:
        sheet = next((s for s in sheets if not parse(s).dropna(how="all").empty), sheets[0] if sheets else None)
        if sheet is None:
            fail("empty_data", "%s has no sheets." % name, "Check the file in Excel.")
        if len(sheets) > 1:
            notes.append("This workbook has %d sheets (%s); this describes '%s'. Ask for another sheet by name." % (len(sheets), ", ".join(sheets[:10]) + ("…" if len(sheets) > 10 else ""), sheet))
    raw = parse(sheet)
    if len(raw) > MAX_ROWS:
        notes.append("Only the first %s rows were read." % format(MAX_ROWS, ","))
        raw = raw.iloc[:MAX_ROWS]
    rows = [i + 1 for i in range(len(raw))]  # Excel row numbers
    SOURCE["excel"] = True
    return raw, rows, {"format": "Excel workbook", "sheet": sheet, "sheets": sheets}


def decode_text(data, notes):
    if data.startswith(b"\xef\xbb\xbf"):
        return data[3:].decode("utf-8", "replace"), "UTF-8"
    if data.startswith(b"\xff\xfe") or data.startswith(b"\xfe\xff"):
        return data.decode("utf-16", "replace"), "UTF-16"
    try:
        return data.decode("utf-8"), "UTF-8"
    except UnicodeDecodeError:
        pass
    encoding = None
    try:
        from charset_normalizer import from_bytes
        best = from_bytes(data[:500000]).best()
        encoding = best.encoding if best else None
    except Exception:
        encoding = None
    encoding = encoding or "cp1252"
    text = data.decode(encoding, "replace")
    notes.append("The file is not UTF-8; it was read as %s. If accented letters look wrong, re-save it as 'CSV UTF-8'." % encoding)
    return text, encoding


def pick_delimiter(lines):
    """The delimiter that splits the most lines into the same number of fields.

    csv.Sniffer is easily fooled by a decimal comma ('3,5') or one ragged row;
    consistency across lines is a sturdier signal.
    """
    lines = [line for line in lines if line.strip()]
    best, best_score = ",", -1
    for candidate in (",", ";", "\t", "|"):
        counts = [len(next(csv.reader([line], delimiter=candidate))) for line in lines]
        if not counts or max(counts) < 2:
            continue
        mode, agreeing = Counter(counts).most_common(1)[0]
        score = agreeing * 1000 + mode if mode >= 2 else -1
        if score > best_score:
            best, best_score = candidate, score
    return best


def load_text(name, ext, notes):
    with open(name, "rb") as handle:
        data = handle.read()
    text, encoding = decode_text(data, notes)
    if "�" in text:
        notes.append("%s characters could not be decoded and show as '�'." % format(text.count("�"), ","))
    sample_lines = text.splitlines()[:50]
    delimiter = "\t" if ext in (".tsv", ".tab") else pick_delimiter(sample_lines)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    records = []
    for record in reader:
        records.append(record)
        if len(records) > MAX_ROWS:
            notes.append("Only the first %s rows were read." % format(MAX_ROWS, ","))
            break
    if not records:
        fail("empty_data", "%s has no rows." % name, "Check that the file has data in it.")
    lengths = Counter(len(r) for r in records if any(c.strip() for c in r))
    width = max(lengths) if lengths else 0
    expected = lengths.most_common(1)[0][0] if lengths else 0
    longer = sum(n for length, n in lengths.items() if length > expected)
    if longer:
        notes.append("%s more values than most rows; this usually means a value contains an unquoted '%s'. Check those rows." % (plural(longer, "row has", "rows have"), {"\t": "tab"}.get(delimiter, delimiter)))
    padded = [r + [""] * (width - len(r)) for r in records]
    raw = pd.DataFrame(padded, dtype=object)
    names = {",": "comma", ";": "semicolon", "\t": "tab", "|": "pipe"}
    return raw, [i + 1 for i in range(len(raw))], {"format": "delimited text (%s-separated)" % names.get(delimiter, repr(delimiter)), "encoding": encoding}


# ---------------------------------------------------------------------------
# Shaping: header row, title rows, empty rows/columns, totals rows
# ---------------------------------------------------------------------------

def looks_numeric_text(v):
    return isinstance(v, str) and parse_number(v)[0] is not None


def find_header(raw):
    if ARGS.get("headerRow"):
        h = int(ARGS["headerRow"]) - 1
        if not 0 <= h < len(raw):
            fail("bad_header_row", "Row %s is outside the data (it has %d rows)." % (ARGS["headerRow"], len(raw)), "Ask again with a row number inside the data.")
        return h
    used_cols = [c for c in raw.columns if not raw[c].map(is_blank).all()]
    width = max(1, len(used_cols))
    for i in range(min(30, len(raw))):
        filled = [v for v in raw.iloc[i][used_cols] if not is_blank(v)]
        if len(filled) < max(1, math.ceil(0.5 * width)):
            continue
        if all(isinstance(v, str) and not looks_numeric_text(v) for v in filled):
            return i
        return None  # First substantial row holds data: there is no header row.
    return None


def shape(raw, source_rows, notes, issues):
    raw = raw.copy()
    raw.index = range(len(raw))
    header = find_header(raw)
    if header is not None and header > 0:
        titles = [show(v) for i in range(header) for v in raw.iloc[i] if not is_blank(v)]
        if titles:
            notes.append("The table starts at row %d; the rows above it look like titles (%s) and were skipped." % (source_rows[header], "; ".join(titles[:3])))
    if header is None:
        names = []
        body = raw
        body_rows = source_rows
        notes.append("No header row was found, so columns are named by position.")
    else:
        names = list(raw.iloc[header])
        body = raw.iloc[header + 1:]
        body_rows = source_rows[header + 1:]

    keep_cols = [c for c in body.columns if not (body[c].map(is_blank).all() and (header is None or is_blank(raw.iloc[header][c])))]
    dropped_cols = len(body.columns) - len(keep_cols)
    blank_rows = body[keep_cols].map(is_blank).all(axis=1) if keep_cols else pd.Series([], dtype=bool)
    dropped_rows = int(blank_rows.sum())
    body = body.loc[~blank_rows, keep_cols]
    body_rows = [r for r, blank in zip(body_rows, blank_rows) if not blank]
    if dropped_rows:
        notes.append("%s left out." % plural(dropped_rows, "completely empty row was", "completely empty rows were"))
    if dropped_cols:
        notes.append("%s left out." % plural(dropped_cols, "completely empty column was", "completely empty columns were"))

    columns = []
    seen = Counter()
    for position, col in enumerate(keep_cols, start=1):
        label = show(names[col]) if header is not None and not is_blank(names[col]) else ""
        if not label:
            label = "Column %d" % position
            if header is not None:
                issues.append(issue("info", "Column %d has no header." % position, "Name it so results are easier to read.", column=label))
        seen[label] += 1
        if seen[label] > 1:
            issues.append(issue("check", "Two or more columns are both called '%s'." % label, "Rename them so formulas and lookups pick the right one.", column=label))
            label = "%s (%d)" % (label, seen[label])
        columns.append(label)
    body.columns = columns

    # A totals row at the bottom would double every sum and skew every average.
    totals = []
    for k in range(1, min(4, len(body)) + 1):
        row = body.iloc[-k]
        first = [v for v in row if not is_blank(v)][:2]
        if any(isinstance(v, str) and TOTAL_RE.search(v) for v in first):
            totals.append(len(body) - k)
    if totals:
        total_rows = [body_rows[i] for i in sorted(totals)]
        body = body.drop(body.index[sorted(totals)])
        body_rows = [r for i, r in enumerate(body_rows) if i not in totals]
        issues.append(issue("check", "%s at the bottom (row %s) %s like totals and %s left out of the statistics." % (plural(len(total_rows), "row"), ", ".join(map(str, total_rows)), "looks" if len(total_rows) == 1 else "look", "was" if len(total_rows) == 1 else "were"), "If they are real data, ask again with them included by removing the word 'Total'.", rows=total_rows))
    return body.reset_index(drop=True), body_rows


def issue(level, text, action, **extra):
    """level: check (likely a problem), info (worth knowing)."""
    entry = {"level": level, "text": text, "action": action}
    entry.update(extra)
    return entry


# ---------------------------------------------------------------------------
# Cell parsing
# ---------------------------------------------------------------------------

def parse_number(text):
    """'$1,234.50' -> (1234.5, {'currency'}); '(12%)' -> (-12.0, {'percent'}); '007' -> (7.0, {'leading_zero'})."""
    t = text.strip()
    if not t or len(t) > 40:
        return None, set()
    flags = set()
    negative = False
    if t.startswith("(") and t.endswith(")"):
        negative = True
        t = t[1:-1].strip()
    if any(sym in t for sym in CURRENCY):
        flags.add("currency")
        t = "".join(ch for ch in t if ch not in CURRENCY).strip()
    if t.endswith("%"):
        flags.add("percent")
        t = t[:-1].strip()
    t = t.replace(" ", "")
    if re.fullmatch(r"[-+]?\d{1,3}(,\d{3})+(\.\d+)?", t):
        flags.add("thousands")
        t = t.replace(",", "")
    if not re.fullmatch(r"[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?", t):
        return None, set()
    if re.fullmatch(r"0\d+", t.lstrip("+-")):
        flags.add("leading_zero")
    value = float(t)
    return (-value if negative else value), flags


def classify_missing(v):
    """None if the cell has a value; otherwise how it is missing ('blank', 'error', or the placeholder text)."""
    if is_blank(v):
        return "blank"
    if isinstance(v, str):
        s = v.strip()
        if s.upper() in EXCEL_ERRORS:
            return "error:" + s.upper()
        if s.lower() in MISSING_TOKENS:
            return s
    return None


# ---------------------------------------------------------------------------
# Column analysis
# ---------------------------------------------------------------------------

def describe_column(name, values, rows, total_rows, today):
    missing = Counter()
    present = []  # (row number, value)
    for row, v in zip(rows, values):
        kind = classify_missing(v)
        if kind is None:
            present.append((row, v))
        else:
            missing[kind] += 1
    errors = {k[6:]: n for k, n in missing.items() if k.startswith("error:")}
    placeholders = {k: n for k, n in missing.items() if k != "blank" and not k.startswith("error:")}
    n_missing = sum(missing.values())
    col = {
        "name": name,
        "count": len(present),
        "missing": n_missing,
        "missingPercent": num(100.0 * n_missing / total_rows if total_rows else 0, 3),
        "missingAs": dict(sorted(placeholders.items(), key=lambda kv: -kv[1])) or None,
        "spreadsheetErrors": errors or None,
    }
    issues = []
    if errors:
        issues.append(issue("check", "%s has %s (%s)." % (name, plural(sum(errors.values()), "spreadsheet error"), ", ".join("%s ×%d" % kv for kv in errors.items())), "Fix the formulas that produce them; they are counted as missing here.", column=name))
    if placeholders and (missing.get("blank") or len(placeholders) > 1):
        issues.append(issue("info", "%s marks missing values in more than one way (%s)." % (name, ", ".join(["blank"] * bool(missing.get("blank")) + ["'%s'" % k for k in placeholders])), "Pick one, so filters and counts treat them the same.", column=name))
    if total_rows and n_missing / total_rows > 0.2:
        issues.append(issue("check", "%s is %s%% empty." % (name, num(100.0 * n_missing / total_rows, 2)), "Check whether the gaps matter before using this column for totals or averages.", column=name))

    if not present:
        col.update({"type": "empty", "typeDescription": "no values (every cell is blank or a placeholder)"})
        return col, issues, None

    kind, detail = infer_type(name, present)
    col.update(detail.pop("public"))
    issues.extend(detail.pop("issues", []))
    chart = detail.pop("chart", None)
    col.update(detail)
    return col, issues, chart


def infer_type(name, present):
    vals = [v for _, v in present]
    n = len(vals)
    strings = [v for v in vals if isinstance(v, str)]
    # Booleans first: a 1/0 column is numbers unless it is literally yes/no words.
    bools = [BOOL_WORDS.get(v.strip().lower()) if isinstance(v, str) else (v if isinstance(v, (bool, np.bool_)) else None) for v in vals]
    if all(b is not None for b in bools) and len({show(v).lower() for v in vals}) <= 4:
        return "yesno", describe_yesno(name, present, bools)

    temporal = [v for v in vals if isinstance(v, (datetime, date, pd.Timestamp)) and not isinstance(v, bool)]
    times = [v for v in vals if isinstance(v, time)]
    if times and len(times) >= 0.95 * n:
        return "time", {"public": {"type": "time", "typeDescription": "time of day"}, "examples": [show(v) for v in times[:3]]}

    parsed = []
    flags = Counter()
    text_numbers = 0
    for row, v in present:
        if isinstance(v, (bool, np.bool_)):
            parsed.append((row, None, v))
        elif isinstance(v, (int, float, np.integer, np.floating)):
            parsed.append((row, float(v), v))
        elif isinstance(v, str):
            value, f = parse_number(v)
            parsed.append((row, value, v))
            if value is not None:
                text_numbers += 1
                flags.update(f)
        else:
            parsed.append((row, None, v))
    numeric_ok = [p for p in parsed if p[1] is not None]

    # Mostly numbers: treat as a number column and list what doesn't fit,
    # rather than calling the whole column text over a stray 'TBD'.
    if len(numeric_ok) >= max(0.75 * n, 1) and not temporal:
        if flags["leading_zero"] and flags["leading_zero"] >= 0.05 * n and not flags["thousands"]:
            return "code", describe_code(name, present, "a code with leading zeros (for example ZIP codes or account numbers); keep it as text")
        return "number", describe_number(name, parsed, numeric_ok, flags, text_numbers, strings)

    if temporal or strings:
        dated = parse_dates(present, temporal)
        if dated and len(dated["ok"]) >= 0.95 * n and (temporal or sum(1 for s in strings if DATE_SHAPE.search(s)) >= 0.8 * max(1, len(strings))):
            return "date", describe_dates(name, dated, n)

    distinct = Counter(show(v, 200) for v in vals)
    unique = len(distinct) == n
    if unique and n >= 5 and (ID_NAME_RE.search(name) or all(re.search(r"\d", s) for s in distinct)):
        return "identifier", describe_identifier(name, present, distinct)
    short = np.mean([len(k) for k in distinct]) <= 40
    if short and len(distinct) <= 50 and (len(distinct) <= 0.5 * n or n < 20) and len(distinct) < n:
        return "category", describe_category(name, present, distinct, n)
    return "text", describe_text(name, present, distinct, n)


def describe_yesno(name, present, bools):
    labels = Counter(show(v) for _, v in present)
    yes = sum(1 for b in bools if b)
    no = len(bools) - yes
    return {
        "public": {"type": "yes/no", "typeDescription": "yes/no (%s)" % ", ".join(sorted(labels))},
        "yes": yes,
        "no": no,
        "yesPercent": num(100.0 * yes / len(bools), 3),
        "labels": dict(labels),
        "chart": {"kind": "yesno", "yes": yes, "no": no},
    }


def describe_code(name, present, description):
    distinct = Counter(show(v) for _, v in present)
    lengths = Counter(len(show(v)) for _, v in present)
    return {
        "public": {"type": "code", "typeDescription": description},
        "distinct": len(distinct),
        "lengths": {str(k): n for k, n in sorted(lengths.items())},
        "examples": [k for k, _ in distinct.most_common(3)],
        "issues": [issue("info", "%s holds codes with leading zeros (for example '%s')." % (name, next(iter(distinct))), "Keep it as text: Excel drops the leading zeros if it converts these to numbers.", column=name)],
    }


def describe_number(name, parsed, numeric_ok, flags, text_numbers, strings):
    values = np.array([p[1] for p in numeric_ok], dtype=float)
    rows = [p[0] for p in numeric_ok]
    n = len(values)
    bad = [(row, show(raw)) for row, value, raw in parsed if value is None]
    if flags["percent"] >= 0.5 * n:
        subtype, unit = "percentage", "%"
    elif flags["currency"] >= 0.5 * n:
        subtype, unit = "money", next((c for c in CURRENCY if any(c in s for s in strings[:200])), "$")
    elif np.all(np.mod(values, 1) == 0):
        subtype, unit = "whole number", None
    else:
        subtype, unit = "decimal number", None
    if subtype == "whole number" and re.search(r"year", name, re.I) and values.min() >= 1800 and values.max() <= 2200:
        subtype = "year"

    q1, median, q3 = np.percentile(values, [25, 50, 75])
    iqr = q3 - q1
    mean = values.mean()
    std = values.std(ddof=1) if n > 1 else 0.0
    skew = float(pd.Series(values).skew()) if n > 2 else 0.0
    counts = Counter(values.tolist())
    top = counts.most_common(3)
    modes = [num(v) for v, c in top if c == top[0][1] and c > 1] if top else []
    low, high = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    outlier_idx = [i for i, v in enumerate(values) if v < low or v > high] if iqr > 0 else []
    outlier_idx.sort(key=lambda i: -abs(values[i] - median))

    issues = []
    if bad:
        issues.append(issue(
            "check",
            "%s in %s %s not a number: %s." % (plural(len(bad), "value"), name, "is" if len(bad) == 1 else "are", ", ".join("'%s' (row %d)" % (v, r) for r, v in bad[:4]) + ("…" if len(bad) > 4 else "")),
            "Fix or blank them; sums and averages here leave them out.",
            column=name,
            rows=[r for r, _ in bad[:50]],
        ))
    # In a spreadsheet, a number typed or imported as text is invisible to
    # SUM/AVERAGE. In a CSV everything is text, so this only applies to Excel.
    stored_as_text = text_numbers if SOURCE["excel"] else 0
    if stored_as_text:
        issues.append(issue("check", "%s in %s %s stored as text, not as numbers." % (plural(stored_as_text, "number"), name, "is" if stored_as_text == 1 else "are"), "Excel's SUM and AVERAGE skip numbers stored as text; convert them (Data > Text to Columns, or VALUE()).", column=name))
    if outlier_idx:
        issues.append(issue("info", "%s has %s well outside the usual range (for example %s at row %d)." % (name, plural(len(outlier_idx), "value"), show(values[outlier_idx[0]]), rows[outlier_idx[0]]), "Check they are real, not typos or a different unit.", column=name))
    if subtype in ("whole number", "decimal number") and set(counts) <= {0.0, 1.0}:
        issues.append(issue("info", "%s holds only 0 and 1." % name, "If it means no/yes, label it that way so it is not averaged as a number.", column=name))

    shape_word = "roughly symmetric" if abs(skew) < 0.5 else ("bunched low with a long tail of high values" if skew > 0 else "bunched high with a long tail of low values")
    if abs(skew) >= 1:
        shape_word = "strongly " + shape_word.replace("roughly ", "")
    # Chart the usual range: one typo like 990 among values near 50 would
    # otherwise squash everything into a single bar. Far-out values are
    # counted and named under the chart instead.
    shown = values
    beyond_low = beyond_high = 0
    if outlier_idx:
        lo, hi = max(values.min(), low), min(values.max(), high)
        if hi > lo:
            beyond_low, beyond_high = int((values < lo).sum()), int((values > hi).sum())
            shown = values[(values >= lo) & (values <= hi)]
    edges = np.histogram_bin_edges(shown, bins="auto") if len(shown) > 1 and shown.max() > shown.min() else np.array([shown.min() - 0.5, shown.max() + 0.5])
    if len(edges) > 41:
        edges = np.linspace(shown.min(), shown.max(), 41)
    hist, edges = np.histogram(shown, bins=edges)
    return {
        "public": {"type": subtype, "typeDescription": subtype + (" (%s)" % unit if unit and subtype == "money" else "")},
        "unit": unit,
        "mean": num(mean),
        "median": num(median),
        "mode": modes or None,
        "modeNote": None if modes else "no value repeats",
        "std": num(std),
        "min": num(values.min()),
        "q1": num(q1),
        "q3": num(q3),
        "max": num(values.max()),
        "iqr": num(iqr),
        "sum": num(values.sum()),
        "zeros": int((values == 0).sum()),
        "negatives": int((values < 0).sum()),
        "skewness": num(skew, 3),
        "shape": shape_word,
        "outliers": len(outlier_idx),
        "outlierExamples": [{"row": rows[i], "value": num(values[i])} for i in outlier_idx[:5]],
        "notNumbers": len(bad),
        "issues": issues,
        "chart": number_chart(values, counts, edges, hist, mean, median, unit, beyond_low, beyond_high),
        "_values": values,
        "_rows": rows,
    }


def number_chart(values, counts, edges, hist, mean, median, unit, beyond_low, beyond_high):
    """The right picture for a number column, or None when a picture would mislead.

    One value: nothing to show a distribution of (the card states it).
    A few whole-number values (ratings, counts, scores out of 5): one bar per
    value, because histogram bins would merge or split them arbitrarily.
    Anything else: a histogram of the usual range.
    """
    distinct = sorted(counts)
    if len(distinct) == 1 or len(values) < 3:
        return None
    if len(distinct) <= 12 and all(float(v).is_integer() for v in distinct):
        return {"kind": "bars", "bars": [{"label": show(v), "count": counts[v]} for v in distinct], "others": 0, "ordered": True}
    return {"kind": "histogram", "edges": [num(e) for e in edges], "counts": [int(c) for c in hist], "mean": num(mean), "median": num(median), "unit": unit, "beyondLow": beyond_low, "beyondHigh": beyond_high}


def parse_dates(present, temporal):
    strings = [(row, v) for row, v in present if isinstance(v, str)]
    order = None
    first_over, second_over, ambiguous = 0, 0, 0
    slash_dates = 0
    example = None
    for _, s in strings:
        m = SLASH_DATE.match(s)
        if m:
            slash_dates += 1
            a, b = int(m.group(1)), int(m.group(2))
            first_over += a > 12
            second_over += b > 12
            if a <= 12 and b <= 12 and a != b:
                ambiguous += 1
                example = example or s.strip()
    if first_over and not second_over:
        order = "day/month"
    elif first_over and second_over:
        order = "mixed"
    elif ambiguous and not first_over and not second_over:
        order = "ambiguous"
    elif slash_dates:
        order = "month/day"
    ok, bad = [], []
    for row, v in present:
        if isinstance(v, (datetime, pd.Timestamp)):
            ok.append((row, pd.Timestamp(v)))
        elif isinstance(v, date):
            ok.append((row, pd.Timestamp(v)))
        elif isinstance(v, str):
            try:
                ts = pd.to_datetime(v.strip(), dayfirst=(order == "day/month"))
                ok.append((row, ts)) if not pd.isna(ts) else bad.append((row, v))
            except (ValueError, TypeError, OverflowError):
                bad.append((row, v))
        else:
            bad.append((row, v))
    return {"ok": ok, "bad": bad, "order": order, "ambiguous": ambiguous, "example": example, "fromText": len(strings)}


def describe_dates(name, dated, n):
    stamps = pd.Series([ts.tz_localize(None) if ts.tzinfo else ts for _, ts in dated["ok"]])
    has_time = bool(((stamps.dt.hour != 0) | (stamps.dt.minute != 0)).any())
    first, last = stamps.min(), stamps.max()
    span = (last - first).days
    now = pd.Timestamp(datetime.now())
    future = int((stamps > now).sum())
    issues = []
    if dated["order"] == "ambiguous" and dated["ambiguous"]:
        issues.append(issue("check", "%s has dates like '%s' that could be month/day or day/month; they were read as month/day." % (name, dated["example"]), "Confirm the order with whoever made the file, or switch to 2026-03-04 style dates.", column=name))
    if dated["order"] == "mixed":
        issues.append(issue("check", "%s mixes month/day and day/month dates." % name, "Some dates are almost certainly wrong; standardise the column.", column=name))
    if dated["bad"]:
        issues.append(issue("check", "%s in %s could not be read as dates: %s." % (plural(len(dated["bad"]), "value"), name, ", ".join("'%s' (row %d)" % (show(v), r) for r, v in dated["bad"][:4])), "Fix or blank them.", column=name))
    if future:
        issues.append(issue("info", "%s in %s are in the future." % (plural(future, "date"), name), "Fine for deadlines or forecasts; otherwise check for typos in the year.", column=name))
    freq, label = ("D", "day") if span <= 92 else (("MS", "month") if span <= 3 * 366 else ("YS", "year"))
    counts = stamps.dt.to_period({"D": "D", "MS": "M", "YS": "Y"}[freq]).value_counts().sort_index()
    full = pd.period_range(counts.index.min(), counts.index.max(), freq=counts.index.freq) if len(counts) else []
    series = [{"period": str(p), "count": int(counts.get(p, 0))} for p in full][:400]
    busiest = counts.idxmax() if len(counts) else None
    return {
        "public": {"type": "date and time" if has_time else "date", "typeDescription": ("date and time" if has_time else "date") + ("" if not dated["fromText"] else ", written as text" + ("" if not dated["order"] else " (%s order)" % dated["order"].replace("ambiguous", "month/day, assumed")))},
        "earliest": show(first),
        "latest": show(last),
        "spanDays": span,
        "median": show(stamps.sort_values().iloc[len(stamps) // 2]),
        "busiest%s" % label.capitalize(): str(busiest) if busiest is not None else None,
        "futureDates": future,
        "notDates": len(dated["bad"]),
        "issues": issues,
        # A trend needs at least three points in time; fewer is a list, not a line.
        "chart": {"kind": "timeline", "unit": label, "series": series} if len(series) >= 3 else None,
    }


def near_duplicate_groups(distinct):
    """Labels that are probably the same thing written differently."""
    groups = {}
    for label, count in distinct.items():
        key = re.sub(r"[\W_]+", " ", label.casefold()).strip()
        groups.setdefault(key, []).append((label, count))
    found = [sorted(g, key=lambda x: -x[1]) for g in groups.values() if len(g) > 1]
    keys = [k for k in groups if len(k) >= 4][:300]
    if fuzz is not None:
        used = set()
        for i, a in enumerate(keys):
            if a in used:
                continue
            cluster = [a]
            for b in keys[i + 1:]:
                if b not in used and fuzz.token_sort_ratio(a, b) >= 88:
                    cluster.append(b)
            if len(cluster) > 1:
                used.update(cluster)
                found.append(sorted([item for k in cluster for item in groups[k]], key=lambda x: -x[1]))
    return [[{"label": label, "count": count} for label, count in g] for g in found][:20]


def describe_category(name, present, distinct, n):
    top = distinct.most_common(15)
    modes = [label for label, c in top if c == top[0][1]]
    dupes = near_duplicate_groups(distinct)
    issues = []
    if dupes:
        example = dupes[0]
        issues.append(issue("check", "%s has labels that look like the same thing written differently (for example %s)." % (name, " / ".join("'%s'" % d["label"] for d in example[:3])), "Standardise them, or counts per label will be split.", column=name, groups=dupes))
    return {
        "public": {"type": "category", "typeDescription": "category (%d different values)" % len(distinct)},
        "distinct": len(distinct),
        "mode": modes[:3],
        "modeShare": num(100.0 * top[0][1] / n, 3),
        "top": [{"value": label, "count": c, "percent": num(100.0 * c / n, 3)} for label, c in top],
        "appearOnce": sum(1 for c in distinct.values() if c == 1),
        "possibleDuplicates": dupes or None,
        "issues": issues,
        "chart": {"kind": "bars", "bars": [{"label": label, "count": c} for label, c in top[:12]], "others": n - sum(c for _, c in top[:12])} if len(distinct) > 1 else None,
    }


def describe_identifier(name, present, distinct):
    return {
        "public": {"type": "identifier", "typeDescription": "identifier (a different value on every row)"},
        "distinct": len(distinct),
        "examples": list(distinct)[:3],
    }


def describe_text(name, present, distinct, n):
    lengths = [len(show(v, 100000)) for _, v in present]
    repeated = n - len(distinct)
    issues = []
    if ID_NAME_RE.search(name) and repeated:
        issues.append(issue("check", "%s looks like an ID column but %s." % (name, plural(repeated, "value repeats", "values repeat")), "Check for duplicate records.", column=name))
    return {
        "public": {"type": "free text" if np.mean(lengths) > 60 else "text", "typeDescription": "free text (sentences)" if np.mean(lengths) > 60 else "text"},
        "distinct": len(distinct),
        "repeated": repeated,
        "lengthMin": int(min(lengths)),
        "lengthMedian": num(np.median(lengths)),
        "lengthMax": int(max(lengths)),
        "examples": [k for k, _ in distinct.most_common(3)],
        "issues": issues,
    }


# ---------------------------------------------------------------------------
# Relationships between numeric columns
# ---------------------------------------------------------------------------

def strength(r):
    a = abs(r)
    word = "no clear" if a < 0.1 else "weak" if a < 0.3 else "moderate" if a < 0.5 else "strong" if a < 0.7 else "very strong"
    return word + ("" if a < 0.1 else (" positive" if r > 0 else " negative"))


def relationships(numeric):
    names = list(numeric)[:30]
    pairs = []
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            ra, va = numeric[a]
            rb, vb = numeric[b]
            joined = pd.DataFrame({"a": pd.Series(va, index=ra), "b": pd.Series(vb, index=rb)}).dropna()
            if len(joined) < 10 or joined["a"].nunique() < 3 or joined["b"].nunique() < 3:
                continue
            pearson = joined["a"].corr(joined["b"])
            spearman = joined["a"].corr(joined["b"], method="spearman")
            if pd.isna(spearman):
                continue
            pairs.append({"a": a, "b": b, "rows": len(joined), "pearson": num(pearson, 3), "spearman": num(spearman, 3), "description": strength(spearman)})
    pairs.sort(key=lambda p: -abs(p["spearman"]))
    return pairs[:12]


def scatter_matrix(numeric, rows_total):
    chosen = sorted(numeric, key=lambda k: -len(numeric[k][0]))[:5]
    if len(chosen) < 2:
        return None
    frame = pd.DataFrame({k: pd.Series(numeric[k][1], index=numeric[k][0]) for k in chosen})
    frame = frame.dropna(thresh=2)
    if len(frame) < 3:
        return None
    sampled = len(frame) > 1200
    if sampled:
        frame = frame.sample(1200, random_state=SEED)
    return {"columns": chosen, "rows": [[num(v) for v in row] for row in frame[chosen].itertuples(index=False)], "sampled": sampled}


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    notes = []
    issues = []
    raw, source_rows, source = load(ARGS["inputName"], notes)
    if raw.empty or raw.map(is_blank).all().all():
        fail("empty_data", "%s has no data in it." % ARGS["inputName"] + (" (sheet '%s')" % source["sheet"] if source.get("sheet") else ""), "Check the file, or ask for a different sheet.")
    body, rows = shape(raw, source_rows, notes, issues)
    if body.empty:
        fail("empty_data", "%s has a header row but no data rows." % ARGS["inputName"], "Check the file, or ask for a different sheet or header row.")
    if body.shape[1] == 1 and body.iloc[:, 0].map(lambda v: len(str(v))).mean() > 80:
        notes.append("This has a single column of long text, so it may be prose rather than a table.")

    total = len(body)
    today = date.today()
    columns, charts, numeric = [], {}, {}
    for name in body.columns:
        col, col_issues, chart = describe_column(name, list(body[name]), rows, total, today)
        values = col.pop("_values", None)
        value_rows = col.pop("_rows", None)
        if values is not None and col["type"] not in ("year",):
            numeric[name] = (value_rows, values)
        columns.append(col)
        issues.extend(col_issues)
        if chart:
            charts[name] = chart
    constant = [c["name"] for c in columns if c.get("distinct") == 1 or (c.get("type") in ("whole number", "decimal number", "money", "percentage") and c.get("min") == c.get("max"))]
    for name in constant:
        issues.append(issue("info", "%s has the same value on every row." % name, "It adds nothing to an analysis; it may be a leftover filter or default.", column=name))

    normalized = body.map(lambda v: "" if is_blank(v) else show(v, 10000).casefold())
    dup_mask = normalized.duplicated(keep="first")
    duplicates = int(dup_mask.sum())
    if duplicates:
        examples = [rows[i] for i, d in enumerate(dup_mask) if d][:10]
        issues.append(issue("check", "%s (for example row %d)." % (plural(duplicates, "row is an exact copy of an earlier row", "rows are exact copies of earlier rows"), examples[0]), "Remove them if they are accidental, or they will be counted twice.", rows=examples))

    for note in notes:
        issues.append(issue("info", note, ""))
    order = {"check": 0, "info": 1}
    issues.sort(key=lambda i: order.get(i["level"], 2))

    payload = {
        "ok": True,
        "file": ARGS["inputName"],
        "source": source,
        "rows": total,
        "columns": len(columns),
        "duplicateRows": duplicates,
        "summary": {
            "types": dict(Counter(c["type"] for c in columns)),
            "columnsWithMissing": sum(1 for c in columns if c["missing"]),
            "thingsToCheck": sum(1 for i in issues if i["level"] == "check"),
        },
        "thingsToCheck": issues[:60],
        "columnDetails": columns[:200],
        "relationships": relationships(numeric),
        "notes": [
            "Rows are numbered as in the original file, so they can be found there.",
            "Statistics leave out blanks, placeholders such as 'N/A', spreadsheet errors and values that don't fit the column's type; each is counted separately.",
            "Relationships use Spearman's rank correlation (it also catches curved patterns); a strong relationship is not evidence that one thing causes the other.",
        ],
    }
    if len(columns) > 200:
        payload["notes"].append("Only the first 200 of %d columns are described in detail." % len(columns))
    if ARGS.get("report"):
        payload["charts"] = {
            "columns": charts,
            "missing": [{"column": c["name"], "percent": c["missingPercent"] or 0} for c in columns],
            "scatter": scatter_matrix(numeric, total),
        }
        write_summary_workbook(payload, columns, issues)
    emit(payload)


def write_summary_workbook(payload, columns, issues):
    folder = os.path.join("output", ARGS.get("folderName") or "profile")
    os.makedirs(folder, exist_ok=True)
    keys = ["name", "type", "count", "missing", "missingPercent", "mean", "median", "mode", "std", "min", "q1", "q3", "max", "sum", "outliers", "distinct", "earliest", "latest", "notNumbers", "notDates"]
    table = pd.DataFrame([{k: (", ".join(map(str, c[k])) if isinstance(c.get(k), list) else c.get(k)) for k in keys} for c in columns])
    checks = pd.DataFrame([{"level": i["level"], "what": i["text"], "what to do": i["action"], "column": i.get("column", "")} for i in issues])
    pairs = pd.DataFrame(payload["relationships"]) if payload["relationships"] else pd.DataFrame(columns=["a", "b", "rows", "pearson", "spearman", "description"])
    try:
        engine = "xlsxwriter"
        __import__("xlsxwriter")
    except Exception:
        engine = "openpyxl"
    with pd.ExcelWriter(os.path.join(folder, "summary.xlsx"), engine=engine) as writer:
        table.to_excel(writer, sheet_name="Columns", index=False)
        checks.to_excel(writer, sheet_name="Things to check", index=False)
        pairs.to_excel(writer, sheet_name="Relationships", index=False)


run(main)
