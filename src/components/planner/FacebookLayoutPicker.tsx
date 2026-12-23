"use client"

import { FacebookLayoutGrid } from "@/components/grid/FacebookLayoutGrid"
import { LocalMediaImage } from "@/components/grid/LocalMedia"
import { facebookLayoutFor, facebookLayoutsFor, ratioLabel, sizeLabel } from "@/lib/planner/facebookLayouts"
import type { ContentDTO } from "@/lib/planner/types"

/**
 * A Facebook page's photo layout: only the layouts that fit its number of photos (3 photos → the 3-photo ones), and
 * the size to make each photo.
 */
export function FacebookLayoutPicker({ item, onChange }: { item: ContentDTO; onChange: (id: string) => void }) {
  const urls = item.media.map((m) => m.url)
  const options = facebookLayoutsFor(urls.length)
  const layout = facebookLayoutFor(urls.length, item.fbLayout)
  if (!layout) return <p className="pt-1 text-xs text-zinc-400">Add photos to this page to pick its Facebook layout.</p>

  return (
    <div className="flex flex-col gap-2.5 pt-0.5">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Facebook layout">
        {options.map((o) => {
          const on = o.id === layout.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.id)}
              className={`flex flex-col items-center gap-1 rounded-lg p-1.5 border cursor-pointer transition-colors ${
                on ? "border-zinc-950 bg-zinc-50" : "border-zinc-200 hover:border-zinc-400"
              }`}
            >
              <FacebookLayoutGrid layout={o} className="w-14" gap={1.5}>
                {() => <div className={`absolute inset-0 rounded-[2px] ${on ? "bg-zinc-800" : "bg-zinc-300"}`} />}
              </FacebookLayoutGrid>
              <span className={`text-[11px] font-medium ${on ? "text-zinc-950" : "text-zinc-500"}`}>{o.label}</span>
            </button>
          )
        })}
      </div>

      <div className="rounded-xl border border-zinc-200 p-2.5 flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Resize your photos to</span>
        {layout.tiles.map((tile, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            {urls[i] ? (
              <LocalMediaImage src={urls[i]} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
            ) : (
              <span className="w-7 h-7 rounded bg-zinc-100 shrink-0" />
            )}
            <span className="text-zinc-500 w-14 shrink-0">Photo {i + 1}</span>
            <span className="font-semibold text-zinc-950 tabular-nums">{sizeLabel(tile.size)}</span>
            <span className="ml-auto text-xs text-zinc-400 tabular-nums">{ratioLabel(tile.ratio)}</span>
          </div>
        ))}
        {urls.length > layout.tiles.length && (
          <p className="text-xs text-zinc-400">
            Facebook shows the first {layout.tiles.length}; the other {urls.length - layout.tiles.length} show behind +{urls.length - layout.tiles.length} (any size, 1920 × 1920 px works).
          </p>
        )}
      </div>
    </div>
  )
}
