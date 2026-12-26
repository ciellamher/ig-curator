"use server"

import { prisma } from "@/lib/prisma"
import { requireUserId, run, type Result } from "@/lib/planner/server"
import { scheduleCalendarSync } from "@/lib/googleCalendar"
import { Prisma, type Content, type ContentMedia } from "@prisma/client"
import { CATEGORY_OPTIONS, CLOTHING_NAMES, DEFAULT_STATUS, STATUS_NAMES } from "@/lib/planner/options"
import { isValidScheduleValue, type Schedule } from "@/lib/planner/dates"
import { categoryForFeedSlot, defaultFeedTitle, statusForFeedSlot } from "@/lib/planner/feed"
import { SAMPLE_ORDERS, SAMPLE_QUICK_LINKS, sampleContent } from "@/lib/planner/sample"
import { withScheduleRules } from "@/lib/planner/rules"
import { isFacebookLayoutId } from "@/lib/planner/facebookLayouts"
import { POST_KINDS, POST_KIND_LABEL, readPostTimes, type PostTimes } from "@/lib/planner/postTimes"
import { SHEIN_ENABLED } from "@/lib/features"
import type { ContentDTO, ContentPatch, FeedBox, FeedSlotSync, FeedSyncRequest, Location } from "@/lib/planner/types"
import { cleanTags } from "@/lib/planner/facebookTags"

const MAX_SYNC_SLOTS = 10000
const MAX_URL_LENGTH = 2048
const DEFAULT_TITLE = /^(Untitled( (Post|Reel|Carousel|Story|Inspo|InspoPost|InspoStory|InspoHighlight|Inspo Board|Story Folder))?|New Folder)$/

function toDTO(c: Content & { media: ContentMedia[] }): ContentDTO {
  return {
    id: c.id,
    parentId: c.parentId,
    title: c.title,
    status: c.status,
    categories: c.categories,
    edited: c.edited,
    hiddenFromFeed: c.hiddenFromFeed || legacyHidden(c.extraSlots),
    clothingStatus: c.clothingStatus,
    orderedAt: c.orderedAt?.toISOString() ?? null,
    deliveredAt: c.deliveredAt?.toISOString() ?? null,
    orderId: c.orderId,
    shoot: { start: c.shootStart, end: c.shootEnd },
    edit: { start: c.editStart, end: c.editEnd },
    post: { start: c.postStart, end: c.postEnd },
    postTimes: readPostTimes(c.postTimes),
    fbLayout: c.fbLayout,
    fbCaption: c.fbCaption,
    fbLocation: c.fbLocation,
    fbWith: c.fbWith ?? [],
    pinterestUrl: c.pinterestUrl,
    location: (c.location as Location | null) ?? null,
    body: c.body,
    slotId: c.slotId,
    ...feedPlacement(c),
    media: [...c.media].sort((a, b) => a.position - b.position).map((m) => ({ id: m.id, url: m.url, position: m.position })),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }
}

const FEED_TYPES = ["Post", "Carousel", "Reel", "StoryFolder"]

/** For a while extra feed boxes were stored as JSON inside contentType ({"primary":…,"extra":…}); read both forms. */
function feedPlacement(c: Pick<Content, "contentType" | "extraSlots">): { contentType: string | null; extraSlots: Record<string, string> | null } {
  if (c.contentType?.startsWith('{"primary"')) {
    try {
      const legacy = JSON.parse(c.contentType)
      return { contentType: legacy.primary ?? null, extraSlots: cleanExtraSlots(legacy.extra) }
    } catch {
      return { contentType: null, extraSlots: null }
    }
  }
  return { contentType: c.contentType, extraSlots: cleanExtraSlots(c.extraSlots) }
}

function cleanExtraSlots(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const out: Record<string, string> = {}
  for (const [type, slotId] of Object.entries(value)) {
    if (FEED_TYPES.includes(type) && typeof slotId === "string" && /^slot-[\w-]{3,100}$/.test(slotId)) out[type] = slotId
  }
  return Object.keys(out).length ? out : null
}

/** For a while "Hide from feed" was kept inside extraSlots; it has its own column now. */
function legacyHidden(extraSlots: unknown): boolean {
  return !!extraSlots && typeof extraSlots === "object" && (extraSlots as Record<string, unknown>).hiddenFromFeed === "true"
}

/** Every extra feed box the user's pages have: box id → page. */
async function extraSlotOwners(userId: string): Promise<Map<string, { id: string; type: string; extraSlots: Record<string, string> }>> {
  const rows = await prisma.content.findMany({
    where: { userId, OR: [{ extraSlots: { not: Prisma.DbNull } }, { contentType: { startsWith: '{"primary"' } }] },
    select: { id: true, contentType: true, extraSlots: true },
  })
  const owners = new Map<string, { id: string; type: string; extraSlots: Record<string, string> }>()
  for (const r of rows) {
    const extra = feedPlacement(r).extraSlots ?? {}
    for (const [type, slotId] of Object.entries(extra)) owners.set(slotId, { id: r.id, type, extraSlots: extra })
  }
  return owners
}

// ---- Validation ----

function cleanText(value: unknown, max = 300): string | null {
  if (value === null || value === undefined) return null
  const s = String(value).trim().slice(0, max)
  return s === "" ? null : s
}

function cleanSchedule(value: Schedule | undefined, label: string): { start: string | null; end: string | null } {
  const start = cleanText(value?.start, 16)
  const end = start ? cleanText(value?.end, 16) : null
  if (start && !isValidScheduleValue(start)) throw new Error(`Invalid ${label}`)
  if (end && !isValidScheduleValue(end)) throw new Error(`Invalid ${label} end`)
  if (start && end && end < start) throw new Error(`${label} ends before it starts`)
  return { start, end }
}

/** Each kind's own post time; anything else stored there is dropped. */
function cleanPostTimes(value: unknown): PostTimes | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const out: PostTimes = {}
  for (const kind of POST_KINDS) {
    const s = (value as Record<string, unknown>)[kind]
    if (s && typeof s === "object") out[kind] = cleanSchedule(s as Schedule, `${POST_KIND_LABEL[kind]} post time`)
  }
  return Object.keys(out).length ? out : null
}

function cleanUrl(value: unknown): string | null {
  const s = cleanText(value, MAX_URL_LENGTH)
  if (!s) return null
  let url: URL
  try {
    url = new URL(s)
  } catch {
    throw new Error("Enter a full link starting with https://")
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) links are allowed")
  return url.toString()
}

function cleanLocation(value: unknown): Location | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const name = cleanText(v.name, 200)
  if (!name) return null
  const coord = (n: unknown, limit: number) => {
    if (n === null || n === undefined || n === "") return null
    const num = Number(n)
    if (!Number.isFinite(num) || Math.abs(num) > limit) throw new Error("Invalid coordinates")
    return num
  }
  return {
    name,
    address: cleanText(v.address, 300) ?? undefined,
    latitude: coord(v.latitude, 90),
    longitude: coord(v.longitude, 180),
    placeId: cleanText(v.placeId, 200) ?? undefined,
  }
}

/** Ensures a parent belongs to the user and that the assignment can't create a cycle (one level of nesting). */
async function validateParent(userId: string, parentId: string | null, selfId?: string) {
  if (!parentId) return
  if (parentId === selfId) throw new Error("An item can't be its own parent")
  const parent = await prisma.content.findFirst({ where: { id: parentId, userId } })
  if (!parent) throw new Error("Parent not found")
  if (parent.parentId) throw new Error("Sub-items can't have their own sub-items")
  if (selfId && (await prisma.content.count({ where: { parentId: selfId } })) > 0) {
    throw new Error("An item with sub-items can't be moved under another item")
  }
}

function patchToData(patch: ContentPatch, existing?: Content): Prisma.ContentUncheckedUpdateInput {
  const data: Prisma.ContentUncheckedUpdateInput = {}
  if ("title" in patch) data.title = cleanText(patch.title) ?? "Untitled"
  if ("status" in patch) {
    if (!STATUS_NAMES.includes(patch.status as any)) throw new Error("Invalid status")
    data.status = patch.status
  }
  if ("categories" in patch) {
    const cats = Array.from(new Set(patch.categories ?? []))
    if (cats.some((c) => !CATEGORY_OPTIONS.includes(c as any))) throw new Error("Invalid category")
    data.categories = cats
  }
  if ("edited" in patch) data.edited = Boolean(patch.edited)
  if ("hiddenFromFeed" in patch) {
    data.hiddenFromFeed = Boolean(patch.hiddenFromFeed)
    if (legacyHidden(existing?.extraSlots)) data.extraSlots = cleanExtraSlots(existing?.extraSlots) ?? Prisma.DbNull
  }
  if ("clothingStatus" in patch) {
    const clothing = patch.clothingStatus || null
    if (clothing && !CLOTHING_NAMES.includes(clothing as any)) throw new Error("Invalid clothing status")
    data.clothingStatus = clothing
    // Record when clothes were ordered and delivered; the 14-day return window starts on delivery.
    if ((clothing === "Ordered" || clothing === "Delivered") && !existing?.orderedAt) data.orderedAt = new Date()
    if (clothing === "Delivered" && !existing?.deliveredAt) data.deliveredAt = new Date()
    if (clothing === "Ordered") data.deliveredAt = null
    if (!clothing || clothing === "Buy Clothes") {
      data.orderedAt = null
      data.deliveredAt = null
    }
  }
  for (const [field, label] of [["shoot", "Shoot Date"], ["edit", "Edit Date"], ["post", "Post Now"]] as const) {
    if (field in patch) {
      const s = cleanSchedule(patch[field], label)
      data[`${field}Start`] = s.start
      data[`${field}End`] = s.end
    }
  }
  if ("fbCaption" in patch) data.fbCaption = String(patch.fbCaption ?? "").trim().slice(0, 10_000) || null
  if ("fbLocation" in patch) data.fbLocation = String(patch.fbLocation ?? "").trim().slice(0, 200) || null
  if ("fbWith" in patch) data.fbWith = cleanTags(patch.fbWith)
  if ("fbLayout" in patch) data.fbLayout = patch.fbLayout && isFacebookLayoutId(patch.fbLayout) ? patch.fbLayout : null
  if ("postTimes" in patch) data.postTimes = cleanPostTimes(patch.postTimes) ?? Prisma.DbNull
  if ("pinterestUrl" in patch) data.pinterestUrl = cleanUrl(patch.pinterestUrl)
  if ("location" in patch) data.location = cleanLocation(patch.location) ?? Prisma.DbNull
  if ("body" in patch) data.body = String(patch.body ?? "").slice(0, 50_000)
  if ("slotId" in patch) data.slotId = patch.slotId
  
  if ("contentType" in patch) data.contentType = patch.contentType && FEED_TYPES.includes(patch.contentType) ? patch.contentType : null
  if ("extraSlots" in patch) data.extraSlots = cleanExtraSlots(patch.extraSlots) ?? Prisma.DbNull

  return data
}

// ---- CRUD ----

export async function listContent(): Promise<Result<ContentDTO[]>> {
  return run(async () => {
    const userId = await requireUserId()
    // Tidying up first; if it fails, the list still loads (it runs again next time)
    try {
      // Nothing to edit toward yet: To Edit without an edit date or a post date is To Schedule
      await prisma.content.updateMany({ where: { userId, status: "To Edit", editStart: null, postStart: null }, data: { status: "To Schedule" } })
      // Impossible dates saved by a half-typed year (e.g. 0202-10-23) are cleared, so they can be picked again
      const badYear = (field: string) => ({ OR: [{ [field]: { lt: "1900" } }, { [field]: { gte: "2201" } }] })
      for (const [start, end] of [["shootStart", "shootEnd"], ["editStart", "editEnd"], ["postStart", "postEnd"]] as const) {
        await prisma.content.updateMany({ where: { userId, ...badYear(start) }, data: { [start]: null, [end]: null } })
        await prisma.content.updateMany({ where: { userId, ...badYear(end) }, data: { [end]: null } })
      }
    } catch (e) {
      console.error("Content tidy-up skipped:", e)
    }
    const rows = await prisma.content.findMany({ where: { userId }, include: { media: true }, orderBy: { createdAt: "desc" } })
    // Move extra feed boxes kept in the old JSON form into their own column
    for (const r of rows.filter((r) => r.contentType?.startsWith('{"primary"') || legacyHidden(r.extraSlots))) {
      const { contentType, extraSlots } = feedPlacement(r)
      await prisma.content.update({
        where: { id: r.id },
        data: { contentType, extraSlots: extraSlots ?? Prisma.DbNull, hiddenFromFeed: r.hiddenFromFeed || legacyHidden(r.extraSlots) },
      })
    }
    return rows.map(toDTO)
  })
}

export async function createContent(input: ContentPatch = {}): Promise<Result<ContentDTO>> {
  return run(async () => {
    const userId = await requireUserId()
    scheduleCalendarSync(userId) // runs after this change is saved
    const parentId = input.parentId || null
    await validateParent(userId, parentId)
    const blank = { status: DEFAULT_STATUS as string, categories: [], post: { start: null, end: null }, edit: { start: null, end: null }, edited: false }
    const data = patchToData(withScheduleRules(blank, input)) as Prisma.ContentUncheckedCreateInput
    // Planner items get a box in the Posts grid (same slot id), so both sides always match
    const slotId = typeof input.slotId === "string" && /^slot-[\w-]{3,100}$/.test(input.slotId) ? input.slotId : null
    const contentType = input.contentType === "Reel" || input.contentType === "StoryFolder" ? input.contentType : slotId ? "Post" : null
    const row = await prisma.content.create({
      data: { ...data, userId, parentId, slotId, contentType, title: (data.title as string) ?? "Untitled", status: (data.status as string) ?? DEFAULT_STATUS },
      include: { media: true },
    })
    return toDTO(row)
  })
}

export async function updateContent(id: string, patch: ContentPatch): Promise<Result<ContentDTO>> {
  return run(async () => {
    const userId = await requireUserId()
    scheduleCalendarSync(userId) // runs after this change is saved
    const existing = await prisma.content.findFirst({ where: { id, userId } })
    if (!existing) throw new Error("This item no longer exists")
    const current = {
      status: existing.status,
      categories: existing.categories,
      edited: existing.edited,
      post: { start: existing.postStart, end: existing.postEnd },
      edit: { start: existing.editStart, end: existing.editEnd },
      postTimes: readPostTimes(existing.postTimes),
    }
    const data = patchToData(withScheduleRules(current, patch), existing)
    if ("parentId" in patch) {
      const parentId = patch.parentId || null
      await validateParent(userId, parentId, id)
      data.parentId = parentId
    }
    const row = await prisma.content.update({ where: { id }, data, include: { media: true } })
    return toDTO(row)
  })
}

const FEED_FOLDER_TYPES = ["StoryFolder", "InspoFolder"]

/**
 * Deletes records. Sub-items are kept as top-level records, except inside a feed story folder or inspo board, where
 * (like deleting the folder in the feed) the feed boxes inside go too. Deleted feed boxes are recorded so every feed
 * removes them.
 */
export async function deleteContents(ids: string[]): Promise<Result<{ deletedIds: string[]; deletedSlotIds: string[] }>> {
  return run(async () => {
    const userId = await requireUserId()
    scheduleCalendarSync(userId) // runs after this change is saved
    const wanted = Array.isArray(ids) ? ids.filter((i) => typeof i === "string").slice(0, 1000) : []
    const records = await prisma.content.findMany({ where: { userId, id: { in: wanted } }, select: { id: true, slotId: true, contentType: true, extraSlots: true } })
    if (records.length === 0) throw new Error("These items no longer exist")

    const feedFolderIds = records.filter((r) => r.slotId && FEED_FOLDER_TYPES.includes(r.contentType ?? "")).map((r) => r.id)
    const feedChildren = feedFolderIds.length
      ? await prisma.content.findMany({ where: { userId, parentId: { in: feedFolderIds }, slotId: { not: null } }, select: { id: true, slotId: true } })
      : []
    const doomed = new Map([...records, ...feedChildren].map((d) => [d.id, d.slotId]))
    const extraSlotIds = records.flatMap((r) => Object.values(feedPlacement(r).extraSlots ?? {}))
    const deletedSlotIds = [...[...doomed.values()].filter((s): s is string => !!s), ...extraSlotIds]

    await prisma.$transaction([
      prisma.content.deleteMany({ where: { userId, id: { in: [...doomed.keys()] } } }),
      prisma.deletedFeedSlot.createMany({ data: deletedSlotIds.map((slotId) => ({ userId, slotId })), skipDuplicates: true }),
    ])
    return { deletedIds: [...doomed.keys()], deletedSlotIds }
  })
}

export async function deleteContent(id: string) {
  return deleteContents([id])
}

function validLink(link: { slotId: string; contentType: string }) {
  if (!/^slot-[\w-]{3,100}$/.test(link.slotId)) throw new Error("Invalid feed box")
  const contentType = ["Post", "Reel", "StoryFolder"].includes(link.contentType) ? link.contentType : "Post"
  return { slotId: link.slotId, contentType }
}

/** Connects a page to a feed box, or disconnects it (link = null) without deleting the page. */
export async function setContentFeedLink(id: string, link: { slotId: string; contentType: string } | null): Promise<Result<ContentDTO>> {
  return run(async () => {
    const userId = await requireUserId()
    const row = await prisma.content.findFirst({ where: { id, userId } })
    if (!row) throw new Error("This item no longer exists")
    const data = link ? validLink(link) : { slotId: null, contentType: null }
    const updated = await prisma.content.update({ where: { id }, data, include: { media: true } })
    if (link) await prisma.deletedFeedSlot.deleteMany({ where: { userId, slotId: link.slotId } })
    return toDTO(updated)
  })
}

/** Photos added to a page that isn't in the feed (yet); they go to the feed when it gets a placement. */
export async function addContentMedia(id: string, urls: string[]): Promise<Result<ContentDTO>> {
  return run(async () => {
    const userId = await requireUserId()
    const row = await prisma.content.findFirst({ where: { id, userId }, include: { media: true } })
    if (!row) throw new Error("This item no longer exists")
    const fresh = cleanMediaUrls(urls).filter((u) => !row.media.some((m) => m.url === u))
    const start = row.media.length ? Math.max(...row.media.map((m) => m.position)) + 1 : 0
    if (fresh.length) await prisma.contentMedia.createMany({ data: fresh.map((url, i) => ({ contentId: id, url, position: start + i })) })
    const updated = await prisma.content.findFirst({ where: { id, userId }, include: { media: true } })
    return toDTO(updated!)
  })
}

/** Replaces a page's photos (order kept), e.g. after deleting one in its editor. */
export async function setContentMedia(id: string, urls: string[]): Promise<Result<ContentDTO>> {
  return run(async () => {
    const userId = await requireUserId()
    const row = await prisma.content.findFirst({ where: { id, userId } })
    if (!row) throw new Error("This item no longer exists")
    const clean = [...new Set(cleanMediaUrls(urls))]
    // The page's row is locked first, so two saves at once run one after the other instead of both adding photos
    await prisma.$transaction(async (tx) => {
      await tx.content.update({ where: { id }, data: { updatedAt: new Date() } })
      await tx.contentMedia.deleteMany({ where: { contentId: id } })
      await tx.contentMedia.createMany({ data: clean.map((url, position) => ({ contentId: id, url, position })) })
    })
    const updated = await prisma.content.findFirst({ where: { id, userId }, include: { media: true } })
    return toDTO(updated!)
  })
}

/** Feed boxes deleted from the database (or another browser's feed), so this feed can remove them too. */
export async function listDeletedFeedSlots(): Promise<Result<string[]>> {
  return run(async () => {
    const userId = await requireUserId()
    const rows = await prisma.deletedFeedSlot.findMany({ where: { userId }, select: { slotId: true } })
    return rows.map((r) => r.slotId)
  })
}

export async function loadSampleData(): Promise<Result<{ created: number }>> {
  return run(async () => {
    const userId = await requireUserId()
    scheduleCalendarSync(userId) // runs after this change is saved
    const samples = sampleContent()
    const ids = new Map<string, string>()
    await prisma.$transaction(async (tx) => {
      const daysAgo = (n: number | undefined) => (n === undefined ? null : new Date(Date.now() - n * 86_400_000))
      const orderIds = new Map<string, string>()
      for (const o of SHEIN_ENABLED ? SAMPLE_ORDERS : []) {
        const order = await tx.clothingOrder.create({
          data: { userId, name: o.name, orderedAt: daysAgo(o.orderedDaysAgo), deliveredAt: daysAgo(o.deliveredDaysAgo) },
        })
        orderIds.set(o.key, order.id)
      }
      const blank = { status: DEFAULT_STATUS as string, categories: [], post: { start: null, end: null }, edit: { start: null, end: null }, edited: false }
      for (const { key, parentKey, orderKey, orderedDaysAgo, deliveredDaysAgo, ...sample } of samples) {
        const patch = SHEIN_ENABLED ? sample : { ...sample, clothingStatus: null }
        const data = patchToData(withScheduleRules(blank, patch)) as Prisma.ContentUncheckedCreateInput
        const row = await tx.content.create({
          data: {
            ...data,
            userId,
            title: data.title as string,
            parentId: parentKey ? ids.get(parentKey) : null,
            orderId: orderKey ? orderIds.get(orderKey) : null,
            orderedAt: orderedDaysAgo !== undefined ? daysAgo(orderedDaysAgo) : (data.orderedAt as Date | null | undefined),
            deliveredAt: deliveredDaysAgo !== undefined ? daysAgo(deliveredDaysAgo) : (data.deliveredAt as Date | null | undefined),
          },
        })
        ids.set(key, row.id)
      }
      await tx.quickLink.createMany({ data: SAMPLE_QUICK_LINKS.map((l) => ({ ...l, userId })) })
    })
    return { created: samples.length }
  })
}

// ---- Feed sync ----

function cleanMediaUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return []
  return urls
    .filter((u): u is string => typeof u === "string" && !u.startsWith("data:") && u.length <= MAX_URL_LENGTH)
    .slice(0, 20)
}

/**
 * Keeps the database in step with the feed. Everything added in the feed (posts, reels, drafts, story folders with
 * their stories, inspo boards with their photos) gets a record; photos are attached; the status is
 * left alone (new boxes start To Board); renaming a box renames its record; deleting a box deletes
 * its record. Boxes deleted elsewhere are never re-created.
 */
export async function syncFeedToContent(request: FeedSyncRequest): Promise<Result<{ created: number; updated: number; deleted: number; addToFeed: FeedBox[]; textForFeed: { slotId: string; title: string }[]; removeFromFeed: string[] }>> {
  return run(async () => {
    const userId = await requireUserId()
    scheduleCalendarSync(userId) // runs after this change is saved
    const slots = Array.isArray(request?.slots) ? request.slots : []
    const ids = (v: unknown) => (Array.isArray(v) ? v.flatMap((x) => (typeof x === "string" && x.length <= 120 ? [x] : [])).slice(0, MAX_SYNC_SLOTS) : [])
    const deletedSlotIds = ids(request?.deletedSlotIds)
    const restoredSlotIds = ids(request?.restoredSlotIds)

    // Boxes brought back in the feed (e.g. undo) are no longer deleted; boxes deleted in the feed lose their record.
    if (restoredSlotIds.length) await prisma.deletedFeedSlot.deleteMany({ where: { userId, slotId: { in: restoredSlotIds } } })
    let deleted = 0
    // A deleted page's other boxes (e.g. its story folder) leave the feed too, instead of becoming new pages
    let removeFromFeed: string[] = []
    if (deletedSlotIds.length) {
      const doomed = await prisma.content.findMany({ where: { userId, slotId: { in: deletedSlotIds } }, select: { contentType: true, extraSlots: true } })
      removeFromFeed = doomed.flatMap((d) => Object.values(feedPlacement(d).extraSlots ?? {}))
      const tombstones = [...deletedSlotIds, ...removeFromFeed]
      const [res] = await prisma.$transaction([
        prisma.content.deleteMany({ where: { userId, slotId: { in: deletedSlotIds } } }),
        prisma.deletedFeedSlot.createMany({ data: tombstones.map((slotId) => ({ userId, slotId })), skipDuplicates: true }),
      ])
      deleted = res.count
    }

    // A page's extra boxes (e.g. its story folder when it's also a post) belong to that page: they never make
    // pages of their own, and deleting one in the feed only takes that placement off the page.
    const extraOwners = await extraSlotOwners(userId)
    const PLACEMENT_CATEGORY: Record<string, string> = { Post: "Post", Reel: "Reels", StoryFolder: "Story" }
    for (const slotId of deletedSlotIds) {
      const owner = extraOwners.get(slotId)
      if (!owner) continue
      const { [owner.type]: _gone, ...rest } = owner.extraSlots
      const page = await prisma.content.findFirst({ where: { id: owner.id, userId }, select: { categories: true } })
      if (page) {
        await prisma.content.update({
          where: { id: owner.id },
          data: { extraSlots: Object.keys(rest).length ? rest : Prisma.DbNull, categories: page.categories.filter((c) => c !== PLACEMENT_CATEGORY[owner.type]) },
        })
      }
      owner.extraSlots = rest
    }

    await prisma.content.deleteMany({ where: { userId, contentType: { startsWith: "Inspo" } } })

    // Only Posts-tab boxes belong in the planner: drop rows for drafts/stories that are in the feed
    const excluded = ids(request?.excludedSlotIds)
    // Posts moved back to Drafts leave the planner, whatever they're ticked (the box stays, as a draft)
    const drafted = ids(request?.draftedSlotIds).filter((id) => excluded.includes(id))
    if (drafted.length) deleted += (await prisma.content.deleteMany({ where: { userId, slotId: { in: drafted } } })).count
    // (A page ticked Post, Reels or Story is kept: its box goes back to the grid.)
    if (excluded.length) {
      await prisma.content.deleteMany({ where: { userId, slotId: { in: excluded }, NOT: { categories: { hasSome: ["Post", "Reels", "Story"] } } } })
    }
    // Planner pages without a box in the feed are fine (e.g. planned but no photo yet): they're left alone.

    const LOCATIONS = ["grid", "drafts", "story"] as const
    const tombstoned = new Set(
      (await prisma.deletedFeedSlot.findMany({ where: { userId, slotId: { in: slots.map((s) => String(s?.slotId)) } }, select: { slotId: true } })).map((t) => t.slotId),
    )
    const clean: FeedSlotSync[] = slots.slice(0, MAX_SYNC_SLOTS).flatMap((s) => {
      const slotId = cleanText(s?.slotId, 120)
      if (!slotId || tombstoned.has(slotId) || extraOwners.has(slotId) || s.location === "inspo" || String(s.contentType ?? "").startsWith("Inspo")) return []
      return [{
        slotId,
        contentType: cleanText(s.contentType, 20) ?? "Post",
        location: LOCATIONS.includes(s.location as any) ? s.location : "grid",
        title: cleanText(s.title) ?? "",
        mediaUrls: cleanMediaUrls(s.mediaUrls),
        parentSlotId: cleanText(s.parentSlotId, 120),
        isFolder: Boolean(s.isFolder),
        titleChanged: Boolean(s.titleChanged),
        isHiddenFromGrid: Boolean(s.isHiddenFromGrid),
      }]
    })
    if (clean.length === 0) return { created: 0, updated: 0, deleted, addToFeed: [], textForFeed: [], removeFromFeed }

    // Parents before children so sub-items can be linked in the same pass.
    clean.sort((a, b) => Number(Boolean(a.parentSlotId)) - Number(Boolean(b.parentSlotId)))

    const existing = await prisma.content.findMany({
      where: { userId, slotId: { in: clean.map((s) => s.slotId) } },
      include: { media: true },
    })
    const bySlot = new Map(existing.map((c) => [c.slotId!, c]))
    // Every record linked to the feed, to tell feed-made parent links from ones set by hand in the planner.
    const feedRecords = await prisma.content.findMany({
      where: { userId, slotId: { not: null } },
      select: { id: true, slotId: true, parentId: true },
    })
    const idBySlot = new Map(feedRecords.map((r) => [r.slotId!, r.id]))
    const feedRecordIds = new Set(feedRecords.map((r) => r.id))
    const topLevel = new Set(feedRecords.filter((r) => !r.parentId).map((r) => r.id))
    let created = 0
    let updated = 0
    const textForFeed: { slotId: string; title: string }[] = []
    const parentsWithChildren = new Set(
      (await prisma.content.findMany({ where: { userId, parentId: { not: null } }, select: { parentId: true } })).map((r) => r.parentId!),
    )

    // New boxes are created in bulk — parents first, so sub-items can point at them — instead of one
    // query per box, which timed out on large feeds.
    const fresh = clean.filter((s) => !bySlot.has(s.slotId))
    for (const pass of [fresh.filter((s) => !s.parentSlotId), fresh.filter((s) => s.parentSlotId)]) {
      for (let i = 0; i < pass.length; i += 200) {
        const chunk = pass.slice(i, i + 200)
        const rows = await prisma.content.createManyAndReturn({
          data: chunk.map((slot) => {
            const parentCandidate = slot.parentSlotId ? idBySlot.get(slot.parentSlotId) : undefined
            const category = categoryForFeedSlot(slot)
            return {
              userId,
              slotId: slot.slotId,
              contentType: slot.contentType,
              parentId: parentCandidate && topLevel.has(parentCandidate) ? parentCandidate : null,
              title: slot.title || defaultFeedTitle(slot),
              // A post or reel added to the feed (e.g. a draft moved in) starts as To Board, with or without photos
              status: slot.isFolder ? statusForFeedSlot(slot) : "To Board",
              categories: category ? [category] : [],
            }
          }),
          skipDuplicates: true,
          select: { id: true, slotId: true, parentId: true },
        })
        const bySlotId = new Map(chunk.map((s) => [s.slotId, s]))
        const media = rows.flatMap((r) => (bySlotId.get(r.slotId!)?.mediaUrls ?? []).map((url, position) => ({ contentId: r.id, url, position })))
        if (media.length) await prisma.contentMedia.createMany({ data: media })
        for (const r of rows) {
          idBySlot.set(r.slotId!, r.id)
          feedRecordIds.add(r.id)
          if (!r.parentId) topLevel.add(r.id)
        }
        created += rows.length
      }
    }

    // Existing boxes: only touch the ones that actually changed
    for (const slot of clean) {
      const current = bySlot.get(slot.slotId)
      if (!current) continue
      const parentCandidate = slot.parentSlotId ? idBySlot.get(slot.parentSlotId) : undefined
      const parentId = parentCandidate && topLevel.has(parentCandidate) ? parentCandidate : null

      const data: Prisma.ContentUncheckedUpdateInput = {}
      if (current.contentType !== slot.contentType) data.contentType = slot.contentType
      // The box's text and the planner title are always the same
      if (slot.title && current.title !== slot.title) data.title = slot.title
      else if (!slot.title && !DEFAULT_TITLE.test(current.title)) textForFeed.push({ slotId: slot.slotId, title: current.title })
      // The feed never changes a page's status: adding photos or moving a box leaves it where it was set
      // Follow folder moves in the feed, but keep parents assigned by hand to planner-only records.
      const parentIsFromFeed = !current.parentId || feedRecordIds.has(current.parentId)
      if (parentIsFromFeed && current.parentId !== parentId && current.id !== parentId && !(parentId && parentsWithChildren.has(current.id))) {
        data.parentId = parentId
      }
      // Hidden / shown in the feed (posts and reels; story folders always show)
      if (slot.contentType !== "StoryFolder" && current.hiddenFromFeed !== Boolean(slot.isHiddenFromGrid)) data.hiddenFromFeed = Boolean(slot.isHiddenFromGrid)

      const currentUrls = [...current.media].sort((a, b) => a.position - b.position).map((m) => m.url)
      const mediaChanged = currentUrls.join("\n") !== slot.mediaUrls.join("\n")
      if (!mediaChanged && !Object.keys(data).length) continue
      await prisma.$transaction([
        ...(mediaChanged
          ? [
              prisma.contentMedia.deleteMany({ where: { contentId: current.id } }),
              prisma.contentMedia.createMany({ data: slot.mediaUrls.map((url, position) => ({ contentId: current.id, url, position })) }),
            ]
          : []),
        ...(Object.keys(data).length ? [prisma.content.update({ where: { id: current.id }, data })] : []),
      ])
      updated++
    }

    const addToFeed: FeedBox[] = []

    return { created, updated, deleted, addToFeed, textForFeed, removeFromFeed }
  })
}
