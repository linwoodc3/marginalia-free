# Run with sh (see Usage). No interpreter line at the top, and file names written with [.]: the air-gap move rewrites both, so this file stays as it is on the way.
# Starts the separate Obsidian used for help screenshots (scripts/capture-help-shots.mjs).
#
# It runs with its own empty home folder, so the screenshots never show this
# computer's own plugins, connectors or skills (~/.claude, ~/.codex,
# ~/.config/opencode). It uses its own Obsidian profile, so it never touches
# the Obsidian you work in. Debugging port: 9333.
#
#   sh scripts/start-shots-obsidian[.]sh            # start
#   sh scripts/start-shots-obsidian[.]sh --restart  # quit the shots copy first
set -eu

SHOTS="${MARGINALIA_SHOTS_DIR:-$HOME/marginalia-shots}"
FAKE_HOME="$SHOTS/home"
PROFILE="$SHOTS/obsidian-profile"
APP="${OBSIDIAN_APP:-/Applications/Obsidian.app/Contents/MacOS/Obsidian}"
mkdir -p "$FAKE_HOME/Library" "$PROFILE"
# macOS finds the login keychain through the home folder; without this link a
# "Keychain Not Found" dialog blocks Obsidian. Only the keychain is shared.
[ -e "$FAKE_HOME/Library/Keychains" ] || ln -s "$HOME/Library/Keychains" "$FAKE_HOME/Library/Keychains"
# Claude Code is found through the home folder too (for example inside the VS Code
# extension). Link only those program folders so the chat engine still works.
mkdir -p "$FAKE_HOME/.vscode/extensions"
for ext in "$HOME"/.vscode/extensions/anthropic.claude-code-*; do
  [ -d "$ext" ] && [ ! -e "$FAKE_HOME/.vscode/extensions/$(basename "$ext")" ] && ln -s "$ext" "$FAKE_HOME/.vscode/extensions/$(basename "$ext")"
done
for bin in .local/bin/claude .claude/local/claude; do
  if [ -e "$HOME/$bin" ] && [ ! -e "$FAKE_HOME/$bin" ]; then mkdir -p "$FAKE_HOME/$(dirname "$bin")"; ln -s "$HOME/$bin" "$FAKE_HOME/$bin"; fi
done

running() { pgrep -f -- "--user-data-dir=$PROFILE" >/dev/null 2>&1; }

if [ "${1:-}" = "--restart" ] && running; then
  # Only the shots copy: matched by its own profile folder.
  pkill -f -- "--user-data-dir=$PROFILE" || true
  i=0; while running && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done
fi

if running; then
  echo "The screenshots Obsidian is already running (port 9333)."
  exit 0
fi

HOME="$FAKE_HOME" nohup "$APP" --remote-debugging-port=9333 --user-data-dir="$PROFILE" >/dev/null 2>&1 &
i=0
until curl -s -m 1 http://127.0.0.1:9333/json/version >/dev/null 2>&1; do
  i=$((i + 1)); [ $i -gt 60 ] && { echo "Obsidian did not open port 9333." >&2; exit 1; }
  sleep 0.5
done
echo "Screenshots Obsidian started with an empty home folder: $FAKE_HOME"
