// The order (and left-out photos) someone picked for a vision board before downloading it, remembered per board in
// this browser so the next download starts from the same arrangement.

export interface BoardArrangement {
  /** Photo keys in the order they go on the board */
  order: string[];
  /** Photo keys left out of the download */
  hidden: string[];
}

/** A short, stable key for a photo (data: URLs can be megabytes long, too big to remember as-is) */
export function photoKey(url: string): string {
  return url.length > 200 ? `${url.slice(0, 120)}…${url.length}:${url.slice(-40)}` : url;
}

/**
 * The board's photos in the remembered order. Photos added since go at the end, in their board order; photos no
 * longer on the board are dropped. Duplicate URLs keep their own place.
 */
export function applyArrangement(urls: string[], saved: BoardArrangement | null): { urls: string[]; hidden: Set<number> } {
  if (!saved) return { urls: [...urls], hidden: new Set() };
  const pending = urls.map((url, i) => ({ url, i, key: photoKey(url) }));
  const used = new Set<number>();
  const ordered: typeof pending = [];
  for (const key of saved.order) {
    const hit = pending.find((p) => p.key === key && !used.has(p.i));
    if (hit) {
      used.add(hit.i);
      ordered.push(hit);
    }
  }
  for (const p of pending) if (!used.has(p.i)) ordered.push(p);
  const hiddenKeys = new Set(saved.hidden);
  const hidden = new Set<number>();
  ordered.forEach((p, n) => hiddenKeys.has(p.key) && hidden.add(n));
  return { urls: ordered.map((p) => p.url), hidden };
}

/** Moves one item to another's place; the items between shift over to make room */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

const storageKey = (boardId: string) => `vision-board-arrangement:${boardId}`;

export function loadArrangement(boardId: string): BoardArrangement | null {
  try {
    const raw = localStorage.getItem(storageKey(boardId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.order)) return null;
    return { order: parsed.order.filter((k: unknown) => typeof k === "string"), hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [] };
  } catch {
    return null;
  }
}

export function saveArrangement(boardId: string, arrangement: BoardArrangement | null) {
  try {
    if (arrangement) localStorage.setItem(storageKey(boardId), JSON.stringify(arrangement));
    else localStorage.removeItem(storageKey(boardId));
  } catch {
    // Storage full or blocked: the arrangement just isn't remembered
  }
}
