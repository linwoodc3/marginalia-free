# marginalia_extract_images: save every image in a docx/pptx/xlsx and report
# where each appears, its alt text and its metadata.
# Requires ooxml_common.py (prepended) and ARGS = {"inputName"}.
import csv
import hashlib
import io
import os

try:
    from PIL import ExifTags, Image
except Exception as exc:  # pragma: no cover - reported, not fatal
    Image = None
    PIL_ERROR = str(exc)
else:
    PIL_ERROR = None

IMAGE_REL = ("/image",)
EXIF_FIELDS = {271: "cameraMake", 272: "cameraModel", 305: "software", 306: "modified", 315: "artist", 33432: "copyright"}
EXIF_IFD_FIELDS = {36867: "taken", 36868: "digitized"}


def gps_decimal(values, ref):
    try:
        degrees, minutes, seconds = (float(v) for v in values)
    except (TypeError, ValueError):
        return None
    result = degrees + minutes / 60.0 + seconds / 3600.0
    return round(-result if ref in ("S", "W") else result, 6)


def image_metadata(data):
    meta = {"format": None, "widthPx": None, "heightPx": None, "dpi": None, "exif": None, "gps": None, "readError": None}
    if Image is None:
        meta["readError"] = "Pillow is not importable: %s" % PIL_ERROR
        return meta
    try:
        with Image.open(io.BytesIO(data)) as img:
            meta["format"] = img.format
            meta["widthPx"], meta["heightPx"] = img.size
            dpi = img.info.get("dpi")
            if dpi:
                meta["dpi"] = [round(float(d), 1) for d in dpi]
            exif = img.getexif()
            fields = {}
            for tag, key in EXIF_FIELDS.items():
                if exif.get(tag):
                    fields[key] = str(exif.get(tag)).strip("\x00 ")
            try:
                sub = exif.get_ifd(ExifTags.IFD.Exif)
                for tag, key in EXIF_IFD_FIELDS.items():
                    if sub.get(tag):
                        fields[key] = str(sub.get(tag)).strip("\x00 ")
            except Exception:
                pass
            try:
                gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
                if gps and gps.get(2) and gps.get(4):
                    meta["gps"] = {"latitude": gps_decimal(gps.get(2), gps.get(1)), "longitude": gps_decimal(gps.get(4), gps.get(3))}
            except Exception:
                pass
            meta["exif"] = fields or None
    except Exception as exc:
        # EMF/WMF (common in older Office files) only open on Windows; the file
        # is still saved, it just has no size or metadata here.
        meta["readError"] = "%s: %s" % (type(exc).__name__, exc)
    return meta


def safe_name(name):
    keep = "".join(ch if ch.isalnum() or ch in "-_." else "_" for ch in name)
    return keep.strip("._") or "image"


def main():
    pkg = Package(ARGS["inputName"])
    locator = PlacementLocator(pkg)
    # The server picks the folder so a re-run never mixes old and new files.
    folder_name = ARGS.get("folderName") or "%s-images" % safe_name(os.path.splitext(ARGS["inputName"])[0])
    out_dir = os.path.join("output", folder_name)
    os.makedirs(out_dir, exist_ok=True)

    images = {}
    skipped = set()
    external = []
    placements = []
    for part, el, rel in find_placements(pkg, IMAGE_REL):
        info = locator.shape_info(el)
        where = locator.locate(part, el)
        if rel["external"]:
            external.append(dict(where, url=rel["target"], **info))
            continue
        target = rel["target"]
        if target not in pkg.names:
            continue
        if target in skipped:
            continue
        if target not in images:
            try:
                data = pkg.read(target)
            except PartError as exc:
                warn("image %s was skipped: %s" % (target, exc))
                skipped.add(target)
                continue
            number = len(images) + 1
            saved = "%03d-%s" % (number, safe_name(os.path.basename(target)))
            with open(os.path.join(out_dir, saved), "wb") as handle:
                handle.write(data)
            entry = {
                "n": number,
                "file": "%s/%s" % (folder_name, saved),
                "sourcePart": target,
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "placements": [],
            }
            entry.update(image_metadata(data))
            images[target] = entry
        placement = dict(where, **info)
        images[target]["placements"].append(placement)
        placements.append((images[target], placement))

    referenced = set(images) | skipped
    unreferenced = sorted(n for n in pkg.names if "/media/" in n and n not in referenced)
    by_hash = {}
    for entry in images.values():
        by_hash.setdefault(entry["sha256"], []).append(entry["file"])
    duplicates = [files for files in by_hash.values() if len(files) > 1]
    missing_alt = [p for _, p in placements if not p["altText"] and not p["decorative"]]

    csv_path = os.path.join(out_dir, "images.csv")
    columns = ["file", "slide", "sheet", "cell", "part", "paragraph", "heading", "name", "altText", "title", "decorative", "displayedCm", "widthPx", "heightPx", "format", "bytes", "sha256", "cameraMake", "cameraModel", "taken", "gpsLatitude", "gpsLongitude"]
    with open(csv_path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for entry, placement in placements:
            exif = entry.get("exif") or {}
            gps = entry.get("gps") or {}
            row = dict(placement)
            row.update({
                "file": entry["file"],
                "displayedCm": "x".join(str(v) for v in placement["displayedCm"]) if placement.get("displayedCm") else "",
                "widthPx": entry["widthPx"],
                "heightPx": entry["heightPx"],
                "format": entry["format"],
                "bytes": entry["bytes"],
                "sha256": entry["sha256"],
                "cameraMake": exif.get("cameraMake"),
                "cameraModel": exif.get("cameraModel"),
                "taken": exif.get("taken"),
                "gpsLatitude": gps.get("latitude"),
                "gpsLongitude": gps.get("longitude"),
            })
            writer.writerow(row)

    image_list = sorted(images.values(), key=lambda e: e["n"])
    emit({
        "ok": True,
        "file": ARGS["inputName"],
        "kind": pkg.kind,
        "outputFolder": folder_name,
        "manifest": "%s/images.csv" % folder_name,
        "summary": {
            "images": len(image_list),
            "placements": len(placements),
            "missingAltText": len(missing_alt),
            "decorative": sum(1 for _, p in placements if p["decorative"]),
            "withGps": sum(1 for e in image_list if e.get("gps")),
            "duplicateGroups": len(duplicates),
            "unreferencedMedia": len(unreferenced),
            "externalLinks": len(external),
        },
        "images": image_list[:500],
        "duplicates": duplicates,
        "unreferencedMedia": unreferenced,
        "externalLinks": external,
        "truncated": len(image_list) > 500,
        "notes": ([
            "No images were found. Charts, SmartArt and shapes drawn in Office are not images; use marginalia_chart_data for charts."
        ] if not image_list and not external else []) + [
            "Images saved once each, even when placed several times; every placement is listed under the image and in images.csv.",
            "missingAltText counts placements with no alt text that are not marked decorative.",
            "unreferencedMedia are image files inside the document that nothing displays (often left behind after edits); they are not saved.",
        ],
    })


run(main)
