#!/usr/bin/env bash
# Full Marginalia setup for Debian/Ubuntu x86-64. Run beside the packaged ZIP.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
zip="$here/marginalia-plugin-linux-x64.zip"
vault="${1:-$HOME/Documents/Marginalia}"
node_version=22.22.2
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

say() { printf '\n%s\n' "$*"; }
fail() { printf 'Setup stopped: %s\n' "$*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }
if [ "$(uname -s)-$(uname -m)" != Linux-x86_64 ]; then fail 'This installer is for Linux x86-64.'; fi
if ! has apt-get || ! has dpkg; then fail 'This installer currently supports Debian and Ubuntu. No changes were made.'; fi
[ -f "$zip" ] || fail "The Marginalia download is missing: $zip"

say 'Checking the system tools'
sudo apt-get update
sudo apt-get install -y ca-certificates curl python3 bubblewrap socat ripgrep xz-utils

if ! has node || ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number); process.exit(major>20 || major===20 && minor>=11 ? 0 : 1)' 2>/dev/null; then
  say "Installing Node.js $node_version"
  name="node-v${node_version}-linux-x64.tar.xz"
  curl -fL "https://nodejs.org/dist/v${node_version}/$name" -o "$work/$name"
  curl -fL "https://nodejs.org/dist/v${node_version}/SHASUMS256.txt" -o "$work/SHASUMS256.txt"
  expected="$(awk -v name="$name" '$2 == name {print $1}' "$work/SHASUMS256.txt")"
  [ -n "$expected" ] || fail 'The Node.js checksum list did not contain the download.'
  printf '%s  %s\n' "$expected" "$work/$name" | sha256sum -c -
  sudo mkdir -p "/opt/marginalia/node-v${node_version}"
  sudo tar -xJf "$work/$name" -C "/opt/marginalia/node-v${node_version}" --strip-components=1
  for tool in node npm npx; do sudo ln -sfn "/opt/marginalia/node-v${node_version}/bin/$tool" "/usr/local/bin/$tool"; done
fi
has node || fail 'Node.js did not start after installation.'
has npm || fail 'npm did not start after Node.js installation.'

say 'Checking Obsidian'
if ! has obsidian; then
  curl -fL -H 'User-Agent: marginalia-installer' \
    https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest -o "$work/obsidian-release.json"
  url="$(python3 - "$work/obsidian-release.json" <<'PY'
import json, re, sys
data = json.load(open(sys.argv[1]))
assets = [a['browser_download_url'] for a in data['assets'] if re.search(r'(amd64|x86_64)\.deb$', a['name'], re.I)]
if len(assets) != 1:
    raise SystemExit('The latest Obsidian release did not have one Linux x64 .deb.')
print(assets[0])
PY
)"
  curl -fL "$url" -o "$work/obsidian.deb"
  sudo apt-get install -y "$work/obsidian.deb"
fi
has obsidian || fail 'Obsidian did not start after installation.'

say 'Preparing your vault'
if has pgrep && pgrep -x obsidian >/dev/null; then
  fail 'Close Obsidian and run setup again so settings and conversations are saved safely.'
fi
mkdir -p "$vault/.obsidian"
if [ ! -e "$vault/Welcome.md" ]; then
  printf '# Welcome\n\nOpen Marginalia from the left ribbon to start.\n' > "$vault/Welcome.md"
fi

say 'Checking and installing Marginalia'
python3 - "$zip" "$work" <<'PY'
import os, sys, zipfile
archive, dest = sys.argv[1:]
with zipfile.ZipFile(archive) as z:
    for file in ('sync.mjs', 'release-zip.mjs'):
        name = 'marginalia/skills/marginalia-obsidian-sync/scripts/' + file
        with open(os.path.join(dest, file), 'wb') as out:
            out.write(z.read(name))
PY
node "$work/sync.mjs" --release --source "$zip" --vault "$vault" --dry-run
node "$work/sync.mjs" --release --source "$zip" --vault "$vault"
plugin="$vault/.obsidian/plugins/marginalia"
python3 - "$vault" <<'PY'
import json, os, sys
vault = sys.argv[1]
file = os.path.join(vault, '.obsidian', 'community-plugins.json')
plugins = json.load(open(file)) if os.path.exists(file) else []
if not isinstance(plugins, list):
    raise SystemExit('The Obsidian community plugin list is not an array.')
if 'marginalia' not in plugins:
    plugins.append('marginalia')
    with open(file, 'w') as f: json.dump(plugins, f, indent=2)
PY

say 'Preparing Python analysis'
if [ -f "$plugin/.marginalia-python/bin/python3" ]; then
  helper="$here/apply-seccomp"
  [ -f "$helper" ] || fail 'The Linux sandbox helper is missing from this installer.'
  mkdir -p "$plugin/vendor/seccomp/x64"
  install -m 755 "$helper" "$plugin/vendor/seccomp/x64/apply-seccomp"
  [ -e "$plugin/.marginalia-python/bin/python" ] || ln -s python3 "$plugin/.marginalia-python/bin/python"
  "$plugin/.marginalia-python/bin/python" -c 'import pandas, matplotlib, docx, pptx, openpyxl, pdfplumber'
  bwrap --version
  socat -V >/dev/null
fi

if [ -t 0 ]; then
  printf '\nHave a Marginalia Pro or Team key to add now? [y/N] '
  read -r answer
  if [[ "$answer" =~ ^[Yy]([Ee][Ss])?$ ]]; then
    printf 'Paste the key (input is hidden): '
    read -rs key
    printf '\n'
    if [[ "$key" =~ ^MARGINALIA-1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]]; then
      printf '%s' "$key" | python3 -c 'import json,os,sys,tempfile; p=sys.argv[1]; d=json.load(open(p)) if os.path.exists(p) else {}; d["licenseKey"]=sys.stdin.read(); fd,t=tempfile.mkstemp(dir=os.path.dirname(p)); os.chmod(t,0o600); f=os.fdopen(fd,"w"); json.dump(d,f); f.close(); os.replace(t,p)' "$plugin/data.json"
      say 'Key saved. Marginalia will check it offline when the vault opens.'
    else
      say 'That key does not have the expected form. Add it later in Marginalia Settings > License.'
    fi
    unset key
  fi
fi

say 'Installing chat runtimes'
export PATH="$HOME/.local/bin:$HOME/.codex/bin:$HOME/.opencode/bin:$PATH"
if ! has opencode; then curl -fsSL https://opencode.ai/install | bash -s -- --no-modify-path; fi
if ! has claude; then curl -fsSL https://claude.ai/install.sh | bash; fi
if ! has codex; then curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh; fi
for tool in opencode claude codex; do
  has "$tool" || fail "$tool did not appear after setup. Check the network connection and run the installer again."
  "$tool" --version || fail "$tool was installed but did not start."
done

say 'Registering and opening the vault'
python3 - "$vault" <<'PY'
import json, os, secrets, sys, time
vault = os.path.abspath(sys.argv[1])
file = os.path.expanduser('~/.config/obsidian/obsidian.json')
os.makedirs(os.path.dirname(file), exist_ok=True)
data = json.load(open(file)) if os.path.exists(file) else {}
vaults = data.setdefault('vaults', {})
if not any(os.path.abspath(v.get('path', '')) == vault for v in vaults.values()):
    vaults[secrets.token_hex(8)] = {'path': vault, 'ts': int(time.time() * 1000)}
with open(file, 'w') as f: json.dump(data, f)
PY
uri="$(python3 -c 'import sys,urllib.parse;print("obsidian://open?path="+urllib.parse.quote(sys.argv[1]))' "$vault")"
obsidian "$uri" >/dev/null 2>&1 &
say 'Installed. In Obsidian, allow community plugins if asked, then open Marginalia and connect your AI account or model.'
