import { describe, expect, it } from "vitest"
import { draftLabelWeights, pickRandomDrafts } from "./feedDraftsData"
import { newestFirst, stampAdded } from "./addedAt"

describe("Add 3 random drafts", () => {
  const drafts = Array.from({ length: 20 }, (_, i) => ({ id: `d${i}`, text: ["Filler", "Full-Body", "Half-Body", "Selfie"][i % 4] }))
  it("picks 3 different drafts", () => {
    for (let n = 0; n < 200; n++) {
      const picked = pickRandomDrafts(drafts, [])
      expect(picked).toHaveLength(3)
      expect(new Set(picked.map((p) => p.id)).size).toBe(3)
    }
    expect(pickRandomDrafts(drafts.slice(0, 2), [])).toHaveLength(2)
  })
  it("leans toward the labels used most on the Posts grid", () => {
    const before = draftLabelWeights([])
    const after = draftLabelWeights(Array.from({ length: 40 }, () => ({ text: "Selfie" })))
    expect(after.Selfie - before.Selfie).toBe(40)
    expect(after.Filler).toBe(before.Filler)
  })
})

describe("Boards show the most recently added first", () => {
  it("stamps photos put in (or moved into) a board, not ones left where they were", () => {
    const prev = [{ id: "a", folderId: "b1" }, { id: "m", folderId: "b1" }]
    const next = [{ id: "a", folderId: "b1" }, { id: "m", folderId: "b2" }, { id: "n", folderId: "b2" }]
    const out = stampAdded(prev, next, 1000)
    expect(out.map((i) => (i as { addedAt?: number }).addedAt)).toEqual([undefined, 1000, 1000])
  })
  it("sorts newest first, older unstamped ones after in their own order", () => {
    const list = [{ id: "old1" }, { id: "new", addedAt: 5 }, { id: "old2" }, { id: "newer", addedAt: 9 }]
    expect(newestFirst(list).map((i) => i.id)).toEqual(["newer", "new", "old1", "old2"])
  })
})
