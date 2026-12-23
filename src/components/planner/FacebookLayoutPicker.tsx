"use client"

import { FacebookLayoutGrid } from "@/components/grid/FacebookLayoutGrid"
import { LocalMediaImage } from "@/components/grid/LocalMedia"
import { AlertCircle, CheckCircle2 } from "lucide-react"
import { FACEBOOK_LAYOUTS, facebookLayoutFor, photoFit, photoFitMessage, ratioLabel, sizeLabel } from "@/lib/planner/facebookLayouts"
import type { ContentDTO } from "@/lib/planner/types"

const GROUPS = [1, 2, 3, 4, 5].map((count) => ({ count, label: count === 5 ? "5+ photos" : `${count} ${count === 1 ? "photo" : "photos"}`, layouts: FACEBOOK_LAYOUTS.filter((l) => l.count === count) }))

/**
 * A Facebook page's photo layout: any layout can be picked; it says how many photos to add or leave out for it, and
 * the size to make each photo. Until one is picked, the first that fits the page's photos is used.
 */
export function FacebookLayoutPicker({ item, onChange }: { item: ContentDTO; onChange: (id: string) => void }) {
  const urls = item.media.map((m) => m.url)
  const layout = facebookLayoutFor(urls.length, item.fbLayout) ?? FACEBOOK_LAYOUTS[0]
  const fitMessage = photoFitMessage(layout, urls.length)
  const { extra } = photoFit(layout, urls.length)

  return (
    <div className="flex flex-col gap-2.5 pt-0.5">
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Facebook layout">
        {GROUPS.map((g) => (
          <div key={g.count} className="flex flex-col gap-1">
            <span className={`text-[11px] font-semibold ${Math.min(urls.length, 5) === g.count ? "text-zinc-950" : "text-zinc-400"}`}>
              {g.label}
              {Math.min(urls.length, 5) === g.count && <span className="font-normal text-zinc-500"> · fits this page</span>}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {g.layouts.map((o) => {
                const on = o.id === layout.id
                const fit = photoFit(o, urls.length)
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange(o.id)}
                    title={photoFitMessage(o, urls.length) ?? "Fits this page's photos"}
                    className={`flex flex-col items-center gap-1 rounded-lg p-1.5 border cursor-pointer transition-colors ${
                      on ? "border-zinc-950 bg-zinc-50" : "border-zinc-200 hover:border-zinc-400"
                    }`}
                  >
                    <FacebookLayoutGrid layout={o} className="w-12" gap={1.5}>
                      {() => <div className={`absolute inset-0 rounded-[2px] ${on ? "bg-zinc-800" : fit.missing ? "bg-zinc-200" : "bg-zinc-400"}`} />}
                    </FacebookLayoutGrid>
                    <span className={`text-[11px] font-medium ${on ? "text-zinc-950" : "text-zinc-500"}`}>{o.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <p className={`flex items-start gap-1.5 text-xs font-medium ${fitMessage ? "text-zinc-950" : "text-zinc-500"}`}>
        {fitMessage ? <AlertCircle size={14} className="shrink-0 mt-px" /> : <CheckCircle2 size={14} className="shrink-0 mt-px" />}
        {fitMessage ??
          (extra
            ? `Fits: the other ${extra} show as +${extra} on photo ${layout.count}`
            : `Fits: ${urls.length} ${urls.length === 1 ? "photo" : "photos"} for this layout`)}
      </p>

      <div className="rounded-xl border border-zinc-200 p-2.5 flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
          {extra > 0 ? `Resize your first ${layout.count} ${layout.count === 1 ? "photo" : "photos"} to` : "Resize your photos to"}
        </span>
        {layout.tiles.map((tile, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            {urls[i] ? (
              <LocalMediaImage src={urls[i]} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
            ) : (
              <span className="w-7 h-7 rounded border border-dashed border-zinc-300 shrink-0" title="Add this photo" />
            )}
            <span className="text-zinc-500 w-14 shrink-0">Photo {i + 1}</span>
            <span className="font-semibold text-zinc-950 tabular-nums">{sizeLabel(tile.size)}</span>
            <span className="ml-auto text-xs text-zinc-400 tabular-nums">{ratioLabel(tile.ratio)}</span>
          </div>
        ))}
        {extra > 0 && (
          <p className="text-xs text-zinc-400">
            Photos {layout.count + 1}–{urls.length} show behind +{extra} on photo {layout.count}, so they can be any size.
          </p>
        )}
      </div>
    </div>
  )
}
