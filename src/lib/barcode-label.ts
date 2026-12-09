// COPIED verbatim to the desktop (src/lib/barcode-label.ts) — keep in step.

/**
 * Barcode sticker sizes and the print page for them.
 *
 * Label rolls come in many sizes, and a page that doesn't match the roll is
 * what makes a sticker print across the gap between two labels — every label
 * after the first lands a little further off. So the size is chosen (and
 * remembered on this computer), never assumed.
 */

export interface LabelSize {
  /** Across the roll, in mm. */
  width: number;
  /** Along the roll (one label's length, gap not included), in mm. */
  height: number;
}

export const LABEL_PRESETS: LabelSize[] = [
  { width: 50, height: 30 },
  { width: 50, height: 25 },
  { width: 40, height: 30 },
  { width: 40, height: 25 },
  { width: 40, height: 20 },
  { width: 38, height: 25 },
  { width: 35, height: 25 },
  { width: 30, height: 20 },
  { width: 60, height: 40 },
  { width: 70, height: 50 },
  { width: 100, height: 50 },
];

export const DEFAULT_LABEL: LabelSize = { width: 50, height: 30 };
export const LABEL_STORAGE_KEY = "ucu.labelSize";

/** One print job's ceiling — a typo of 5000 copies shouldn't empty the roll. */
export const MAX_STICKERS = 500;

const MIN = 15;
const MAX = 150;

export const labelKey = (s: LabelSize) => `${s.width}x${s.height}`;

/** A usable size, or null — anything outside 15–150 mm is a typo. */
export function cleanLabelSize(raw: unknown): LabelSize | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const w = Math.round(Number(r.width) * 10) / 10;
  const h = Math.round(Number(r.height) * 10) / 10;
  if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
  if (w < MIN || w > MAX || h < MIN || h > MAX) return null;
  return { width: w, height: h };
}

export function readLabelSize(): LabelSize {
  try {
    const raw = localStorage.getItem(LABEL_STORAGE_KEY);
    return (raw && cleanLabelSize(JSON.parse(raw))) || DEFAULT_LABEL;
  } catch {
    return DEFAULT_LABEL;
  }
}

export function storeLabelSize(s: LabelSize) {
  try { localStorage.setItem(LABEL_STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export const LABEL_ROTATE_KEY = "ucu.labelRotate";
export const LABEL_TEXT_KEY = "ucu.labelText";

/**
 * How big the words on the sticker print. The name, the cut-through price,
 * the % off and the price all share ONE size, so the name reads as clearly as
 * the price; the barcode takes whatever height is left.
 */
export type LabelTextSize = "small" | "medium" | "large" | "xlarge";

export const LABEL_TEXT_SIZES: { value: LabelTextSize; label: string }[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
  { value: "xlarge", label: "Extra large" },
];

const TEXT_SCALE: Record<LabelTextSize, number> = { small: 0.8, medium: 1, large: 1.25, xlarge: 1.5 };

export const cleanTextSize = (raw: unknown): LabelTextSize =>
  raw === "small" || raw === "large" || raw === "xlarge" ? raw : "medium";

/** The text size in points for a label of this height (medium = the old price size). */
export function labelTextPt(size: LabelSize, text: LabelTextSize): number {
  const base = size.height < 25 ? 9 : 11;
  return Math.round(base * TEXT_SCALE[text] * 10) / 10;
}

/**
 * The PAGE the printer is sent. Normally the label itself; rotated, it is the
 * label turned on its side (height × width) with the sticker drawn at 90°.
 * Many label-printer drivers describe the roll as a portrait page, and Chrome
 * then turns a landscape page sideways to fit — the barcode comes out running
 * along the roll, across two labels. Rotating lets the shop correct that from
 * the app whatever the driver says.
 */
export function labelPageSize(size: LabelSize, rotate: boolean): LabelSize {
  return rotate ? { width: size.height, height: size.width } : size;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * One page per sticker, the page exactly the label.
 *
 * - Each sticker is a hair (1px) shorter than its page: at 96dpi a mm is not a
 *   whole number of pixels, and a box that rounds up by a fraction spills onto
 *   a new page — the printer then feeds an extra label and every sticker after
 *   it straddles the gap.
 * - No break after the LAST sticker, or the printer feeds one blank label.
 * - The barcode keeps its shape (object-fit: contain) — stretched bars don't scan.
 */
export interface LabelPrintItem {
  imageUrl: string;
  /** How many stickers of this barcode; 0 skips it. */
  copies: number;
  /** Printed above the barcode when given (product / variant name). */
  caption?: string | null;
  /** Printed under the barcode when given, already formatted ("Rs 1,250"). */
  price?: string | null;
  /** The normal price, printed cut through before `price` (lib/discount). */
  original?: string | null;
  /** "50% OFF", printed as a black tag after the price. */
  off?: string | null;
}

/**
 * Several barcodes in one job — a product's variants each print their own
 * code (Small, Medium, Large), in the order given.
 */
export function buildLabelPrintHtml(opts: {
  items: LabelPrintItem[];
  size: LabelSize;
  /** Draw the sticker at 90° on a page turned on its side (see labelPageSize). */
  rotate?: boolean;
  /** One size for every line of text (default medium). */
  text?: LabelTextSize;
  /** Draw only, don't open the print window (the dialog's preview). */
  preview?: boolean;
}): string {
  const { width: w, height: h } = opts.size;
  const pt = labelTextPt(opts.size, opts.text ?? "medium");
  const page = labelPageSize(opts.size, !!opts.rotate);
  let left = MAX_STICKERS;
  const stickers = opts.items.map((it) => {
    const copies = Math.max(0, Math.min(left, Math.floor(it.copies) || 0));
    left -= copies;
    const caption = it.caption?.trim() ? `<div class="cap">${esc(it.caption.trim())}</div>` : "";
    // A discount takes its own line above the price — on one line the % off
    // runs off a 50 mm label.
    const was = it.original?.trim()
      ? `<div class="was-row"><s class="was">${esc(it.original.trim())}</s>${it.off?.trim() ? ` <span class="off">${esc(it.off.trim())}</span>` : ""}</div>`
      : "";
    const price = it.price?.trim() ? `${was}<div class="price">${esc(it.price.trim())}</div>` : "";
    const one = `<div class="sticker"><div class="face">${caption}<div class="code"><img src="${it.imageUrl}" alt="barcode" /></div>${price}</div></div>`;
    return Array.from({ length: copies }, () => one).join("");
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Barcode</title>
<style>
  @page { size: ${page.width}mm ${page.height}mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${page.width}mm; background: #fff; }
  body { font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sticker {
    position: relative; width: ${page.width}mm; height: calc(${page.height}mm - 1px);
    overflow: hidden; break-after: page; page-break-after: always;
  }
  .face {
    position: absolute; top: 50%; left: 50%; width: ${w}mm; height: ${h}mm; padding: 1.5mm 2mm;
    transform: translate(-50%, -50%)${opts.rotate ? " rotate(90deg)" : ""};
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .sticker:last-child { break-after: auto; page-break-after: auto; }
  .cap, .was-row, .price {
    width: 100%; text-align: center; font-size: ${pt}pt; line-height: 1.25; color: #000; overflow: hidden; flex: none;
  }
  .cap { font-weight: 700; white-space: nowrap; margin-bottom: 0.5mm; }
  .was-row { font-weight: 700; white-space: nowrap; margin-top: 0.4mm; }
  .was-row .off { background: #000; color: #fff; padding: 0 0.6mm; border-radius: 0.4mm; }
  .price { font-weight: 800; white-space: nowrap; margin-top: 0.5mm; }
  .code { flex: 1 1 0; min-height: ${Math.round(h * 0.38 * 10) / 10}mm; width: 100%; display: flex; align-items: center; justify-content: center; }
  .code img { width: 100%; height: 100%; object-fit: contain; display: block; image-rendering: pixelated; }
</style></head><body>${stickers}
<script>
  (function () {
    // Text that doesn't fit shrinks rather than running off the label or
    // squeezing the barcode below what a scanner can read: first to the width,
    // then the whole face to its height. Never below 5pt.
    function fit() {
      Array.prototype.forEach.call(document.querySelectorAll(".face"), function (face) {
        var lines = face.querySelectorAll(".cap, .was-row, .price");
        var pt = ${pt};
        function shrinkToWidth(el) {
          var p = pt;
          while (el.scrollWidth > el.clientWidth + 0.5 && p > 5) { p -= 0.5; el.style.fontSize = p + "pt"; }
          return p;
        }
        // The name fits on its own, so a long name doesn't shrink the price.
        var cap = face.querySelector(".cap");
        if (cap) shrinkToWidth(cap);
        // The cut-through price and the price stay ONE size, whichever is tighter.
        var money = face.querySelectorAll(".was-row, .price");
        var fitPt = pt;
        Array.prototype.forEach.call(money, function (el) { fitPt = Math.min(fitPt, shrinkToWidth(el)); });
        Array.prototype.forEach.call(money, function (el) { el.style.fontSize = fitPt + "pt"; });
        function over() {
          var cs = getComputedStyle(face);
          var room = face.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
          var used = 0;
          Array.prototype.forEach.call(face.children, function (c) {
            var k = getComputedStyle(c);
            used += c.offsetHeight + parseFloat(k.marginTop) + parseFloat(k.marginBottom);
          });
          return used > room + 0.5;
        }
        var guard = 40;
        while (over() && guard-- > 0) {
          var shrunk = false;
          Array.prototype.forEach.call(lines, function (el) {
            var p = parseFloat(el.style.fontSize || pt + "pt");
            if (p > 5) { el.style.fontSize = (p - 0.5) + "pt"; shrunk = true; }
          });
          if (!shrunk) break;
        }
      });
    }
    var imgs = Array.prototype.slice.call(document.images);
    var left = imgs.filter(function (i) { return !i.complete; }).length;
    function go() { fit();${opts.preview ? "" : " window.print();"} }
    if (!left) return go();
    imgs.forEach(function (i) { if (!i.complete) i.onload = i.onerror = function () { if (--left === 0) go(); }; });
  })();
</script>
</body></html>`;
}
