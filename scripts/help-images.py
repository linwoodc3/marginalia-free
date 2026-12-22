"""Compress the guide screenshots for the offline help page.

Run after changing docs/user/images. test/offlineHelp.test.mjs fails until you do.
"""
import hashlib, json, pathlib, re
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
source, out = root / 'docs/user/images', root / 'src/help/images'
pages = list((root / 'docs/user').glob('*.md')) + list((root / 'docs/user/translations').glob('*/*.md'))
used = sorted({name for p in pages for name in re.findall(r'\]\((?:\.\./)*images/([^)\s]+\.png)', p.read_text('utf-8'))})

out.mkdir(parents=True, exist_ok=True)
for old in out.glob('*.webp'):
    old.unlink()
record = {}
for name in used:
    Image.open(source / name).convert('RGB').save(out / (name[:-4] + '.webp'), 'WEBP', quality=82, method=6)
    record[name] = hashlib.sha256((source / name).read_bytes()).hexdigest()
(out / 'sources.json').write_text(json.dumps(record, indent=1) + '\n')
print(f'{len(record)} screenshots written to {out}')
