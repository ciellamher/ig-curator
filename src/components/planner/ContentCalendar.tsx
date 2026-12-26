"use client"

import { SHEIN_ENABLED } from "@/lib/features"
import { Dropdown } from "@/components/ui/Dropdown"
import { useMemo, useState } from "react"
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { itemTimeline, orderBatches, orderFor, orderStage, orderTimeline } from "@/lib/planner/clothing"
import { addDaysISO, formatDate, formatSchedule, moveSchedule, scheduleCovers, todayISO, weekday, type DateField, type Schedule } from "@/lib/planner/dates"
import { POST_KIND_LABEL, hasSeparatePostTimes, postSchedules, postTimeFor, withPostTime, type PostKind } from "@/lib/planner/postTimes"
import { GROUP_DOT, STATUS_OPTIONS, STATUS_STYLES, statusGroup } from "@/lib/planner/options"
import { isShot, matchesSearch, toEditView, toPostView, toShootView } from "@/lib/planner/views"
import type { ContentDTO } from "@/lib/planner/types"
import { Badge, CategoryBadges } from "./Fields"
import { Section, Tabs } from "./Section"
import { READY_DRAG_TYPE } from "./AvailablePosts"
import { QuickAdd } from "./QuickAdd"
import type { Planner } from "./usePlanner"

type Mode = "shoot-week" | "shoot-month" | "edit" | "post"
type CalEvent = { key: string; item: ContentDTO; kind: "date" | "order" | "return" | "delivery"; date?: string; postKind?: PostKind | null; schedule?: Schedule; orderId?: string }
/** Which of a page's separate post times a dragged card is */
const POST_KIND_DRAG_TYPE = "application/x-ig-post-kind"

const MODES: { id: Mode; label: string }[] = [
  { id: "shoot-week", label: "Shoot · Week" },
  { id: "shoot-month", label: "Shoot · Month" },
  { id: "edit", label: "Edit" },
  { id: "post", label: "Post" },
]
const FIELD: Record<Mode, DateField> = { "shoot-week": "shoot", "shoot-month": "shoot", edit: "edit", post: "post" }
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const FIELD_LABEL: Record<DateField, string> = { shoot: "Shoot Date", edit: "Edit Date", post: "Post Now" }
const STAGE_TAB: Record<DateField, string> = { shoot: "To Shoot", edit: "To Edit", post: "To Post" }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

const MARKER_STYLE = {
  order: "bg-white text-zinc-950 border border-dashed border-zinc-950",
  delivery: "bg-zinc-100 text-zinc-900 border border-zinc-300",
  return: "bg-zinc-950 text-white",
}

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`
}

export function ContentCalendar({
  planner,
  query,
  onOpen,
  stage,
  onStage,
}: {
  planner: Planner
  query: string
  onOpen: (item: ContentDTO) => void
  stage: DateField
  onStage: (stage: DateField) => void
}) {
  const { items, byId, update } = planner
  const today = todayISO()
  const [shootWeek, setShootWeek] = useState(false)
  const mode: Mode = stage === "shoot" ? (shootWeek ? "shoot-week" : "shoot-month") : stage
  const setMode = (m: Mode) => {
    setShootWeek(m === "shoot-week")
    onStage(FIELD[m])
  }
  const [cursor, setCursor] = useState(today)
  const [selected, setSelected] = useState(today)
  const [statusFilter, setStatusFilter] = useState("All")
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const field = FIELD[mode]
  const isWeek = mode === "shoot-week"

  const days = useMemo(() => {
    if (isWeek) {
      const start = addDaysISO(cursor, -weekday(cursor))
      return Array.from({ length: 7 }, (_, i) => addDaysISO(start, i))
    }
    const first = monthStart(cursor)
    const start = addDaysISO(first, -weekday(first))
    const nextMonth = monthStart(addDaysISO(first, 32))
    const count = Math.ceil((weekday(first) + Number(addDaysISO(nextMonth, -1).slice(8))) / 7) * 7
    return Array.from({ length: count }, (_, i) => addDaysISO(start, i))
  }, [cursor, isWeek])

  const visible = useMemo(() => {
    // Edited pages are done with editing: they leave the Edit calendar; shoots whose day has passed leave the Shoot calendar
    return items.filter((i) => i[field].start && !(field === "edit" && i.edited) && !(field === "shoot" && isShot(i)) && matchesSearch(i, query) && (statusFilter === "All" || i.status === statusFilter))
  }, [items, query, statusFilter, field])

  // Everything in the matching database tab that has no date for this calendar yet
  const undated = useMemo(() => {
    const inTab = field === "shoot" ? toShootView(items) : field === "edit" ? toEditView(items) : toPostView(items)
    return inTab.filter((i) => !i[field].start && matchesSearch(i, query) && (statusFilter === "All" || i.status === statusFilter))
  }, [items, field, query, statusFilter])

  const eventsOn = (day: string): CalEvent[] => {
    const out: CalEvent[] =
      field === "post"
        ? visible.flatMap((item) =>
            postSchedules(item)
              .filter((p) => scheduleCovers(p.schedule, day))
              .map((p) => ({ key: `${item.id}-post-${p.kind ?? ""}`, item, kind: "date" as const, postKind: p.kind, schedule: p.schedule })),
          )
        : visible.filter((i) => scheduleCovers(i[field], day)).map((item) => ({ key: `${item.id}-${field}`, item, kind: "date" }))
    if (field === "shoot" && SHEIN_ENABLED) {
      // App addition: SHEIN order/return deadlines alongside shoots.
      for (const order of planner.orders) {
        const batches = orderBatches(order, items)
        if (!batches.length || !batches.some((b) => matchesSearch(b, query))) continue
        const t = orderTimeline(order, items)
        const stage = orderStage(order)
        const label = { ...batches[0], title: order.name }
        if (stage === "Buy Clothes" && t.orderBy === day) out.push({ key: `${order.id}-order`, item: label, kind: "order", date: day, orderId: order.id })
        if (stage === "Ordered" && t.expectedDelivery === day) out.push({ key: `${order.id}-delivery`, item: label, kind: "delivery", date: day, orderId: order.id })
        if (stage === "Delivered" && t.returnBy === day) out.push({ key: `${order.id}-return`, item: label, kind: "return", date: day, orderId: order.id })
      }
      for (const item of items) {
        if (!item.clothingStatus || !matchesSearch(item, query) || orderFor(item, byId, planner.ordersById)) continue
        const t = itemTimeline(item, byId)
        if (item.clothingStatus === "Buy Clothes" && t.orderBy === day) out.push({ key: `${item.id}-order`, item, kind: "order", date: day })
        if (item.clothingStatus === "Ordered" && t.expectedDelivery === day) out.push({ key: `${item.id}-delivery`, item, kind: "delivery", date: day })
        if (item.clothingStatus === "Delivered" && t.returnBy === day) out.push({ key: `${item.id}-return`, item, kind: "return", date: day })
      }
    }
    return out
  }

  const step = (dir: 1 | -1) => setCursor((c) => (isWeek ? addDaysISO(c, dir * 7) : monthStart(addDaysISO(monthStart(c), dir === 1 ? 32 : -1))))
  const [y, m] = cursor.split("-").map(Number)
  const heading = isWeek ? `${formatDate(days[0])} – ${formatDate(days[6])}` : `${MONTHS[m - 1]} ${y}`

  // An order's chip shows the order itself (its card in Outfits to Prep), not one of its pages
  const showOrder = (orderId: string) => {
    const el = document.querySelector<HTMLElement>(`[data-order-id="${CSS.escape(orderId)}"]`)
    if (!el) return
    const folded = el.closest("details")
    if (folded) folded.open = true
    el.scrollIntoView({ behavior: "smooth", block: "center" })
    el.setAttribute("data-flash", "")
    setTimeout(() => el.removeAttribute("data-flash"), 1600)
  }

  const card = (e: CalEvent, compact: boolean) => {
    const { item } = e
    if (e.kind !== "date") {
      return (
        <button
          key={e.key}
          onClick={() => (e.orderId ? showOrder(e.orderId) : onOpen(item))}
          className={`w-full text-left rounded-md px-1.5 py-0.5 text-[11px] font-medium truncate cursor-pointer ${MARKER_STYLE[e.kind]}`}
          title={`${e.kind === "order" ? "Order clothes" : e.kind === "delivery" ? "Expected delivery" : "Return clothes"}: ${item.title}`}
        >
          {e.kind === "order" ? "Order · " : e.kind === "delivery" ? "Delivers · " : "Return · "}
          {item.title}
        </button>
      )
    }
    const sched = e.schedule ?? item[field]
    const kindLabel = e.postKind ? POST_KIND_LABEL[e.postKind] : null
    return (
      <button
        key={e.key}
        draggable
        onDragStart={(ev) => {
          ev.dataTransfer.setData("text/plain", item.id)
          if (e.postKind) ev.dataTransfer.setData(POST_KIND_DRAG_TYPE, e.postKind)
          ev.dataTransfer.effectAllowed = "move"
        }}
        onClick={() => onOpen(item)}
        title={kindLabel ? `${kindLabel}: ${item.title}` : item.title}
        className={`w-full text-left rounded-md border border-soft-200 bg-white hover:border-soft-300 hover:shadow-sm cursor-pointer active:cursor-grabbing ${compact ? "px-1.5 py-1" : "px-2 py-1.5"} flex flex-col gap-1`}
      >
        <span className={`text-xs font-medium text-zinc-900 leading-snug ${compact ? "truncate" : "break-words"}`}>
          {kindLabel && <span className="font-semibold text-zinc-500">{kindLabel} · </span>}
          {item.title}
        </span>
        {compact ? (
          <span className={`h-1 w-6 rounded-full ${GROUP_DOT[statusGroup(item.status) ?? "To-do"]}`} />
        ) : (
          <span className="flex flex-wrap items-center gap-1">
            <Badge value={item.status} styles={STATUS_STYLES} />
            {field === "edit" && (
              <span className={`inline-flex items-center gap-0.5 text-[11px] ${item.edited ? "text-zinc-900" : "text-zinc-400"}`}>
                {item.edited && <Check size={11} />} {item.edited ? "Edited" : "Not edited"}
              </span>
            )}
            {field === "post" && !kindLabel && <CategoryBadges value={item.categories} />}
            {field !== "edit" && <span className="text-[11px] text-zinc-500">{formatSchedule(sched)}</span>}
          </span>
        )}
      </button>
    )
  }

  const AddButton = ({ day }: { day: string }) => (
    <button
      onClick={(e) => {
        e.stopPropagation()
        setAdding(day)
      }}
      aria-label={`Add on ${formatDate(day)}`}
      className="ml-auto p-0.5 rounded text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
    >
      <Plus size={13} />
    </button>
  )

  const dropProps = (day: string) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(day)
    },
    onDragLeave: () => setDragOver((d) => (d === day ? null : d)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(null)
      const item = byId.get(e.dataTransfer.getData("text/plain"))
      if (!item) return
      // One of a page's separate post times: only that one moves
      const kind = e.dataTransfer.getData(POST_KIND_DRAG_TYPE) as PostKind | ""
      if (field === "post" && kind && hasSeparatePostTimes(item.categories)) {
        update(item.id, { postTimes: withPostTime(item, kind, moveSchedule(postTimeFor(item, kind), day)) })
        return
      }
      // Only this calendar's date field changes (time of day and range length are kept). The status follows the
      // usual rules (a post date moves To Schedule on to To Edit).
      update(item.id, { [field]: moveSchedule(item[field], day) })
    },
  })

  return (
    <Section
      title="Content Calendar"
      actions={
        <Dropdown
          label="Status filter"
          options={[{ value: "All", label: "All statuses" }, ...STATUS_OPTIONS.map((s) => ({ value: s.name, group: s.group }))]}
          selected={[statusFilter]}
          onSelect={setStatusFilter}
          className="w-40"
        />
      }
    >
      <Tabs tabs={MODES} value={mode} onChange={setMode} />

      <div className="flex items-center gap-1">
        <h3 className="text-sm font-semibold text-zinc-900 mr-auto">{heading}</h3>
        <button onClick={() => step(-1)} className="p-1.5 rounded-md hover:bg-soft-100 cursor-pointer" aria-label="Previous">
          <ChevronLeft size={16} />
        </button>
        <button
          onClick={() => {
            setCursor(today)
            setSelected(today)
          }}
          className="px-2.5 h-7 rounded-md text-xs font-medium border border-soft-200 hover:bg-soft-50 cursor-pointer"
        >
          Today
        </button>
        <button onClick={() => step(1)} className="p-1.5 rounded-md hover:bg-soft-100 cursor-pointer" aria-label="Next">
          <ChevronRight size={16} />
        </button>
      </div>

      {isWeek ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-1.5">
          {days.map((day) => {
            const evs = eventsOn(day)
            return (
              <div
                key={day}
                {...dropProps(day)}
                onDoubleClick={() => setAdding(day)}
                className={`group rounded-lg border p-1.5 md:min-h-[180px] flex flex-col gap-1 transition-colors ${
                  dragOver === day ? "bg-zinc-50 border-zinc-300" : day === today ? "border-zinc-900" : "border-soft-200"
                }`}
              >
                <div className="group/day flex items-center gap-1 px-0.5">
                  <span className="text-[11px] text-zinc-500">{WEEKDAYS[weekday(day)]}</span>
                  <span className={`text-sm font-semibold ${day === today ? "underline underline-offset-4" : ""} text-zinc-950`}>{Number(day.slice(8))}</span>
                  <AddButton day={day} />
                </div>
                {evs.map((e) => card(e, false))}
                {evs.length === 0 && <span className="md:hidden text-xs text-zinc-300 px-0.5">Nothing scheduled</span>}
              </div>
            )
          })}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 border-t border-l border-soft-200 rounded-lg overflow-hidden">
            {WEEKDAYS.map((w) => (
              <div key={w} className="border-r border-b border-soft-200 bg-soft-50 py-1.5 text-center text-[11px] font-medium text-zinc-500">
                <span className="sm:hidden">{w[0]}</span>
                <span className="hidden sm:inline">{w}</span>
              </div>
            ))}
            {days.map((day) => {
              const evs = eventsOn(day)
              const inMonth = day.slice(0, 7) === cursor.slice(0, 7)
              return (
                <div
                  key={day}
                  {...dropProps(day)}
                  onClick={() => setSelected(day)}
                  onDoubleClick={() => setAdding(day)}
                  className={`group border-r border-b border-soft-200 min-h-[52px] sm:min-h-[136px] p-1 flex flex-col gap-1 min-w-0 transition-colors ${
                    dragOver === day ? "bg-zinc-50" : inMonth ? "bg-white" : "bg-soft-50/70"
                  } ${selected === day ? "max-sm:bg-pastel-50" : ""}`}
                >
                  <div className="flex items-center">
                    <span
                      className={`text-[11px] w-5 h-5 flex items-center justify-center rounded-full ${
                        day === today ? "bg-zinc-900 text-white font-semibold" : inMonth ? "text-zinc-700" : "text-zinc-300"
                      }`}
                    >
                      {Number(day.slice(8))}
                    </span>
                    <AddButton day={day} />
                  </div>
                  <div className="flex sm:hidden flex-wrap gap-0.5">
                    {evs.slice(0, 4).map((e) => (
                      <span key={e.key} className={`w-1.5 h-1.5 rounded-full ${e.kind === "date" ? "bg-zinc-400" : e.kind === "order" ? "ring-1 ring-zinc-950 bg-white" : e.kind === "delivery" ? "bg-zinc-300" : "bg-zinc-950"}`} />
                    ))}
                  </div>
                  <div className="hidden sm:flex flex-col gap-1 min-w-0">
                    {evs.slice(0, 4).map((e) => card(e, true))}
                    {evs.length > 4 && <span className="text-[11px] text-zinc-400 px-1">+{evs.length - 4} more</span>}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="sm:hidden flex flex-col gap-1.5">
            <div className="flex items-center">
              <span className="text-xs font-semibold text-zinc-500">{formatDate(selected, { weekday: true })}</span>
              <button onClick={() => setAdding(selected)} className="ml-auto inline-flex items-center gap-1 px-2.5 h-7 rounded-full bg-zinc-950 text-white text-xs font-semibold cursor-pointer">
                <Plus size={12} /> Add
              </button>
            </div>
            {eventsOn(selected).map((e) => card(e, false))}
            {eventsOn(selected).length === 0 && <div className="text-xs text-zinc-300">Nothing scheduled</div>}
          </div>
        </>
      )}
      {undated.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-zinc-300 p-2.5">
          <div className="text-xs font-semibold text-zinc-700">
            No {FIELD_LABEL[field]} yet <span className="font-normal text-zinc-400">· {undated.length} in {STAGE_TAB[field]} · drag onto a day</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {undated.map((item) => (
              <button
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", item.id)
                  e.dataTransfer.effectAllowed = "move"
                }}
                onClick={() => onOpen(item)}
                className="max-w-full truncate rounded-full border border-zinc-200 bg-white px-2.5 h-7 text-xs font-medium text-zinc-800 hover:border-zinc-950 cursor-grab active:cursor-grabbing"
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="hidden sm:block text-[11px] text-zinc-400">
        Press + or double-click a day to add · drag cards between days to reschedule their {FIELD_LABEL[field]} · drag from Ready to Post to schedule
      </p>
      {adding && (
        <QuickAdd
          day={adding}
          field={field}
          fieldLabel={FIELD_LABEL[field]}
          onClose={() => setAdding(null)}
          onCreate={async (patch, open) => {
            const created = await planner.create(patch)
            setAdding(null)
            if (created && open) onOpen(created)
          }}
        />
      )}
    </Section>
  )
}
