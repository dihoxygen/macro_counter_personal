import { useEffect } from 'react';

/**
 * Keeps the add box above the on-screen keyboard (010). Browsers that honour the viewport's
 * interactive-widget=resizes-content shrink the layout for the keyboard already; others (iOS Safari) only shrink the
 * visual viewport, so while `active` this sets --keyboard-inset on the root to the height the keyboard covers.
 */
export function useKeyboardInset(active: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const root = document.documentElement;
    const update = () => {
      const covered = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      root.style.setProperty('--keyboard-inset', `${covered}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      root.style.removeProperty('--keyboard-inset');
    };
  }, [active]);
}
