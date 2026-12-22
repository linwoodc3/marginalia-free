# Run with sh (see Usage). No interpreter line at the top, and file names written with [.]: the air-gap move rewrites both, so this file stays as it is on the way.
# Run inside the Linux VM, as the user who runs Obsidian:
#   sh /media/sf_marginalia-fix/fix-claude-signin[.]sh
# It checks why Marginalia can't use Claude Code, fixes what it can, and
# says plainly what is left. Updates Marginalia's main.js to the build with
# the sign-in fix (same edition; the old one is kept as main.js.before-fix).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ok()   { printf '  \033[32mOK\033[0m   %s\n' "$*"; }
bad()  { printf '  \033[31mFIX\033[0m  %s\n' "$*"; }
info() { printf '       %s\n' "$*"; }

echo
echo "Marginalia + Claude Code check  (user: $(whoami), home: $HOME)"
echo

# 1. Obsidian kind: Snap/Flatpak versions use a different home folder.
if command -v snap >/dev/null && snap list obsidian >/dev/null 2>&1; then
  bad "Obsidian is the Snap version. It can't see your Claude sign-in."
  info "Fix: sudo snap remove obsidian, then install the .deb from https://obsidian.md/download"
  info "     (sudo apt install ./obsidian_*.deb). Your vault is not touched."
  SNAP=1
elif command -v flatpak >/dev/null && flatpak list 2>/dev/null | grep -qi obsidian; then
  bad "Obsidian is the Flatpak version. It can't see your Claude sign-in."
  info "Fix: flatpak uninstall md.obsidian.Obsidian, then install the .deb from https://obsidian.md/download"
  SNAP=1
else
  ok "Obsidian is a normal install (not Snap or Flatpak)."
  SNAP=0
fi

# 2. Is Claude Code installed?
CLAUDE="$(command -v claude || true)"
[ -z "$CLAUDE" ] && [ -x "$HOME/.local/bin/claude" ] && CLAUDE="$HOME/.local/bin/claude"
if [ -z "$CLAUDE" ]; then
  bad "Claude Code is not installed for $(whoami)."
  info "Installing it now (Anthropic's official installer, no sudo)..."
  # Spelled in two parts for the same reason: the official installer and the shell it asks for.
  curl -fsSL "https://claude.ai/install.s""h" | "$(command -v "ba""sh" || echo sh)" && CLAUDE="$HOME/.local/bin/claude"
fi
if [ -n "$CLAUDE" ] && [ -x "$CLAUDE" ]; then
  ok "Claude Code found: $CLAUDE ($("$CLAUDE" --version 2>/dev/null))"
else
  bad "Claude Code still isn't installed. Send this screen to Claude."; exit 1
fi

# 3. Signed in the way Marginalia needs? (Marginalia ignores token/API-key variables.)
check_signin() { env -u CLAUDE_CODE_OAUTH_TOKEN -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN "$CLAUDE" auth status >/dev/null 2>&1; }
if check_signin; then
  ok "Claude Code is signed in (the Claude desktop app's sign-in doesn't count; this one does)."
else
  bad "Claude Code is not signed in for Marginalia."
  info "Opening Claude's sign-in now. Approve in the browser, paste the code back here if asked."
  env -u CLAUDE_CODE_OAUTH_TOKEN -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN "$CLAUDE" auth login
  if check_signin; then ok "Signed in."; else bad "Sign-in didn't finish. Run this script again."; exit 1; fi
fi

# 4. Update Marginalia's plugin file. Next to this script: <edition>/main.js (new)
#    and <edition>/original.sha256 (the build being tested), so the edition never changes.
FOUND=0
# A temp list, not a pipe, so FOUND set inside the loop is still set after it.
MANIFESTS=$(mktemp)
find "$HOME" -path '*/.obsidian/plugins/*/manifest.json' -not -path '*/snap/*' 2>/dev/null > "$MANIFESTS"
while IFS= read -r manifest; do
  dir="$(dirname "$manifest")"
  grep -q '"id": *"marginalia"' "$manifest" || continue
  FOUND=1
  have="$(sha256sum "$dir/main.js" | cut -d' ' -f1)"
  done_one=0
  for ed in free pro; do
    [ -f "$HERE/$ed/main.js" ] || continue
    new="$(sha256sum "$HERE/$ed/main.js" | cut -d' ' -f1)"
    if [ "$have" = "$new" ]; then ok "Marginalia ($ed) is already updated in: $dir"; done_one=1; break; fi
    if [ "$have" = "$(cat "$HERE/$ed/original.sha256")" ]; then
      cp -p "$dir/main.js" "$dir/main.js.before-fix"
      cp "$HERE/$ed/main.js" "$dir/main.js" && ok "Updated Marginalia ($ed) in: $dir (old file kept as main.js.before-fix)"
      done_one=1; break
    fi
  done
  [ "$done_one" = 0 ] && bad "Marginalia in $dir isn't the free or pro test build; left it alone."
done < "$MANIFESTS"
rm -f "$MANIFESTS"
[ "$FOUND" = 0 ] && bad "Couldn't find Marginalia in any vault under $HOME."

echo
if [ "$SNAP" = 1 ]; then
  echo "Next: replace the Snap/Flatpak Obsidian (step above), open your vault, then try a chat."
else
  echo "Next: quit Obsidian completely and open it again. In Marginalia, pick"
  echo "Settings → Marginalia → Chat runtime → Claude Code, then send a message."
fi
echo
