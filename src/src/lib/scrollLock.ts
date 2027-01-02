/**
 * One page-scroll lock shared by every overlay (drawer, modal, sheet).
 *
 * Two overlays can be open at once: the Delete confirm sits on top of the
 * student drawer. When both close in the same frame, the older code saved and
 * restored `body.style.overflow` per overlay — the outer one restored the
 * inner "hidden" value, so the page stayed locked and could not scroll. A
 * counter fixes that: the page unlocks only when the last overlay is gone.
 */
let locks = 0;

export function lockBodyScroll(): () => void {
  locks += 1;
  if (locks === 1) document.body.style.overflow = 'hidden';
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) document.body.style.overflow = '';
  };
}
