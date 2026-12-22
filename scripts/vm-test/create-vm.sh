# Run with sh (see Usage). No interpreter line at the top, and file names written with [.]: the air-gap move rewrites both, so this file stays as it is on the way.
# Creates a clean VirtualBox VM for Marginalia reading tests (docs/VM_READING_TESTS.md).
#   sh scripts/vm-test/create-vm[.]sh windows /path/to/Win11.iso /path/to/kit
#   sh scripts/vm-test/create-vm[.]sh ubuntu  /path/to/ubuntu-24.04-desktop-amd64.iso /path/to/kit
# Installs the OS unattended, shares the kit folder read-only as "kit", and takes a
# snapshot named "clean" once you say the install has finished, so every test starts fresh.
# Downloads nothing: you supply the ISO. Needs VirtualBox 7 (VBoxManage on PATH).
set -eu
kind=${1:-}; iso=${2:-}; kit=${3:-}
if [ -z "$kind" ] || [ ! -f "$iso" ] || [ ! -d "$kit" ]; then
  echo "Usage: sh $0 windows|ubuntu ISO_FILE KIT_FOLDER" >&2; exit 2
fi
case "$kind" in
  windows) os=Windows11_64; name=marginalia-win11; mem=8192; cpus=4; disk=80000 ;;
  ubuntu)  os=Ubuntu_64;    name=marginalia-ubuntu; mem=6144; cpus=4; disk=40000 ;;
  *) echo "First argument must be windows or ubuntu." >&2; exit 2 ;;
esac
if VBoxManage showvminfo "$name" >/dev/null 2>&1; then
  echo "A VM named $name already exists. To start over, delete it in VirtualBox first, or restore its \"clean\" snapshot:" >&2
  echo "  VBoxManage snapshot $name restore clean" >&2; exit 1
fi
folder="$HOME/VirtualBox VMs/$name"
VBoxManage createvm --name "$name" --ostype "$os" --register
VBoxManage modifyvm "$name" --memory "$mem" --cpus "$cpus" --vram 128 --graphicscontroller vmsvga \
  --nic1 nat --audio-enabled off --clipboard-mode bidirectional --usb-xhci on
if [ "$kind" = windows ]; then
  # Windows 11 setup refuses to install without UEFI, Secure Boot and TPM 2.0.
  VBoxManage modifyvm "$name" --firmware efi --tpm-type 2.0
  VBoxManage modifynvram "$name" inituefivarstore
  VBoxManage modifynvram "$name" enrollmssignatures
  VBoxManage modifynvram "$name" enrollorclpk
  VBoxManage modifynvram "$name" secureboot --enable
fi
VBoxManage createmedium disk --filename "$folder/$name.vdi" --size "$disk" --format VDI
VBoxManage storagectl "$name" --name SATA --add sata --controller IntelAhci --portcount 2
VBoxManage storageattach "$name" --storagectl SATA --port 0 --device 0 --type hdd --medium "$folder/$name.vdi"
VBoxManage sharedfolder add "$name" --name kit --hostpath "$(cd "$kit" && pwd)" --readonly --automount
# A throwaway local account; the VM has no network access to anything but the internet through NAT.
VBoxManage unattended install "$name" --iso "$iso" --user tester --password marginalia-test \
  --full-user-name "Test User" --locale en_US --country US --time-zone UTC --install-additions \
  --hostname "$name.local" --start-vm gui
echo
echo "Installing $kind in the VirtualBox window. It takes 20 to 60 minutes and restarts on its own."
echo "Sign in as tester / marginalia-test. Check that the shared folder \"kit\" is visible"
echo "(Windows: drive letter in File Explorer; Ubuntu: /media/sf_kit, after: sudo usermod -aG vboxsf tester, then sign out and in)."
printf 'Press Return when the desktop is ready to take the "clean" snapshot... '
read -r _
VBoxManage snapshot "$name" take clean --description "Fresh $kind install with Guest Additions, before Obsidian"
echo "Snapshot \"clean\" taken. Next: docs/VM_READING_TESTS.md step 3."
