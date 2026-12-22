/**
 * When a message was sent, in the system's own locale and clock: the time
 * alone for today ("8:20 AM"), the date and time for an earlier day
 * ("Oct 30, 8:20 AM"), and the year too when it differs from this one.
 */
export function messageTimeLabel(sent: Date, now: Date = new Date(), locale?: string): string {
  const time = sent.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (sent.toDateString() === now.toDateString()) return time;
  const date = sent.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    ...(sent.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `${date}, ${time}`;
}

/** Full date and time for the label's tooltip. */
export function messageTimeTitle(sent: Date, locale?: string): string {
  return sent.toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' });
}
