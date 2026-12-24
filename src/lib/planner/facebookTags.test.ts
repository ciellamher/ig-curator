import { describe, expect, it } from "vitest"
import { facebookHeadline, headlineText, parseTags } from "./facebookTags"

describe("Facebook check-ins and tags", () => {
  it("reads names from a typed list", () => {
    expect(parseTags("Ana, @Bea and Cy\nana")).toEqual(["Ana", "Bea", "Cy"])
  })
  it("words the headline like Facebook", () => {
    expect(headlineText(facebookHeadline([], "Boracay"))).toBe(" is in Boracay.")
    expect(headlineText(facebookHeadline([], "at Starbucks"))).toBe(" is at Starbucks.")
    expect(headlineText(facebookHeadline(["Ana"], null))).toBe(" is with Ana.")
    expect(headlineText(facebookHeadline(["Ana", "Bea"], "Boracay"))).toBe(" is with Ana and Bea in Boracay.")
    expect(headlineText(facebookHeadline(["Ana", "Bea", "Cy"], ""))).toBe(" is with Ana and 2 others.")
    expect(facebookHeadline([], " ")).toEqual([])
  })
})
