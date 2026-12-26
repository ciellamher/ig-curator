"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { draggedItemIds, dropModeAt, droppedPhotos, isPhotoDrag, type PhotoDropMode } from "@/lib/photoDrag"
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable"
import { GridItem } from "./GridItem"
import { LocalMediaImage, LocalMediaVideo } from "./LocalMedia"
import { SlotItem } from "@/types"

interface GridProps {
  items: SlotItem[];
  setItems: React.Dispatch<React.SetStateAction<SlotItem[]>>;
  updateItem: (id: string, updates: Partial<SlotItem>) => void;
  activeSlotId: string | null;
  setActiveSlotId: (id: string | null) => void;
  gridFilter?: string;
  onDoubleClickItem?: (id: string) => void;
  onDeleteItem?: (id: string) => void;
  isSearchActive?: boolean;
  searchResults?: string[];
  focusedMatchId?: string | null;
  /** Inspo photos dropped on a box (into it) or beside it (new boxes there); targetId null = the end */
  onDropPhotos?: (targetId: string | null, mode: PhotoDropMode, urls: string[], sourceIds?: string[]) => void;
  /** A box dragged off the grid and let go over a board or story folder (anything marked data-slot-id / data-photo-target) */
  onDropOutside?: (boxId: string, targetId: string) => void;
}

export function Grid({ items, setItems, updateItem, activeSlotId, setActiveSlotId, gridFilter = "All", onDoubleClickItem, onDeleteItem, isSearchActive, searchResults = [], focusedMatchId, onDropPhotos, onDropOutside }: GridProps) {
  const [dropAt, setDropAt] = useState<{ id: string; mode: PhotoDropMode } | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const dropProps = (id: string) =>
    onDropPhotos
      ? {
          onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
            if (!isPhotoDrag(e)) return
            e.preventDefault()
            e.stopPropagation()
            e.dataTransfer.dropEffect = "copy"
            const mode = dropModeAt(e, e.currentTarget)
            setDropAt((d) => (d?.id === id && d.mode === mode ? d : { id, mode }))
          },
          onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt((d) => (d?.id === id ? null : d))
          },
          onDrop: (e: React.DragEvent<HTMLDivElement>) => {
            if (!isPhotoDrag(e)) return
            e.preventDefault()
            e.stopPropagation()
            const urls = droppedPhotos(e)
            const sourceIds = draggedItemIds(e)
            setDropAt(null)
            if (urls.length) onDropPhotos(id, dropModeAt(e, e.currentTarget), urls, sourceIds)
          },
        }
      : {}
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // The box being dragged, shown above everything (the phone's frame would cut it off as it leaves the phone)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const dragging = draggingId ? items.find((i) => i.id === draggingId) : undefined
  // The board or story folder under the pointer, outlined so it's clear where the box will go
  const hoverRef = useRef<HTMLElement | null>(null)
  const setHover = (el: HTMLElement | null) => {
    if (hoverRef.current === el) return
    if (hoverRef.current) delete hoverRef.current.dataset.dropHover
    if (el) el.dataset.dropHover = ""
    hoverRef.current = el
  }

  // Where the pointer is while a box is dragged
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!draggingId) {
      pointerRef.current = null
      return
    }
    const onMove = (e: PointerEvent) => (pointerRef.current = { x: e.clientX, y: e.clientY })
    window.addEventListener("pointermove", onMove, { capture: true, passive: true })
    return () => window.removeEventListener("pointermove", onMove, { capture: true })
  }, [draggingId])
  // Off the phone, the phone doesn't scroll along (that pulled the grid away while reaching for a board)
  const insideGrid = () => {
    const at = pointerRef.current
    const rect = gridRef.current?.closest("#main-scroll-container")?.getBoundingClientRect() ?? gridRef.current?.getBoundingClientRect()
    return !at || !rect || (at.x >= rect.left && at.x <= rect.right && at.y >= rect.top - 40 && at.y <= rect.bottom + 40)
  }

  /** Where the pointer is, and the board / folder under it when that's off the grid (null: over the grid itself) */
  const outsideTarget = (event: DragMoveEvent | DragEndEvent): { outside: boolean; el: HTMLElement | null; id: string | null } => {
    const start = event.activatorEvent
    const rect = gridRef.current?.getBoundingClientRect()
    // The real pointer: the drag's delta also counts the phone scrolling under it, which put the drop beside the board
    const at = pointerRef.current
    const x = at ? at.x : start instanceof PointerEvent || start instanceof MouseEvent ? start.clientX + event.delta.x : NaN
    const y = at ? at.y : start instanceof PointerEvent || start instanceof MouseEvent ? start.clientY + event.delta.y : NaN
    if (!rect || Number.isNaN(x) || (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) return { outside: false, el: null, id: null }
    for (const el of document.elementsFromPoint(x, y)) {
      const target = (el as HTMLElement).closest<HTMLElement>("[data-photo-target], [data-slot-id]")
      const id = target?.dataset.photoTarget ?? target?.dataset.slotId
      if (target && id && id !== event.active.id && !items.some((i) => i.id === id)) {
        // A pin or story inside an open board: outline the whole board
        const board = target.dataset.photoTarget ? target : (target.closest<HTMLElement>("[data-photo-target]") ?? target)
        return { outside: true, el: board, id }
      }
    }
    return { outside: true, el: null, id: null }
  }

  function handleDragStart(event: DragStartEvent) {
    setDraggingId(String(event.active.id))
  }

  function handleDragMove(event: DragMoveEvent) {
    if (!onDropOutside) return
    setHover(outsideTarget(event).el)
  }

  function handleDragCancel() {
    setDraggingId(null)
    setHover(null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setDraggingId(null)
    setHover(null)

    // Let go outside the grid (the nearest box always counts as "over", so go by the pointer): over a board or
    // story folder, its photos go there; anywhere else, nothing moves
    const target = outsideTarget(event)
    if (target.outside) {
      if (onDropOutside && target.id) onDropOutside(String(active.id), target.id)
      return
    }

    if (over && active.id !== over.id) {
      setItems((items) => {
        const oldIndex = items.findIndex((item) => item.id === active.id)
        const newIndex = items.findIndex((item) => item.id === over.id)
        
        return arrayMove(items, oldIndex, newIndex)
      })
    }
  }

  return (
    <div
      className="w-full h-full pb-20"
      // Dropped below the boxes: new boxes at the end
      onDragOver={(e) => {
        if (!onDropPhotos || !isPhotoDrag(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "copy"
      }}
      onDrop={(e) => {
        if (!onDropPhotos || !isPhotoDrag(e)) return
        e.preventDefault()
        setDropAt(null)
        const urls = droppedPhotos(e)
        const sourceIds = draggedItemIds(e)
        if (urls.length) onDropPhotos(null, "after", urls, sourceIds)
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        autoScroll={{ canScroll: () => insideGrid() }}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragCancel={handleDragCancel}
        onDragEnd={handleDragEnd}
      >
        <div ref={gridRef} className="grid grid-cols-3 gap-[1px] bg-white">
          <SortableContext items={items} strategy={rectSortingStrategy}>
            {items.map((item) => (
              <div key={item.id} className="relative" {...dropProps(item.id)}>
              <GridItem 
                key={item.id} 
                item={item} 
                updateItem={updateItem}
                gridFilter={gridFilter}
                isActive={activeSlotId === item.id}
                isSearchActive={isSearchActive}
                isSearchResult={searchResults.includes(item.id)}
                isFocusedSearchMatch={focusedMatchId === item.id}
                onClick={() => setActiveSlotId(activeSlotId === item.id ? null : item.id)}
                onDoubleClick={() => onDoubleClickItem?.(item.id)}
                onDelete={onDeleteItem ? () => onDeleteItem(item.id) : undefined}
              />
              {dropAt?.id === item.id && (
                dropAt.mode === "into" ? (
                  <div className="pointer-events-none absolute inset-0 z-30 ring-4 ring-inset ring-zinc-950 bg-white/25 flex items-center justify-center">
                    <span className="rounded-full bg-zinc-950 text-white text-[10px] font-semibold px-2 py-0.5">Add photos</span>
                  </div>
                ) : (
                  <div className={`pointer-events-none absolute inset-y-0 z-30 w-1 bg-zinc-950 rounded-full ${dropAt.mode === "before" ? "-left-0.5" : "-right-0.5"}`} />
                )
              )}
              </div>
            ))}
          </SortableContext>
        </div>
        {typeof document !== "undefined" &&
          createPortal(
            <DragOverlay dropAnimation={null} zIndex={200}>
              {dragging ? (
                <div className="w-28 aspect-[4/5] rounded-lg overflow-hidden bg-zinc-200 shadow-2xl ring-2 ring-white cursor-grabbing">
                  {dragging.coverUrl ? (
                    <LocalMediaImage src={dragging.coverUrl} alt="" className="w-full h-full object-cover" />
                  ) : dragging.urls?.[0] ? (
                    dragging.urls[0].includes("-video-") || dragging.urls[0].startsWith("data:video") ? (
                      <LocalMediaVideo src={dragging.urls[0]} className="w-full h-full object-cover" muted playsInline />
                    ) : (
                      <LocalMediaImage src={dragging.urls[0]} alt="" className="w-full h-full object-cover" />
                    )
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[11px] font-semibold text-zinc-500">{dragging.text || "Slot"}</div>
                  )}
                </div>
              ) : null}
            </DragOverlay>,
            document.body,
          )}
      </DndContext>
    </div>
  )
}
