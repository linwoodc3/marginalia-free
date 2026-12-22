"""Stage one downloaded Marginalia plugin ZIP without executing its contents."""
import argparse
import json
import shutil
import stat
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

FILES = {'main.js', 'styles.css', 'manifest.json', 'versions.json', 'doc-tools.cjs',
         'marginalia-analysis-mcp.cjs', 'marginalia-research-mcp.cjs', 'marginalia-tool-shim.cjs', 'pdf.worker.mjs', 'sql-wasm.wasm'}
REQUIRED = FILES - {'versions.json'}


def prepare(source, output_parent=None):
    with zipfile.ZipFile(source) as archive:
        entries = archive.infolist()
        seen = set()
        total = 0
        for entry in entries:
            parts = PurePosixPath(entry.filename).parts
            if not parts or entry.filename.startswith('/') or '\\' in entry.filename or '..' in parts or ':' in parts[0]:
                raise ValueError(f'Unsafe archive path: {entry.filename}')
            if entry.filename in seen:
                raise ValueError(f'Duplicate archive entry: {entry.filename}')
            seen.add(entry.filename)
            mode = entry.external_attr >> 16
            if stat.S_ISLNK(mode) or (stat.S_IFMT(mode) and not (stat.S_ISREG(mode) or stat.S_ISDIR(mode))):
                raise ValueError(f'Unsupported archive entry: {entry.filename}')
            total += entry.file_size
            if total > 1024 * 1024 * 1024:
                raise ValueError('Release archive exceeds the 1 GiB staging limit.')
        roots = []
        for entry in entries:
            if PurePosixPath(entry.filename).name != 'manifest.json' or entry.is_dir():
                continue
            if entry.file_size > 1024 * 1024:
                raise ValueError('Plugin manifest is unexpectedly large.')
            try:
                manifest = json.loads(archive.read(entry))
            except (ValueError, UnicodeError):
                continue
            if isinstance(manifest, dict) and manifest.get('id') == 'marginalia':
                roots.append(PurePosixPath(entry.filename).parent)
        if len(roots) != 1:
            raise ValueError('ZIP must contain exactly one Marginalia plugin manifest.')
        root = roots[0]
        selected = {}
        for entry in entries:
            if entry.is_dir():
                continue
            try:
                relative = PurePosixPath(entry.filename).relative_to(root)
            except ValueError:
                continue
            if str(relative) in FILES or relative.parts[0] in {'fonts', 'assets', 'skills', 'plugins', 'knowledge-work-suite'}:
                selected[str(relative)] = entry
        missing = REQUIRED - selected.keys()
        if missing or not any(p.startswith('fonts/') for p in selected) or not any(p.startswith('assets/') for p in selected):
            raise ValueError('This is not a complete prebuilt plugin release. Missing runtime files/assets: ' + ', '.join(sorted(missing)) + '. A GitHub source-code ZIP must be built separately.')
        stage = Path(tempfile.mkdtemp(prefix='marginalia-release-', dir=output_parent))
        try:
            for relative, entry in selected.items():
                target = stage / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as src, target.open('xb') as dst:
                    shutil.copyfileobj(src, dst)
            return str(stage)
        except BaseException:
            shutil.rmtree(stage)
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip_path')
    parser.add_argument('--output-parent')
    args = parser.parse_args()
    print(json.dumps({'source': prepare(args.zip_path, args.output_parent)}))


if __name__ == '__main__':
    main()
