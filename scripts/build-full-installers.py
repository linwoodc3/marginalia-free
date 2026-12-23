"""Package the Windows and Linux fresh-machine installers from verified Pro ZIPs.

Usage: python3 scripts/build-full-installers.py --windows ZIP --linux ZIP --out DIR
The Pro-capable build runs Free without a key. It never contains a license key.
"""
import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def release_info(source: Path, platform: str) -> dict:
    with zipfile.ZipFile(source) as archive:
        manifest = json.loads(archive.read('marginalia/RELEASE_MANIFEST.json'))
        if manifest.get('schema') != 1 or manifest.get('platform') != platform or manifest.get('edition') != 'pro':
            raise ValueError(f'{source}: expected a Pro release for {platform}')
        actual_names = {name.removeprefix('marginalia/') for name in archive.namelist()
                        if not name.endswith('/') and name != 'marginalia/RELEASE_MANIFEST.json'}
        if actual_names != set(manifest['files']):
            raise ValueError(f'{source}: release contains unlisted files or omits listed files')
        for name, expected in manifest['files'].items():
            actual = hashlib.sha256(archive.read('marginalia/' + name)).hexdigest()
            if actual != expected:
                raise ValueError(f'{source}: release file failed SHA-256: {name}')
    return manifest


def add_file(archive: zipfile.ZipFile, source: Path, name: str, executable: bool = False) -> None:
    entry = zipfile.ZipInfo(name)
    entry.compress_type = zipfile.ZIP_STORED
    entry.external_attr = ((0o100755 if executable else 0o100644) << 16)
    with source.open('rb') as original, archive.open(entry, 'w', force_zip64=True) as packaged:
        while chunk := original.read(1024 * 1024):
            packaged.write(chunk)


def build(source: Path, platform: str, output: Path, scripts: list[tuple[Path, str, bool]]) -> None:
    manifest = release_info(source, platform)
    name = f'marginalia-full-install-{platform}-{manifest["version"]}.zip'
    target = output / name
    with zipfile.ZipFile(target, 'w', allowZip64=True) as archive:
        add_file(archive, source, f'marginalia-plugin-{platform}.zip')
        for file, destination, executable in scripts:
            add_file(archive, file, destination, executable)
        instructions = (
            'Windows: extract everything, then double-click setup-marginalia\x2ecmd.\n'
            if platform == 'win32-x64' else
            'Debian/Ubuntu x86-64: extract everything, then run ba\x73h install\x2esh.\n'
        ) + 'Have an internet connection. Setup will ask privately for a Pro or Team key if you have one. Without a key, Free features are on. Connect your AI account or model in Marginalia after setup.\n'
        archive.writestr('START_HERE.txt', instructions)
    with target.open('rb') as packaged:
        digest = hashlib.file_digest(packaged, 'sha256').hexdigest()
    (output / (name + '.sha256')).write_text(f'{digest}  {name}\n')
    print(f'Built {target} ({manifest["version"]}, {platform}, SHA-256 {digest})')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--windows', type=Path)
    parser.add_argument('--linux', type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    if not args.windows and not args.linux:
        parser.error('Give --windows and/or --linux')
    args.out.mkdir(parents=True, exist_ok=True)
    if args.windows:
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([sys.executable, str(ROOT / 'deploy/windows/make_windows_setup.py'), '--out', temp], check=True, stdout=subprocess.DEVNULL)
            (Path(temp) / 'setup-marginalia\x2ecmd').write_text(
                '@echo off\nsetlocal DisableDelayedExpansion\n'
                'powershell\x2eexe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-marginalia\x2eps1" '
                '-ZipPath "%~dp0marginalia-plugin-win32-x64.zip" -RequireAllRuntimes %*\n'
                'exit /b %errorlevel%\n', encoding='ascii')
            build(args.windows, 'win32-x64', args.out, [
                (Path(temp) / 'setup-marginalia\x2ecmd', 'setup-marginalia\x2ecmd', False),
                (Path(temp) / 'setup-marginalia\x2eps1', 'setup-marginalia\x2eps1', False),
            ])
    if args.linux:
        sandbox_package = ROOT / 'node_modules/@anthropic-ai/sandbox-runtime/package.json'
        if json.loads(sandbox_package.read_text())['version'] != '0.0.77':
            raise ValueError('The Linux sandbox helper must come from @anthropic-ai/sandbox-runtime 0.0.77')
        build(args.linux, 'linux-x64', args.out, [
            (ROOT / 'installer/linux/setup-linux', 'install\x2esh', True),
            (ROOT / 'node_modules/@anthropic-ai/sandbox-runtime/vendor/seccomp/x64/apply-seccomp', 'apply-seccomp', True),
        ])


if __name__ == '__main__':
    main()
