// A page that goes up as more than one of Post, Reels and Story gets a post time for each.
// Post Now (item.post) stays the earliest of them, so sorting, the To Post tab and the automatic edit date keep working.

import { addDaysISO, diffDays, moveSchedule, type Schedule } from "./dates"

export const POST_KINDS = ["Post", "Reels", "Story"] as const
export type PostKind = (typeof POST_KINDS)[number]
export type PostTimes = Partial<Record<PostKind, Schedule>>

export const POST_KIND_LABEL: Record<PostKind, string> = { Post: "Post", Reels: "Reel", Story: "Story" }

const EMPTY: Schedule = { start: null, end: null }

/** The kinds of posting a page has, in a fixed order. */
export function postKindsOf(categories: string[]): PostKind[] {
  return POST_KINDS.filter((k) => categories.includes(k))
}

/** True when the page goes up in two or more ways (e.g. a post and a story), each with its own time. */
export function hasSeparatePostTimes(categories: string[]): boolean {
  return postKindsOf(categories).length >= 2
}

type WithTimes = { categories: string[]; post: Schedule; postTimes?: PostTimes | null }

/** One kind's time: its own, or the shared Post Now until it's given one. */
export function postTimeFor(item: WithTimes, kind: PostKind): Schedule {
  return item.postTimes?.[kind] ?? item.post
}

/** The earliest of several schedules (empty ones ignored). */
export function earliestSchedule(list: Schedule[]): Schedule {
  let best: Schedule | null = null
  for (const s of list) if (s.start && (!best || s.start < best.start!)) best = s
  return best ? { start: best.start, end: best.end } : EMPTY
}

/** Every kind's current time, with one of them changed. */
export function withPostTime(item: WithTimes, kind: PostKind, schedule: Schedule): PostTimes {
  const out: PostTimes = {}
  for (const k of postKindsOf(item.categories)) out[k] = k === kind ? schedule : postTimeFor(item, k)
  return out
}

/** Post Now implied by a page's separate times (only its current kinds count). */
export function postFromTimes(categories: string[], times: PostTimes): Schedule {
  return earliestSchedule(postKindsOf(categories).map((k) => times[k] ?? EMPTY))
}

/** Every kind's time moved by the same number of days as Post Now (when Post Now itself is moved). */
export function shiftPostTimes(item: WithTimes, newPost: Schedule): PostTimes | null {
  if (!newPost.start || !item.post.start) return null
  const delta = diffDays(item.post.start, newPost.start)
  const out: PostTimes = {}
  for (const k of postKindsOf(item.categories)) {
    const s = postTimeFor(item, k)
    out[k] = s.start ? moveSchedule(s, addDaysISO(s.start, delta)) : EMPTY
  }
  return out
}

/** What goes on the Post calendar: one entry per kind when they're separate, else the one Post Now. */
export function postSchedules(item: WithTimes): { kind: PostKind | null; schedule: Schedule }[] {
  if (!hasSeparatePostTimes(item.categories)) return [{ kind: null, schedule: item.post }]
  return postKindsOf(item.categories)
    .map((kind) => ({ kind, schedule: postTimeFor(item, kind) }))
    .filter((e) => e.schedule.start)
}

/** Post times as stored (JSON); anything malformed reads as none. */
export function readPostTimes(value: unknown): PostTimes | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const out: PostTimes = {}
  for (const kind of POST_KINDS) {
    const s = (value as Record<string, unknown>)[kind] as Partial<Schedule> | undefined
    if (s && typeof s === "object") out[kind] = { start: typeof s.start === "string" ? s.start : null, end: typeof s.end === "string" ? s.end : null }
  }
  return Object.keys(out).length ? out : null
}
