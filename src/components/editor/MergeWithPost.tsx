"use client";

import { useState } from "react";
import { Combine, Search } from "lucide-react";
import type { SlotItem } from "@/types";
import { LocalMediaImage, LocalMediaVideo } from "@/components/grid/LocalMedia";

const POST_TYPES = ["Post", "Reel", "Carousel"];
const isVideo = (url: string) => url.includes("-video-") || url.startsWith("data:video");

/**
 * For an empty draft on the phone's grid: pick a post that's already planned (has photos) and it moves into the
 * draft's place, cover and all; the draft goes away.
 */
export function MergeWithPost({ draft, allItems, onMerge }: { draft: SlotItem; allItems: SlotItem[]; onMerge: (postId: string) => void }) {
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
      {posts.length ? (
        <div className="grid grid-cols-3 gap-1 max-h-64 overflow-y-auto">
          {posts.map((p) => {
            const cover = p.coverUrl || p.urls[p.currentUrlIndex || 0] || p.urls[0];
            return (
              <button
                key={p.id}
                onClick={() => onMerge(p.id)}
                title={p.text ? `Put “${p.text}” here` : "Put this post here"}
                className="relative aspect-[4/5] rounded-md overflow-hidden bg-slate-100 cursor-pointer ring-offset-1 hover:ring-2 hover:ring-slate-900"
              >
                {isVideo(cover) && !p.coverUrl ? (
                  <LocalMediaVideo src={cover} className="w-full h-full object-cover" muted playsInline />
                ) : (
                  <LocalMediaImage src={cover} alt="" className="w-full h-full object-cover" />
                )}
                {p.text && (
                  <span className="absolute inset-x-0 bottom-0 px-1 py-0.5 bg-black/45 text-white text-[10px] font-semibold truncate">{p.text}</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 py-2 text-center">{q ? "No posts match." : "No posts with photos on the grid yet."}</p>
      )}
      <p className="text-[10px] text-slate-400">The post moves into this spot, with its cover, and the draft goes away.</p>
    </div>
  );
}
