import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { holdInPlace } from './holdInPlace';

type Phase = 'closed' | 'opening' | 'open' | 'closing';

/**
 * Opens its children in place, directly under the control before it, sliding open and shut (010). Children mount
 * fresh on each opening and leave once the close has played; with reduced motion both happen at once.
 *
 * The parent element is the row being opened: it stays where it was tapped while anything above it closes, and is
 * then scrolled only as far as needed to show what opened.
 */
export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [wasOpen, setWasOpen] = useState(open);
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed');
  const [opening, setOpening] = useState(0);

  if (open !== wasOpen) {
    setWasOpen(open);
    setPhase(open ? 'opening' : 'closing');
    if (open) setOpening((n) => n + 1);
  }

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || (phase !== 'opening' && phase !== 'closing')) return undefined;
    const row = element.parentElement!;

    // Focus inside what is closing goes back to the control that opened it, rather than being lost.
    if (phase === 'closing' && element.contains(document.activeElement)) {
      (element.previousElementSibling as HTMLElement | null)?.focus({ preventScroll: true });
    }

    // The slide itself says when it is over. There is none with reduced motion.
    const slides = element.getAnimations?.() ?? [];
    const hold = phase === 'opening' && slides.length > 0 ? holdInPlace(row) : undefined;
    const settle = () => {
      // Someone who scrolled meanwhile is looking elsewhere: leave the screen where they put it.
      const undisturbed = hold?.finish() ?? true;
      setPhase(phase === 'opening' ? 'open' : 'closed');
      if (phase === 'opening' && undisturbed) {
        row.scrollIntoView?.({ block: 'nearest', behavior: slides.length > 0 ? 'smooth' : 'auto' });
      }
    };
    if (slides.length === 0) {
      settle();
      return undefined;
    }
    let active = true;
    // A slide cut short (its screen was hidden) counts as over too.
    void Promise.allSettled(slides.map((slide) => slide.finished)).then(() => {
      if (active) settle();
    });
    return () => {
      active = false;
      hold?.release();
    };
  }, [phase]);

  if (phase === 'closed') return null;
  return (
    <div ref={ref} className="expand" data-phase={phase} inert={phase === 'closing'}>
      <div className="expand-clip" key={opening}>
        {children}
      </div>
    </div>
  );
}
