import { t } from '../i18n/t';
/** Name a downloaded image from its bytes, not the blob/app URL that served it. */
export function imageExtensionFromBytes(bytes: Uint8Array): string {
  const starts = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'png';
  if (starts(255, 216, 255)) return 'jpg';
  if (starts(71, 73, 70, 56)) return 'gif';
  if (starts(66, 77)) return 'bmp';
  if (bytes.length >= 12 && starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'webp';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp') {
    const brand = String.fromCharCode(...bytes.slice(8, 12));
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (/^hei[cmx]$/.test(brand)) return 'heic';
  }
  const text = new TextDecoder().decode(bytes.slice(0, 2048)).replace(/^\uFEFF/, '');
  if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(text)) return 'svg';
  throw new Error(t('The image format could not be identified. Nothing was saved.'));
}
