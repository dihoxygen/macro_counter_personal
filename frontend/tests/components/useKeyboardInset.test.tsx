import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useKeyboardInset } from '../../src/features/shell/useKeyboardInset';

/** A stand-in for window.visualViewport, which jsdom does not have. */
function fakeViewport(height: number, offsetTop = 0) {
  const target = new EventTarget();
  return Object.assign(target, { height, offsetTop });
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty('--keyboard-inset');
});

const inset = () => document.documentElement.style.getPropertyValue('--keyboard-inset');

describe('useKeyboardInset', () => {
  it('sets --keyboard-inset to the part of the window the on-screen keyboard covers, and clears it after', () => {
    vi.stubGlobal('innerHeight', 800);
    const viewport = fakeViewport(800);
    vi.stubGlobal('visualViewport', viewport);
    const { unmount } = renderHook(() => useKeyboardInset(true));
    expect(inset()).toBe('0px');

    act(() => {
      viewport.height = 460;
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(inset()).toBe('340px');

    unmount();
    expect(inset()).toBe('');
  });

  it('does nothing while inactive or where visualViewport is missing', () => {
    vi.stubGlobal('visualViewport', undefined);
    renderHook(() => useKeyboardInset(true));
    expect(inset()).toBe('');

    vi.stubGlobal('visualViewport', fakeViewport(400));
    vi.stubGlobal('innerHeight', 800);
    renderHook(() => useKeyboardInset(false));
    expect(inset()).toBe('');
  });
});
