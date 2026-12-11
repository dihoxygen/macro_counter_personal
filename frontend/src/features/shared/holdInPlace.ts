/**
 * Keeps a row at the same height on screen while the content above it changes size, by scrolling the app's screen to
 * match (010): opening one entry closes another, which would otherwise pull the tapped row out from under the finger.
 * `finish` corrects the last step and stops, and says whether the row was held to the end; `release` only stops, as
 * does the person scrolling.
 */
export function holdInPlace(row: HTMLElement): { finish: () => boolean; release: () => void } | undefined {
  const scroller = row.closest<HTMLElement>('.app-content');
  if (!scroller) return undefined;
  const top = row.getBoundingClientRect().top;
  // The browser's own scroll anchoring would correct the same movement a second time.
  scroller.style.overflowAnchor = 'none';
  let held = true;
  const correct = () => {
    scroller.scrollTop += row.getBoundingClientRect().top - top;
  };
  const follow = () => {
    if (!held) return;
    correct();
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  const release = () => {
    held = false;
    scroller.style.overflowAnchor = '';
    scroller.removeEventListener('wheel', release);
    scroller.removeEventListener('touchmove', release);
  };
  scroller.addEventListener('wheel', release, { passive: true });
  scroller.addEventListener('touchmove', release, { passive: true });
  return {
    finish: () => {
      const kept = held;
      if (kept) correct();
      release();
      return kept;
    },
    release,
  };
}
