/**
 * Which product card an arrow key lands on.
 *
 * Worked out from where the cards ARE on the screen, not from a column count:
 * the till's grid fits as many across as the window allows, and a row can hold
 * greyed-out cards that must be stepped over.
 *
 * Pure. A copy lives in the desktop's `src/lib/product-arrows.ts` — keep the
 * two in step (tests are there: `src/test/product-arrows.test.ts`).
 */

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export interface Box { left: number; top: number; width: number }

export const isArrowKey = (key: string): key is ArrowKey =>
  key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight";

/** Cards of one row share a top; allow a pixel for fractional layouts. */
const sameRow = (a: Box, b: Box) => Math.abs(a.top - b.top) <= 2;

/**
 * The index to move to from `from` (-1 = nothing highlighted yet).
 * -1 back = nowhere: Up from the first row, which returns to the search box.
 * `null` = this key does nothing here (Left/Right in a one-column list).
 * `boxes` are in reading order; `rtl` flips Left and Right.
 */
export function nextProduct(boxes: Box[], from: number, key: ArrowKey, rtl = false): number | null {
  if (boxes.length === 0) return null;
  const vertical = key === "ArrowUp" || key === "ArrowDown";
  if (from < 0 || from >= boxes.length) return key === "ArrowUp" ? null : 0;

  if (!vertical) {
    const oneColumn = boxes.every((b) => Math.abs(b.left - boxes[0].left) <= 2);
    if (oneColumn && boxes.length > 1) return null;
    // Past the end of a row it carries on to the next one, like reading.
    const step = (key === "ArrowRight") !== rtl ? 1 : -1;
    return Math.min(boxes.length - 1, Math.max(0, from + step));
  }

  const step = key === "ArrowDown" ? 1 : -1;
  const here = boxes[from];
  let i = from + step;
  while (i >= 0 && i < boxes.length && sameRow(boxes[i], here)) i += step;
  if (i < 0) return -1;
  if (i >= boxes.length) return from;
  // The nearest card across, in the row just reached.
  const row = boxes[i];
  const middle = here.left + here.width / 2;
  const off = (b: Box) => Math.abs(b.left + b.width / 2 - middle);
  let best = i;
  for (; i >= 0 && i < boxes.length && sameRow(boxes[i], row); i += step) {
    if (off(boxes[i]) < off(boxes[best])) best = i;
  }
  return best;
}
