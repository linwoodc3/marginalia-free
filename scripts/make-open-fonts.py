"""Make the open-licensed fonts used by Marginalia's free and pro editions.

    python3 scripts/make-open-fonts.py --source DIR

DIR holds the original files from Google Fonts' repository (github.com/google/fonts):
  ofl/geist/Geist[wght].ttf                  -> geist.ttf
  ofl/literata/Literata[opsz,wght].ttf       -> literata.ttf
  ofl/literata/Literata-Italic[opsz,wght].ttf -> literata-italic.ttf
  each folder's OFL.txt                      -> geist.OFL.txt, literata.OFL.txt

Writes assets/fonts/open/:
  Geist-Variable.ttf        Geist as published (weight 100-900): interface, reports, charts, movies
  Literata-Text.ttf         Literata with optical size fixed at 12 (text), weight 200-900: reading
  Literata-Text-Italic.ttf  the same for italic
  Geist-OFL.txt, Literata-OFL.txt

Both are under the SIL Open Font License 1.1, which allows bundling and selling with
software; neither declares a Reserved Font Name, so the trimmed Literata keeps its name.
Stands in for Anthropic Sans and Bookerly, which only the personal edition uses.
"""
import argparse
import shutil
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/fonts/open"


def text_instance(src: Path, dst: Path) -> None:
    font = instancer.instantiateVariableFont(TTFont(src), {"opsz": 12})
    font.save(dst)
    axes = [(a.axisTag, a.minValue, a.maxValue) for a in TTFont(dst)["fvar"].axes]
    print(f"{dst.name}: {dst.stat().st_size // 1024} KB, axes {axes}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", type=Path, required=True)
    src = ap.parse_args().source
    OUT.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src / "geist.ttf", OUT / "Geist-Variable.ttf")
    print(f"Geist-Variable.ttf: {(OUT / 'Geist-Variable.ttf').stat().st_size // 1024} KB")
    text_instance(src / "literata.ttf", OUT / "Literata-Text.ttf")
    text_instance(src / "literata-italic.ttf", OUT / "Literata-Text-Italic.ttf")
    shutil.copyfile(src / "geist.OFL.txt", OUT / "Geist-OFL.txt")
    shutil.copyfile(src / "literata.OFL.txt", OUT / "Literata-OFL.txt")


if __name__ == "__main__":
    main()
