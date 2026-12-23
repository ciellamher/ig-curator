// Facebook's photo layouts for a post, by how many photos it has, with the size to make each photo so Facebook
// shows it uncropped. Multi-photo sizes follow the common 1920 px guide; single photos use Facebook's feed sizes.

export type FacebookTile = {
  /** Width:height */
  ratio: [number, number]
  /** Pixels to export the photo at */
  size: [number, number]
  /** Grid placement */
  col?: number
  row?: number
  /** Fills its rows (a tall photo beside a column of squares) instead of keeping its own shape */
  fill?: boolean
}

export type FacebookLayout = {
  id: string
  /** Photos it's for (5 = five or more) */
  count: number
  label: string
  /** CSS grid columns */
  columns: string
  tiles: FacebookTile[]
}

const SQUARE: FacebookTile = { ratio: [1, 1], size: [1920, 1920] }

export const FACEBOOK_LAYOUTS: FacebookLayout[] = [
  { id: "1-square", count: 1, label: "Square", columns: "1fr", tiles: [{ ratio: [1, 1], size: [1080, 1080] }] },
  { id: "1-portrait", count: 1, label: "Portrait", columns: "1fr", tiles: [{ ratio: [4, 5], size: [1080, 1350] }] },
  { id: "1-landscape", count: 1, label: "Landscape", columns: "1fr", tiles: [{ ratio: [16, 9], size: [1920, 1080] }] },

  { id: "2-squares", count: 2, label: "Side by side", columns: "1fr 1fr", tiles: [SQUARE, SQUARE] },
  { id: "2-tall", count: 2, label: "Tall side by side", columns: "1fr 1fr", tiles: [{ ratio: [1, 2], size: [960, 1920] }, { ratio: [1, 2], size: [960, 1920] }] },
  { id: "2-stacked", count: 2, label: "Stacked", columns: "1fr", tiles: [{ ratio: [2, 1], size: [1920, 960] }, { ratio: [2, 1], size: [1920, 960] }] },

  { id: "3-horizontal", count: 3, label: "Horizontal", columns: "1fr 1fr", tiles: [{ ratio: [2, 1], size: [1920, 960], col: 2 }, SQUARE, SQUARE] },
  { id: "3-vertical", count: 3, label: "Vertical", columns: "1fr 1fr", tiles: [{ ratio: [1, 2], size: [960, 1920], row: 2, fill: true }, SQUARE, SQUARE] },

  { id: "4-horizontal", count: 4, label: "Horizontal", columns: "1fr 1fr 1fr", tiles: [{ ratio: [3, 2], size: [1920, 1280], col: 3 }, SQUARE, SQUARE, SQUARE] },
  { id: "4-vertical", count: 4, label: "Vertical", columns: "2fr 1fr", tiles: [{ ratio: [2, 3], size: [1280, 1920], row: 3, fill: true }, SQUARE, SQUARE, SQUARE] },
  { id: "4-grid", count: 4, label: "Grid", columns: "1fr 1fr", tiles: [SQUARE, SQUARE, SQUARE, SQUARE] },

  {
    id: "5-grid",
    count: 5,
    label: "2 over 3",
    columns: "repeat(6, 1fr)",
    tiles: [{ ...SQUARE, col: 3 }, { ...SQUARE, col: 3 }, { ...SQUARE, col: 2 }, { ...SQUARE, col: 2 }, { ...SQUARE, col: 2 }],
  },
]

/** The layouts that fit a number of photos (five or more share one) */
export function facebookLayoutsFor(photos: number): FacebookLayout[] {
  if (photos <= 0) return []
  const n = Math.min(photos, 5)
  return FACEBOOK_LAYOUTS.filter((l) => l.count === n)
}

/** The layout a post uses: the one picked (whatever its photo count), else the first that fits its photos */
export function facebookLayoutFor(photos: number, chosen: string | null | undefined): FacebookLayout | null {
  return FACEBOOK_LAYOUTS.find((l) => l.id === chosen) ?? facebookLayoutsFor(photos)[0] ?? null
}

/**
 * How a post's photos fit a layout: how many more it needs, or how many to leave out. Five or more fit the 5-photo
 * layout (the rest show behind +N).
 */
export function photoFit(layout: FacebookLayout, photos: number): { missing: number; extra: number } {
  const missing = Math.max(0, layout.count - photos)
  const extra = layout.count === 5 ? 0 : Math.max(0, photos - layout.count)
  return { missing, extra }
}

const plural = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`

/** "Needs 1 more photo" / "Leave out 2 photos" / null when it fits */
export function photoFitMessage(layout: FacebookLayout, photos: number): string | null {
  const { missing, extra } = photoFit(layout, photos)
  if (missing) return `Needs ${missing} more ${missing === 1 ? "photo" : "photos"} (this layout has ${layout.count}, the page has ${photos})`
  if (extra) return `Leave out ${plural(extra)}: Facebook only uses this layout with exactly ${plural(layout.count)} (the page has ${photos})`
  return null
}

export const isFacebookLayoutId = (id: string) => FACEBOOK_LAYOUTS.some((l) => l.id === id)

export const ratioLabel = ([w, h]: [number, number]) => `${w}:${h}`
export const sizeLabel = ([w, h]: [number, number]) => `${w} × ${h} px`
