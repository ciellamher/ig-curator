import { describe, expect, it } from "vitest"
import { draftLabelWeights, randomDraftRow } from "./feedDraftsData"
import { newestFirst, stampAdded } from "./addedAt"

describe("Random draft row", () => {
  it("adds 3 random boxes, every label possible", () => {
    const seen = new Set<string>()
    for (let n = 0; n < 500; n++) {
      const row = randomDraftRow([])
      expect(row).toHaveLength(3)
      row.forEach((b) => seen.add(b.text))
    }
    expect([...seen].sort()).toEqual(["Filler", "Full-Body", "Half-Body", "Selfie"])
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
