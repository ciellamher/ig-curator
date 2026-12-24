"use client";

import { useState } from "react";
import { Combine, Search } from "lucide-react";
import type { SlotItem } from "@/types";
import type { PlannedPage } from "@/lib/planner/types";
import { LocalMediaImage, LocalMediaVideo } from "@/components/grid/LocalMedia";

const POST_TYPES = ["Post", "Reel", "Carousel"];
const isVideo = (url: string) => url.includes("-video-") || url.startsWith("data:video");

/**
 * For an empty draft on the phone's grid: pick a post (on the grid, or a page being planned with photos) and it moves
 * into the draft's place, cover and all; the draft goes away.
 */
export function MergeWithPost({
  draft,
  allItems,
  plannedPages = [],
  onMerge,
  onMergePage,
}: {
  draft: SlotItem;
  allItems: SlotItem[];
  plannedPages?: PlannedPage[];
  onMerge: (postId: string) => void;
  onMergePage?: (pageId: string) => void;
}) {
  const [merging, setMerging] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const posts = allItems.filter(
    (i) =>
      i.id !== draft.id &&
      !i.folderId &&
      POST_TYPES.includes(i.contentType ?? "Post") &&
      !i.isHiddenFromPhone &&
      (i.urls?.length ?? 0) > 0 &&
      (!q || (i.text ?? "").toLowerCase().includes(q) || (i.caption ?? "").toLowerCase().includes(q)),
  );
  const pages = plannedPages.filter((p) => !q || p.title.toLowerCase().includes(q));

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-1.5 p-2.5 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:border-slate-900 hover:text-slate-900 cursor-pointer transition-colors"
        title="Put a post you've planned in this draft's place"
      >
        <Combine size={15} /> Merge with a post
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-2.5 rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800">Merge {draft.text ? `“${draft.text}”` : "this draft"} with…</span>
        <button onClick={() => setOpen(false)} className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer">
          Cancel
        </button>
      </div>
      <label className="flex items-center gap-1.5 h-8 px-2 rounded-lg border border-slate-200 focus-within:border-slate-900">
        <Search size={13} className="text-slate-400" />
        <input
          autoFocus
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Search your posts"
          aria-label="Search posts"
          className="flex-1 min-w-0 bg-transparent outline-none text-base sm:text-xs"
        />
      </label>
      {merging ? (
        <p className="text-[11px] text-slate-600 py-3 text-center">Putting “{merging}” on the grid…</p>
      ) : (
        <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
          {pages.length > 0 && onMergePage && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Planned pages</span>
              <div className="grid grid-cols-3 gap-1">
                {pages.map((p) => (
                  <Tile
                    key={p.id}
                    cover={p.urls[0]}
                    label={p.title}
                    onClick={() => {
                      setMerging(p.title);
                      onMergePage(p.id);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          {posts.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">On the grid</span>
              <div className="grid grid-cols-3 gap-1">
                {posts.map((p) => (
                  <Tile
                    key={p.id}
                    cover={p.coverUrl || p.urls[p.currentUrlIndex || 0] || p.urls[0]}
                    still={!!p.coverUrl}
                    label={p.text}
                    hidden={p.isHiddenFromGrid}
                    onClick={() => onMerge(p.id)}
                  />
                ))}
              </div>
            </div>
          )}
          {!posts.length && !pages.length && (
            <p className="text-[11px] text-slate-400 py-2 text-center">{q ? "Nothing matches." : "No posts with photos yet."}</p>
          )}
        </div>
      )}
      <p className="text-[10px] text-slate-400">The post moves into this spot with its cover, and the draft goes away. A planned page becomes a Post; a hidden post comes back on the grid.</p>
    </div>
  );
}

function Tile({ cover, label, hidden, still, onClick }: { cover: string; label?: string; hidden?: boolean; still?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={label ? `Put “${label}” here` : "Put this post here"}
      className="relative aspect-[4/5] rounded-md overflow-hidden bg-slate-100 cursor-pointer ring-offset-1 hover:ring-2 hover:ring-slate-900"
    >
      {isVideo(cover) && !still ? (
        <LocalMediaVideo src={cover} className="w-full h-full object-cover" muted playsInline />
      ) : (
        <LocalMediaImage src={cover} alt="" className="w-full h-full object-cover" />
      )}
      {hidden && <span className="absolute top-1 left-1 rounded-full bg-white/90 px-1.5 py-px text-[9px] font-semibold text-slate-700">Hidden</span>}
      {label && <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 bg-black/45 text-white text-[10px] font-semibold truncate">{label}</span>}
    </button>
  );
}
