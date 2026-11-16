import { describe, expect, it } from "vitest";
import { applyArrangement, photoKey, swapItems } from "./visionBoardOrder";

describe("applyArrangement", () => {
  it("keeps the board order when nothing was arranged", () => {
    expect(applyArrangement(["a", "b", "c"], null)).toEqual({ urls: ["a", "b", "c"], hidden: new Set() });
  });

  it("uses the remembered order and puts new photos at the end", () => {
    const r = applyArrangement(["a", "b", "c", "d"], { order: ["c", "a", "b"], hidden: [] });
    expect(r.urls).toEqual(["c", "a", "b", "d"]);
  });

  it("drops photos that are no longer on the board", () => {
    expect(applyArrangement(["a", "c"], { order: ["c", "gone", "a"], hidden: ["gone"] })).toEqual({ urls: ["c", "a"], hidden: new Set() });
  });

  it("marks left-out photos by their new position", () => {
    const r = applyArrangement(["a", "b", "c"], { order: ["b", "c", "a"], hidden: ["a"] });
    expect(r.urls).toEqual(["b", "c", "a"]);
    expect([...r.hidden]).toEqual([2]);
  });

  it("keeps duplicate photos as separate places", () => {
    expect(applyArrangement(["a", "b", "a"], { order: ["a", "a", "b"], hidden: [] }).urls).toEqual(["a", "a", "b"]);
  });

  it("matches long data URLs by their short key", () => {
    const big = `data:image/png;base64,${"x".repeat(5000)}`;
    expect(photoKey(big).length).toBeLessThan(200);
    expect(applyArrangement(["a", big], { order: [photoKey(big), "a"], hidden: [] }).urls).toEqual([big, "a"]);
  });
});

describe("swapItems", () => {
  it("trades two items' places, leaving the rest where they are", () => {
    expect(swapItems(["a", "b", "c", "d"], 0, 2)).toEqual(["c", "b", "a", "d"]);
    expect(swapItems(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "c", "b"]);
  });

  it("ignores swaps with itself or an invalid place", () => {
    const list = ["a", "b"];
    expect(swapItems(list, 1, 1)).toBe(list);
    expect(swapItems(list, 0, 5)).toBe(list);
  });
});
