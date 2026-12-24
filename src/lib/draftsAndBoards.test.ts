import { describe, expect, it } from "vitest"
import { draftRowWeights, randomDraftRow, USUAL_ROW } from "./feedDraftsData"
import { newestFirst, stampAdded } from "./addedAt"

describe("Random draft row", () => {
  it("adds 3 boxes, mostly Filler · Full-Body · Filler", () => {
    const counts = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()]
    for (let n = 0; n < 2000; n++) {
      const row = randomDraftRow([])
      expect(row).toHaveLength(3)
      row.forEach((b, i) => counts[i].set(b.text, (counts[i].get(b.text) ?? 0) + 1))
    }
    counts.forEach((c, i) => expect((c.get(USUAL_ROW[i]) ?? 0) / 2000).toBeGreaterThan(0.65))
  })
  it("leans toward how the Posts grid is laid out", () => {
    const grid = Array.from({ length: 30 }, (_, i) => ({ text: i % 3 === 1 ? "Half-Body" : "Filler" }))
    const w = draftRowWeights(grid)
    expect(w[1]["Half-Body"]).toBeGreaterThan(w[1]["Selfie"])
    expect(w[0].Filler).toBeGreaterThan(w[0]["Full-Body"])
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
