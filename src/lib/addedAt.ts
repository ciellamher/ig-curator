// When a photo was put in its board (or folder), so boards can show the most recently added first.

type Placed = { id: string; folderId?: string; contentType?: string; addedAt?: number };

const FOLDERS = new Set(["InspoFolder", "StoryFolder", "PlaceholderFolder"]);

/**
 * Stamps items that just arrived in a folder (new, or moved from somewhere else) with the time. Everything else is
 * returned as it was (the same objects, so nothing re-renders for it).
 */
export function stampAdded<T extends Placed>(prev: T[], next: T[], now = Date.now()): T[] {
  const before = new Map(prev.map((i) => [i.id, i]));
  let changed = false;
  const out = next.map((item) => {
    if (!item.folderId || FOLDERS.has(item.contentType ?? "")) return item;
    const old = before.get(item.id);
    if (old && old.folderId === item.folderId) return item;
    if (!old && item.addedAt) return item; // came back as it was (e.g. a restored copy)
    changed = true;
    return { ...item, addedAt: now };
  });
  return changed ? out : next;
}

/** Most recently added first; photos from before this was recorded keep their order, after the newer ones. */
export function newestFirst<T extends Placed>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (b.item.addedAt ?? 0) - (a.item.addedAt ?? 0) || a.index - b.index)
    .map((e) => e.item);
}
