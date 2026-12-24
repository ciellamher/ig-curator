// Switching tabs swaps in shorter or taller content. When it gets shorter, the browser pulls the
// scroll up and the page jumps. holdScroll keeps the clicked tab where it was on screen: it pads
// each scroll area it sits in for as long as that padding is needed, then lets it go as you scroll up.

type Scroller = { el: HTMLElement; isPage: boolean };

function scrollersOf(from: HTMLElement): Scroller[] {
  const out: Scroller[] = [];
  for (let el = from.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) out.push({ el, isPage: false });
  }
  const page = document.scrollingElement as HTMLElement | null;
  if (page) out.push({ el: page, isPage: true });
  return out;
}

const held = new Map<HTMLElement, () => void>();

function pad(s: Scroller, extra: number) {
  held.get(s.el)?.();
  const style = s.isPage ? document.body.style : s.el.style;
  const before = style.paddingBottom;
  const base = parseFloat(getComputedStyle(s.isPage ? document.body : s.el).paddingBottom) || 0;
  style.paddingBottom = `${base + extra}px`;
  const target: HTMLElement | Window = s.isPage ? window : s.el;
  // Give the space back once scrolling up means it is no longer on screen
  const onScroll = () => {
    const unused = s.el.scrollHeight - (s.el.scrollTop + s.el.clientHeight);
    if (unused >= extra) release();
  };
  const release = () => {
    style.paddingBottom = before;
    target.removeEventListener("scroll", onScroll);
    held.delete(s.el);
  };
  target.addEventListener("scroll", onScroll, { passive: true });
  held.set(s.el, release);
}

/** Call in a tab's click handler, before changing the tab. */
export function holdScroll(tab: HTMLElement | null | undefined) {
  if (!tab || typeof window === "undefined") return;
  const scrollers = scrollersOf(tab).map((s) => ({ ...s, top: s.el.scrollTop, height: s.el.scrollHeight }));
  const tabTop = tab.getBoundingClientRect().top;
  // Keep the current height until the new tab has rendered
  for (const s of scrollers) if (s.top > 0) pad(s, s.height);
  requestAnimationFrame(() => {
    for (const s of scrollers) {
      if (s.top <= 0) continue;
      held.get(s.el)?.();
      const max = s.el.scrollHeight - s.el.clientHeight;
      if (s.top > max) pad(s, s.top - max);
      s.el.scrollTop = s.top;
    }
    if (!tab.isConnected) return;
    // Anything above the tab that changed size: put the tab back where it was
    const drift = tab.getBoundingClientRect().top - tabTop;
    if (Math.abs(drift) > 1) {
      const s = scrollers[0];
      if (s) s.el.scrollTop += drift;
    }
  });
}
