/**
 * The page for a slip on an 80mm roll, in microns: 80mm wide and as long as the
 * slip, plus a little so the last line isn't cut by rounding. ⚠️ Never shorter
 * than it is wide, or the driver takes it for a landscape page and turns it.
 */
export function rollPage(heightPx: number): { width: number; height: number } {
  const mm = (heightPx * 25.4) / 96 + 4
  return { width: 80_000, height: Math.max(82_000, Math.ceil(mm * 1000)) }
}
