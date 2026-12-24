// Facebook check-ins and tagged people: "Karla is with Ana and Bea in Boracay."

/** Names from a typed list ("Ana, Bea and Cy" or one per line), trimmed and without repeats */
export function parseTags(text: string): string[] {
  return cleanTags(text.split(/,|\n|\s+and\s+|\s*&\s*/i))
}

export function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of value) {
    const name = String(raw ?? "").trim().replace(/^@/, "").trim().slice(0, 80)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
    if (out.length >= 50) break
  }
  return out
}

export type HeadlinePart = { text: string; bold?: boolean; others?: string[] }

/** What follows the name: " is with ", "Ana", " and ", "2 others", " in ", "Boracay", "." */
export function facebookHeadline(withPeople: string[], location: string | null | undefined): HeadlinePart[] {
  const parts: HeadlinePart[] = []
  const people = cleanTags(withPeople)
  const place = (location ?? "").trim()
  if (!people.length && !place) return parts
  parts.push({ text: " is " })
  if (people.length) {
    parts.push({ text: "with " }, { text: people[0], bold: true })
    if (people.length === 2) parts.push({ text: " and " }, { text: people[1], bold: true })
    if (people.length > 2) parts.push({ text: " and " }, { text: `${people.length - 1} others`, bold: true, others: people.slice(1) })
    if (place) parts.push({ text: " " })
  }
  if (place) {
    const m = place.match(/^(at|in)\s+(.+)$/i)
    parts.push({ text: m ? `${m[1].toLowerCase()} ` : "in " }, { text: m ? m[2] : place, bold: true })
  }
  parts.push({ text: "." })
  return parts
}

export const headlineText = (parts: HeadlinePart[]) => parts.map((p) => p.text).join("")
