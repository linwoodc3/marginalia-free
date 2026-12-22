/** Scroll speed for a clipped title, in pixels per second, plus the pause time at each end. */
const SPEED = 30;
const PAUSES = 3;

/**
 * On hover, slowly scrolls a clipped chat title to show the rest, then back; nothing moves when it fits.
 * `title` clips with an ellipsis at rest; its inline text span is what moves (see styles.css).
 */
export function attachTitleCarousel(row: HTMLElement, title: HTMLElement): void {
  row.addEventListener('mouseenter', () => {
    const distance = title.scrollWidth - title.clientWidth;
    if (distance <= 2) return;
    title.style.setProperty('--marginalia-title-shift', `-${distance}px`);
    title.style.setProperty('--marginalia-title-duration', `${(distance / SPEED + PAUSES).toFixed(1)}s`);
    title.classList.add('is-carousel');
  });
  row.addEventListener('mouseleave', () => title.classList.remove('is-carousel'));
}
