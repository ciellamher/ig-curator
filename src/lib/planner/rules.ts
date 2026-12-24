// Automatic scheduling rules, applied identically in the browser (instant UI) and on the server.

import { addDaysISO, datePart } from "./dates"
import type { ContentDTO, ContentPatch } from "./types"
import { hasSeparatePostTimes, postFromTimes, postKindsOf, postTimeFor, shiftPostTimes, type PostTimes } from "./postTimes"

/** Story-only content is edited 3 days before it goes up; anything that is also a post or reel, a week before. */
export const STORY_EDIT_LEAD_DAYS = 3
export const POST_EDIT_LEAD_DAYS = 7

export function editLeadDays(categories: string[]): number {
  const storyOnly = categories.includes("Story") && !categories.includes("Post") && !categories.includes("Reels")
  return storyOnly ? STORY_EDIT_LEAD_DAYS : POST_EDIT_LEAD_DAYS
}

/** Edit date implied by a Post Now date. */
export function autoEditDate(postStart: string | null, categories: string[]): string | null {
  return postStart ? addDaysISO(datePart(postStart), -editLeadDays(categories)) : null
}

/**
 * Adds the automatic changes a patch implies:
 * - separate post times keep Post Now at the earliest of them;
 * - removing Post Now removes Edit Date too;
 * - setting Post Now (or changing categories) moves Edit Date to 3 days (Story) / 1 week (Post, Reels) before it;
 * - an item waiting in "To Schedule" moves to "To Edit" once it has a post date;
 * - an item in "To Edit" with neither an edit date nor a post date goes back to "To Schedule".
 */
export function withScheduleRules(
  item: Pick<ContentDTO, "status" | "categories" | "post" | "edit" | "edited"> & { postTimes?: PostTimes | null },
  patch: ContentPatch,
): ContentPatch {
  const next: ContentPatch = { ...patch }
  const categories = patch.categories ?? item.categories

  // Separate post times (Post + Story, Reels + Story…): Post Now is the earliest of them, and moving or clearing
  // Post Now itself moves or clears them all
  if (patch.postTimes && !("post" in patch)) {
    next.post = postFromTimes(categories, patch.postTimes)
  } else if ("post" in patch && !("postTimes" in patch) && item.postTimes) {
    next.postTimes = hasSeparatePostTimes(categories) ? shiftPostTimes(item, patch.post ?? { start: null, end: null }) : null
  } else if ("categories" in patch && !("post" in patch) && !("postTimes" in patch) && item.postTimes) {
    // Only the kinds still ticked keep a time (an unticked one's old time would come back if it's ticked again);
    // with fewer than two left there's nothing separate to keep
    const times = Object.fromEntries(postKindsOf(categories).map((k) => [k, postTimeFor(item, k)]))
    const earliest = postFromTimes(categories, times)
    next.postTimes = hasSeparatePostTimes(categories) ? times : null
    if (earliest.start !== item.post.start || earliest.end !== item.post.end) next.post = earliest
  }
  const post = next.post ?? item.post

  if (("post" in next || "categories" in patch) && post.start && !("edit" in patch)) {
    const edit = autoEditDate(post.start, categories)
    if (edit !== item.edit.start || item.edit.end) next.edit = { start: edit, end: null }
  }
  // Removing the post date removes the edit date that was counted back from it
  if ("post" in next && !post.start && item.post.start && !("edit" in patch) && (item.edit.start || item.edit.end)) {
    next.edit = { start: null, end: null }
  }

  const edit = next.edit ?? item.edit
  let status = next.status ?? patch.status ?? item.status
  let edited = next.edited ?? patch.edited ?? item.edited

  // If user explicitly checked Edited
  if (patch.edited === true && !("status" in patch)) {
    next.status = "Ready to Post"
    status = "Ready to Post"
  }
  
  // Turning Edited off: it needs editing again
  if (patch.edited === false && item.edited && !("status" in patch)) {
    next.status = "To Edit"
    status = "To Edit"
  }

  // If user explicitly changed status to Ready to Post
  if (patch.status === "Ready to Post" && !("edited" in patch)) {
    next.edited = true
    edited = true
  }

  // "To Schedule" → "To Edit" once it has a date to post; "To Edit" with no edit and no post date → "To Schedule"
  const postNow = next.post ?? post
  if (!("status" in next) && !("status" in patch)) {
    if (status === "To Schedule" && postNow.start) next.status = "To Edit"
    else if (status === "To Edit" && !edit.start && !postNow.start) next.status = "To Schedule"
  }

  return next
}
