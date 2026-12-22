// Labels over the pins: when they would cover each other (map zoomed out), only the first
// ones stay (the screen passes the points by priority, e.g. the nearest first) and the
// others hide until there is room (zooming in). A label never covers a pin nor goes past the
// map's edge. Pins are never hidden.

export type Box = { left: number; top: number; right: number; bottom: number }

/** Room left between two labels, in pixels */
const GAP = 4
/** Distance between a label and its pin (same as .k-map-label in index.css) */
export const LABEL_OFFSET = 4

const overlaps = (a: Box, b: Box, gap = GAP) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap

const inside = (box: Box, area: Box) =>
  box.left >= area.left && box.right <= area.right && box.top >= area.top && box.bottom <= area.bottom

export type LabelPlace = 'above' | 'below' | null

/**
 * Where to show each label, in priority order: above its pin or, when that doesn't fit, below it.
 * A place fits when it's inside `area` (the map), doesn't cover any pin (`pins`, always visible)
 * and doesn't touch a label already shown. `boxes` are the labels above their pins; `pins[i]` is
 * the pin of label i (the box below is measured from it). null = hidden for now.
 */
export function placeLabels(boxes: Box[], pins: Box[], area?: Box): LabelPlace[] {
  const shown: Box[] = []
  const fits = (box: Box) =>
    (!area || inside(box, area)) &&
    // Pins: no extra room (a label sits 4 px from its own pin)
    !pins.some((pin) => overlaps(box, pin, 0)) &&
    !shown.some((other) => overlaps(box, other))

  return boxes.map((above, i) => {
    const pin = pins[i]!
    const height = above.bottom - above.top
    const below = { left: above.left, right: above.right, top: pin.bottom + LABEL_OFFSET, bottom: pin.bottom + LABEL_OFFSET + height }
    for (const [place, box] of [['above', above], ['below', below]] as const) {
      if (fits(box)) {
        shown.push(box)
        return place
      }
    }
    return null
  })
}
