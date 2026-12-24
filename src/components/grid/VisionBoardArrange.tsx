"use client";

import { holdScroll } from "@/lib/holdScroll"
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragMoveEvent,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Download, RotateCcw, X, Plus } from "lucide-react";
import { BOARD_WIDTH, boardTop, downloadVisionBoardCollage, isVideoUrl, layoutBoard, type Placed } from "@/lib/visionBoardCollage";
import { applyArrangement, loadArrangement, moveItem, photoKey, saveArrangement } from "@/lib/visionBoardOrder";
import { LocalMediaImage, LocalMediaVideo } from "./LocalMedia";

interface Photo {
  id: string;
  url: string;
}
type Size = { w: number; h: number };

/** Until a photo has loaded, plan it as a portrait 4:5 */
const DEFAULT_SIZE: Size = { w: 4, h: 5 };
const RADIUS = 14;
/** How long the board takes to slide photos into their new places */
const SLIDE_MS = 200;

// The photo under the pointer wins; between photos, whichever the dragged one overlaps most
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

function Media({ url, onSize }: { url: string; onSize?: (size: Size) => void }) {
  // draggable={false}: a native picture drag would be taken as "drop these photos somewhere" by the rest of the app
  const common = { className: "w-full h-full object-cover pointer-events-none select-none", draggable: false } as const;
  return isVideoUrl(url) ? (
    <LocalMediaVideo
      src={url}
      muted
      loop
      autoPlay
      playsInline
      {...common}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.videoWidth) onSize?.({ w: v.videoWidth, h: v.videoHeight });
      }}
    />
  ) : (
    <LocalMediaImage
      src={url}
      {...common}
      onLoad={(e) => {
        const img = e.currentTarget;
        if (img.naturalWidth) onSize?.({ w: img.naturalWidth, h: img.naturalHeight });
      }}
    />
  );
}

/** The photo's place in the order, matching the Order grid */
function NumberBadge({ n, small }: { n: number; small?: boolean }) {
  return (
    <span
      className={`pointer-events-none absolute top-1 left-1 min-w-5 h-5 px-1 rounded-full bg-white/90 text-zinc-950 font-bold flex items-center justify-center shadow-sm tabular-nums ${small ? "text-[10px]" : "text-[11px]"}`}
    >
      {n}
    </span>
  );
}

function HideButton({ onHide }: { onHide: () => void }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={onHide}
      className="absolute top-1 right-1 p-1 rounded-full bg-black/55 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-black/75 transition-opacity cursor-pointer"
      title="Leave out of the download"
      aria-label="Leave this photo out of the download"
    >
      <X size={12} strokeWidth={2.6} />
    </button>
  );
}

/** A square in the Order grid: same-size squares in reading order, so where a photo lands is never a surprise */
function OrderTile({ photo, n, onSize, onHide }: { photo: Photo; n: number; onSize: (size: Size) => void; onHide: () => void }) {
  const s = useSortable({ id: photo.id });
  return (
    <div
      ref={s.setNodeRef}
      {...s.attributes}
      {...s.listeners}
      style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }}
      className={`group relative aspect-square rounded-lg overflow-hidden bg-soft-100 cursor-grab active:cursor-grabbing touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 ${
        s.isDragging ? "z-10 shadow-2xl ring-2 ring-zinc-950 scale-105" : ""
      }`}
      aria-label={`Photo ${n}; drag to change its place`}
    >
      <Media url={photo.url} onSize={onSize} />
      <NumberBadge n={n} small />
      <HideButton onHide={onHide} />
    </div>
  );
}

function OrderGrid({ photos, onMove, onSize, onHide }: { photos: Photo[]; onMove: (fromId: string, toId: string) => void; onSize: (id: string) => (size: Size) => void; onHide: (id: string) => void }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onMove(String(active.id), String(over.id));
  };
  if (!photos.length) return <p className="py-10 text-center text-sm text-slate-400">Every photo is left out. Add some back below.</p>;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-1.5">
          {photos.map((p, i) => (
            <OrderTile key={p.id} photo={p} n={i + 1} onSize={onSize(p.id)} onHide={() => onHide(p.id)} />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function BoardTile({
  photo,
  n,
  tile,
  scale,
  onSize,
  onHide,
}: {
  photo: Photo;
  n: number;
  tile: Placed<Size>;
  scale: number;
  onSize: (size: Size) => void;
  onHide: () => void;
}) {
  const drag = useDraggable({ id: photo.id });
  const drop = useDroppable({ id: photo.id });
  const isOver = drop.isOver && !drag.isDragging;
  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      {...drag.attributes}
      {...drag.listeners}
      className={`group absolute overflow-hidden bg-soft-100 cursor-grab active:cursor-grabbing touch-manipulation transition-[left,top,width,height,opacity] duration-200 ease-out ${
        drag.isDragging ? "opacity-30" : ""
      }`}
      style={{ left: tile.x * scale, top: tile.y * scale, width: tile.dw * scale, height: tile.dh * scale, borderRadius: RADIUS * scale }}
      aria-label="Photo on the vision board; drag to move it, the others make room"
    >
      <Media url={photo.url} onSize={onSize} />
      {isOver && <div className="pointer-events-none absolute inset-0 ring-4 ring-inset ring-zinc-950 bg-white/20" style={{ borderRadius: RADIUS * scale }} />}
      <NumberBadge n={n} />
      <HideButton onHide={onHide} />
    </div>
  );
}

export interface VisionBoardArrangeProps {
  /** The photos, in board order */
  urls: string[];
  /** Which board this is, so its arrangement is remembered for next time */
  boardId: string;
  title?: string;
  countLabel?: string;
  onClose: () => void;
}

/** Before a vision board downloads: shows the board as it will come out, drag to rearrange, × to leave a photo out. */
export function VisionBoardArrange({ urls, boardId, title, countLabel, onClose }: VisionBoardArrangeProps) {
  const initial = useMemo(() => {
    const { urls: ordered, hidden } = applyArrangement(urls, loadArrangement(boardId));
    const photos = ordered.map((url, i) => ({ id: `p${i}`, url }));
    return { photos, hidden: new Set(photos.filter((_, i) => hidden.has(i)).map((p) => p.id)) };
  }, [urls, boardId]);
  const [photos, setPhotos] = useState<Photo[]>(initial.photos);
  const [hidden, setHidden] = useState<Set<string>>(initial.hidden);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(0);
  /** On phones one shows at a time: the simple Order grid or the Board preview (side by side on big screens) */
  const [view, setView] = useState<"order" | "board">("order");
  const boardRef = useRef<HTMLDivElement>(null);

  // The preview is the real 1080px-wide board, scaled down to fit
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = width / BOARD_WIDTH;

  // Remember the arrangement (forget it when it's back to the board's own order with nothing left out)
  const isDefault = hidden.size === 0 && photos.every((p, i) => p.url === urls[i]);
  useEffect(() => {
    saveArrangement(boardId, isDefault ? null : { order: photos.map((p) => photoKey(p.url)), hidden: photos.filter((p) => hidden.has(p.id)).map((p) => photoKey(p.url)) });
  }, [boardId, photos, hidden, isDefault]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const shown = photos.filter((p) => !hidden.has(p.id));
  const leftOut = photos.filter((p) => hidden.has(p.id));
  const board = useMemo(
    () => (shown.length ? layoutBoard(shown.map((p) => ({ id: p.id, ...(sizes[p.id] ?? DEFAULT_SIZE) })), boardTop(!!title)) : null),
    [shown, sizes, title],
  );
  const tileFor = new Map(board?.tiles.map((t) => [t.id, t]));
  const hasVideo = shown.some((p) => isVideoUrl(p.url));
  const active = activeId ? photos.find((p) => p.id === activeId) : null;
  const activeTile = activeId ? tileFor.get(activeId) : undefined;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // On phones, press and hold to pick a photo up, so the board still scrolls
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  // While dragging, the photo moves into place as it passes over others and the board makes room around it.
  // Cancelling (Esc) puts everything back as it was when the drag started.
  const orderAtStart = useRef<Photo[] | null>(null);
  const lastMove = useRef(0);
  const onDragStart = ({ active }: DragStartEvent) => {
    orderAtStart.current = photos;
    setActiveId(String(active.id));
  };
  const onDragMove = ({ active, over }: DragMoveEvent) => {
    if (!over || over.id === active.id) return;
    // Let the board finish sliding before moving again, so a photo that slides under the pointer doesn't bounce back
    const now = performance.now();
    if (now - lastMove.current < SLIDE_MS) return;
    lastMove.current = now;
    setPhotos((list) => moveItem(list, list.findIndex((p) => p.id === active.id), list.findIndex((p) => p.id === over.id)));
  };
  const onDragEnd = () => {
    orderAtStart.current = null;
    setActiveId(null);
  };
  const onDragCancel = () => {
    if (orderAtStart.current) setPhotos(orderAtStart.current);
    orderAtStart.current = null;
    setActiveId(null);
  };

  const movePhoto = (fromId: string, toId: string) =>
    setPhotos((list) => moveItem(list, list.findIndex((p) => p.id === fromId), list.findIndex((p) => p.id === toId)));
  const hide = (id: string) => setHidden((h) => new Set(h).add(id));

  const setSize = (id: string) => (size: Size) =>
    setSizes((s) => (s[id]?.w === size.w && s[id]?.h === size.h ? s : { ...s, [id]: size }));

  const download = async () => {
    if (!shown.length) return;
    setBusy(true);
    try {
      await downloadVisionBoardCollage(shown.map((p) => p.url), { title, countLabel });
      onClose();
    } catch (err) {
      console.error("Collage export failed", err);
      alert("The vision board couldn't be made. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPhotos(urls.map((url, i) => ({ id: `r${i}-${Date.now()}`, url })));
    setHidden(new Set());
  };

  const modal = (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/30 backdrop-blur-sm p-0 sm:p-4" onClick={() => !busy && onClose()}>
      <div
        className="bg-white w-full sm:max-w-xl lg:max-w-5xl max-h-[92dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Arrange vision board"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Arrange vision board</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Drag the numbered squares into the order you want; the board fills in that order, left to right. The board is exactly how the download will look.
            </p>
          </div>
          <button onClick={onClose} disabled={busy} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer disabled:opacity-40" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="lg:hidden px-4 sm:px-5 pb-2">
          <div role="tablist" aria-label="View" className="inline-flex rounded-full bg-zinc-100 p-0.5">
            {(
              [
                ["order", "Order"],
                ["board", "Board"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={view === value}
                onClick={(e) => {
                  holdScroll(e.currentTarget)
                  setView(value)
                }}
                className={`px-3.5 h-7 rounded-full text-xs font-semibold cursor-pointer transition-all ${view === value ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-500 hover:text-zinc-900"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-3">
          <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-5 lg:items-start">
          <section aria-label="Order" className={`${view === "order" ? "" : "hidden"} lg:block`}>
            <p className="hidden lg:block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">Order</p>
            <OrderGrid photos={shown} onMove={movePhoto} onSize={setSize} onHide={hide} />
          </section>
          <section aria-label="Board preview" className={`${view === "board" ? "" : "hidden"} lg:block lg:sticky lg:top-0`}>
          <p className="hidden lg:block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">Board · drag here too</p>
          <DndContext
            sensors={sensors}
            collisionDetection={collision}
            onDragStart={onDragStart}
            onDragMove={onDragMove}
            onDragOver={onDragMove}
            onDragCancel={onDragCancel}
            onDragEnd={onDragEnd}
          >
            <div
              ref={boardRef}
              className="relative w-full rounded-xl overflow-hidden border border-zinc-200"
              style={{ background: "#F8F8F7", height: board && scale ? board.height * scale : 240 }}
            >
              {title && scale > 0 && (
                <div className="absolute inset-x-0 text-center pointer-events-none" style={{ top: 30 * scale }}>
                  <div className="font-bold text-zinc-900 leading-none truncate px-2" style={{ fontSize: 34 * scale }}>{title}</div>
                  {countLabel && (
                    <div className="font-semibold text-zinc-500 uppercase" style={{ fontSize: 13 * scale, marginTop: 14 * scale }}>
                      {title} · {shown.length} {countLabel}
                    </div>
                  )}
                </div>
              )}
              {scale > 0 &&
                shown.map((p, i) => {
                  const tile = tileFor.get(p.id);
                  return tile ? <BoardTile key={p.id} photo={p} n={i + 1} tile={tile} scale={scale} onSize={setSize(p.id)} onHide={() => hide(p.id)} /> : null;
                })}
              {!shown.length && (
                <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">Every photo is left out. Add some back below.</div>
              )}
            </div>
            <DragOverlay dropAnimation={null}>
              {active && activeTile ? (
                <div
                  className="overflow-hidden shadow-2xl ring-2 ring-white cursor-grabbing"
                  style={{ width: activeTile.dw * scale, height: activeTile.dh * scale, borderRadius: RADIUS * scale }}
                >
                  <Media url={active.url} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
          </section>
          </div>

          {leftOut.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">Left out ({leftOut.length}) · tap to add back</p>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {leftOut.map((p) => (
                  <button
                    key={p.id}
                    onClick={() =>
                      setHidden((h) => {
                        const next = new Set(h);
                        next.delete(p.id);
                        return next;
                      })
                    }
                    className="relative w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-soft-100 cursor-pointer group"
                    title="Add back to the board"
                  >
                    <div className="w-full h-full opacity-60 group-hover:opacity-100 transition-opacity">
                      <Media url={p.url} onSize={setSize(p.id)} />
                    </div>
                    <span className="absolute bottom-1 right-1 rounded-full bg-zinc-950 text-white p-0.5">
                      <Plus size={10} strokeWidth={3} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-zinc-100">
          {!isDefault && (
            <button
              onClick={reset}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900 rounded-xl transition-colors cursor-pointer disabled:opacity-40"
              title="Back to the board's own order, with every photo"
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onClose} disabled={busy} className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-soft-100 hover:bg-soft-200 rounded-xl transition-colors cursor-pointer disabled:opacity-40">
            Cancel
          </button>
          <button
            onClick={download}
            disabled={busy || !shown.length}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-black rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download size={14} strokeWidth={2.4} />
            {busy ? "Making…" : hasVideo ? "Download MP4" : "Download PNG"}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
