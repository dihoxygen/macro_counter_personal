/**
 * Keeps a row at the same height on screen while the content above it changes size, by scrolling the app's screen to
 * match (010): opening one entry closes another, which would otherwise pull the tapped row out from under the finger.
 * Stops when released, or as soon as the person scrolls.
 */
export function holdInPlace(row: HTMLElement): () => void {
  const scroller = row.closest<HTMLElement>('.app-content');
  if (!scroller) return () => undefined;
  const top = row.getBoundingClientRect().top;
  // The browser's own scroll anchoring would correct the same movement a second time.
  scroller.style.overflowAnchor = 'none';
  let frame = requestAnimationFrame(function follow() {
    scroller.scrollTop += row.getBoundingClientRect().top - top;
    frame = requestAnimationFrame(follow);
  });
  const release = () => {
    cancelAnimationFrame(frame);
    scroller.style.overflowAnchor = '';
    scroller.removeEventListener('wheel', release);
    scroller.removeEventListener('touchmove', release);
  };
  scroller.addEventListener('wheel', release, { passive: true });
  scroller.addEventListener('touchmove', release, { passive: true });
  return release;
}
