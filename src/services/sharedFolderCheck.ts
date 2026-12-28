import { promises as fs } from 'fs';
import path from 'path';

import { t } from '../i18n/t';
/**
 * Is this folder usable as the team's shared folder? Local, mapped drive (Z:\), network share
 * (\\server\share), or a mounted share (/Volumes/Team, /mnt/team). Answers in words a person can act on.
 */
export interface SharedFolderResult { ok: boolean; message: string }

export async function checkSharedFolder(input: string, platform: string = process.platform): Promise<SharedFolderResult> {
  const folder = input.trim().replace(/^"(.*)"$/, '$1');
  if (!folder) return { ok: false, message: t('Choose the shared folder first.') };
  if (/^(smb|afp|nfs|cifs|ftp|https?|file):\/\//i.test(folder)) {
    return { ok: false, message: platform === 'win32'
      ? t('That is a web-style address. Use the Windows form instead: \\\\server\\share\\folder, or a mapped drive such as Z:\\team.')
      : t('That is a network address, not a folder on this computer. Connect to the share first (on a Mac: Finder, Go, Connect to Server; on Linux: your file manager or mount), then Browse to its folder, for example /Volumes/Team or /mnt/team.') };
  }
  const isWindowsPath = /^[A-Za-z]:[\\/]/.test(folder) || folder.startsWith('\\\\');
  if (isWindowsPath && platform !== 'win32') return { ok: false, message: t('This looks like a Windows path, but this computer is not running Windows. Browse to the shared folder on this computer.') };
  if (!isWindowsPath && !path.isAbsolute(folder)) return { ok: false, message: t('Give the whole path, starting from the top (such as /Volumes/Team/project or \\\\server\\team\\project), or use Browse.') };
  let stat;
  try { stat = await fs.stat(folder); } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'EACCES' || code === 'EPERM') return { ok: false, message: t('This computer is not allowed to open that folder. Ask whoever runs the drive to give you access, then check again.') };
    return { ok: false, message: t('That folder cannot be found. If it is on a network drive, check that you are connected to the network or VPN and that the drive is connected (on Windows, open it once in File Explorer), then check again.') };
  }
  if (!stat.isDirectory()) return { ok: false, message: t('That is a file, not a folder. Choose the folder that holds the shared files.') };
  try { await fs.readdir(folder); } catch { return { ok: false, message: t('The folder is there, but this computer cannot read what is inside it. Ask whoever runs the drive for access.') }; }
  const probe = path.join(folder, `.marginalia-write-test-${process.pid}-${Date.now()}`);
  try { await fs.writeFile(probe, 'test'); await fs.rm(probe, { force: true }); } catch {
    return { ok: true, message: t('You can read this folder but not change it. That is fine for reading shared files; to publish files here, ask for write access.') };
  }
  return { ok: true, message: t('Works. You can read this folder and save files in it.') };
}
