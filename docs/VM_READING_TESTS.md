# Reading tests in a VirtualBox VM

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Tests on this Mac prove the code. A clean Windows or Linux VM proves that someone with a fresh computer can install Marginalia and that it reads their files. This guide takes about an hour the first time and ten minutes after that, because each run restores a clean snapshot.

## What you need

- VirtualBox 7 (`VBoxManage --version`).
- An installer image (ISO) you supply. The script downloads nothing:
  - Windows 11: Microsoft's "Download Windows 11 Disk Image (ISO) for x64 devices" page. An unactivated install is enough for testing.
  - Ubuntu 24.04 Desktop (amd64) from ubuntu.com.
- About 80 GB free for Windows, 40 GB for Ubuntu.

## 1. Make the kit

```sh
npm run build
node scripts/vm-test/make-test-kit.mjs ~/marginalia-vm-kit
```

The kit holds `test vault/` (Marginalia already installed in `.obsidian/plugins/marginalia`, plus one Word, Excel, PowerPoint, PDF, CSV and saved email file) and `READING CHECKLIST.md`. Each sample holds one invented fact found nowhere else, so an answer that contains it proves the file was read. The samples are made by Marginalia's own writers, and the script's run already read each one back on this Mac.

`main.js` carries the built-in Google sign-in app. The kit stays on this computer and in the VM; do not share it.

For the Python analysis checks (checklist item 9), also copy the platform release ZIP into the kit: `marginalia-plugin-win32-x64.zip` or `marginalia-plugin-linux-x64.zip`, built on that OS (see [RUNTIME_PACKAGING.md](RUNTIME_PACKAGING.md)). The plugin files alone read every file type without Python or Node.

## 2. Create the VM

```sh
sh scripts/vm-test/create-vm[.]sh windows ~/Downloads/Win11_English_x64.iso ~/marginalia-vm-kit
# or
sh scripts/vm-test/create-vm[.]sh ubuntu ~/Downloads/ubuntu-24.04-desktop-amd64.iso ~/marginalia-vm-kit
```

It installs the system unattended (user `tester`, password `marginalia-test`), shares the kit read-only as `kit`, and takes a snapshot named `clean` when you press Return.

## 3. In the VM

1. Copy `test vault` from the shared `kit` folder to the desktop. Obsidian needs a vault it can write to.
2. Install Obsidian from obsidian.md (Windows installer, or the AppImage or .deb on Ubuntu).
3. Open the copied folder as a vault, choose **Trust author and enable plugins**.
4. Settings → Marginalia: connect a model. The built-in engine needs only a provider key. OpenCode, Claude Code or Codex must be installed in the VM first.
5. Work through `READING CHECKLIST.md`, one new conversation per question. Write pass or fail and the engine next to each line.

## 4. Start over

```sh
VBoxManage controlvm marginalia-win11 poweroff
VBoxManage snapshot marginalia-win11 restore clean
```

Take a second snapshot after step 3.4 (`VBoxManage snapshot marginalia-win11 take ready`) to skip the Obsidian install next time. Make a new kit for each build you test. The script refuses to overwrite an earlier kit, so remove the old folder first or pick a new name.

## What this does and does not prove

- Proves: a fresh install loads, finds its files, reads each format with the built-in engine or a connected one, writes a Word file and reads it back, learns a fact and uses it in a later conversation, and reports where keys are kept on that OS.
- Does not prove: sign-in to Microsoft or Google (needs real accounts in the VM), the sandbox on Windows (needs the one-time admin install in [WINDOWS_SETUP.md](WINDOWS_SETUP.md)), or behavior behind a company proxy.
