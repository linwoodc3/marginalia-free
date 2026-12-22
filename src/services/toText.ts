/**
 * A value as text, the way String() would write it, but without "[object Object]": plain objects
 * become JSON. Browser-safe (no Node imports), so pages, tools and the plugin can all use it.
 */
export function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return value.name;
  if (Array.isArray(value)) return value.map(toText).join(',');
  if (value instanceof Date) return value.toString();
  if (value instanceof Error) return value.message;
  if (typeof (value as { toString?: unknown }).toString === 'function' && (value as { toString: () => string }).toString !== Object.prototype.toString) return (value as { toString: () => string }).toString();
  try { return JSON.stringify(value) ?? ''; } catch { return ''; }
}
