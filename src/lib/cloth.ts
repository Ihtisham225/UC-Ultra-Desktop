/**
 * Cloth shops: one stock of cloth, sold two ways.
 *
 * - The WHOLESALE till sells metres at a price per metre, and writes beside
 *   them how many taan (rolls) they came in and how they were measured
 *   ("14×20" = 14 taan of 20 metres).
 * - The RETAIL till sells suits at a price per suit. Only the suit price is
 *   shown; the metres in it are what leaves stock.
 *
 * The till a bill was made at IS its order type (lib/order-types), so the Sales
 * filter, badges and receipts know it without anything of their own.
 *
 * ⚠️ `sale_items.quantity` is ALWAYS metres and `unit_price` a price per metre,
 * whichever till sold them — a suit is a sale unit (`unit_label` "Suit",
 * `unit_factor` its metres; lib/sale-units). `pieces` and `detail` are only
 * printed: stock and money never read them.
 *
 * Pure and COPIED verbatim to the desktop (pinned by its src/test/cloth.test.ts).
 */

import { RETAIL_TILL, tillOrderTypes, WHOLESALE_TILL } from "./order-types";

type ShopLike = { store_type?: string | null; cloth_settings?: unknown } | null | undefined;

export const isCloth = (shop: ShopLike): boolean => shop?.store_type === "cloth";

export interface ClothSettings {
  /** What the shop calls a roll: "Taan", "Than", "Roll". */
  piece_label: string;
  /** What the retail till sells: "Suit", "Jora", "Piece". */
  suit_label: string;
  /** Metres in one suit, for a product that doesn't say its own. */
  suit_meters: number;
  /** The till the POS opens on. */
  start_till: "wholesale" | "retail";
  /** Wholesale till: a box for how the taan were measured (14x20). */
  ask_detail: boolean;
  /** Retail till: show, and let the counter change, the metres in a suit. */
  show_suit_meters: boolean;
  /** Print the taan on bills. */
  print_pieces: boolean;
  /** Print the detail on bills. */
  print_detail: boolean;
  /** Purchase form: boxes for taan and detail on each line. */
  purchase_pieces: boolean;
  /** How a NEW product's suit price starts: typed by hand, or worked out. */
  suit_pricing: SuitPricing;
  /** Added to the wholesale metre price before it is multiplied by the metres. */
  suit_percent: number;
  /** Metres in a suit for a whole category (cotton 4.5), by category id. */
  category_meters: Record<string, number>;
}

/**
 * manual = the suit price is typed. auto = it is always
 * wholesale metre price + % × metres in the suit, worked out when it is read,
 * so a new %, metre price or category length reaches every such product.
 */
export type SuitPricing = "manual" | "auto";

export const DEFAULT_CLOTH_SETTINGS: ClothSettings = {
  piece_label: "Taan", suit_label: "Suit", suit_meters: 4, start_till: "retail",
  ask_detail: true, show_suit_meters: true, print_pieces: true, print_detail: true, purchase_pieces: true,
  suit_pricing: "manual", suit_percent: 0, category_meters: {},
};

const MAX_PERCENT = 1000;
/** A % as saved: 0 to 1000, two places. Null when it isn't one. */
function percentOf(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(MAX_PERCENT, round2(n)) : null;
}

function categoryMetersOf(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>).slice(0, 1000)) {
    const n = Number(v);
    if (id.length <= 40 && Number.isFinite(n) && n > 0) out[id] = Math.min(100, round2(n));
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Whatever was stored (or sent), as a whole set. */
export function clothSettingsOf(raw: unknown): ClothSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_CLOTH_SETTINGS;
  const word = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 20) : fallback);
  const on = (k: keyof ClothSettings) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (d[k] as boolean));
  const m = Number(o.suit_meters);
  return {
    piece_label: word(o.piece_label, d.piece_label),
    suit_label: word(o.suit_label, d.suit_label),
    suit_meters: Number.isFinite(m) && m > 0 ? Math.min(100, round2(m)) : d.suit_meters,
    start_till: o.start_till === "wholesale" ? "wholesale" : "retail",
    ask_detail: on("ask_detail"),
    show_suit_meters: on("show_suit_meters"),
    print_pieces: on("print_pieces"),
    print_detail: on("print_detail"),
    purchase_pieces: on("purchase_pieces"),
    suit_pricing: o.suit_pricing === "auto" ? "auto" : "manual",
    suit_percent: percentOf(o.suit_percent) ?? 0,
    category_meters: categoryMetersOf(o.category_meters),
  };
}

/** How a till sells: which boxes a line gets. Null = an ordinary line. */
export type ClothKind = "wholesale" | "retail";

/**
 * The kind of line a product gets at a till. Only what is measured in metres
 * (or has no unit written) is sold by the taan and the suit; a cloth shop's
 * buttons and thread keep the ordinary line.
 */
export function clothKindFor(
  shop: ShopLike,
  till: string | null | undefined,
  product: { unit?: string | null; is_service?: boolean | null },
): ClothKind | null {
  if (!isCloth(shop) || product.is_service || !soldByLength(product.unit)) return null;
  return till === WHOLESALE_TILL ? "wholesale" : till === RETAIL_TILL ? "retail" : null;
}

const LENGTH_WORDS = /^(m|mt|mtr|mtrs|meter|meters|metre|metres|gaz|gz|yard|yards|yd|yds)\.?$/;

/** Metres, however the shop writes them. Blank counts: it was never filled in. */
export function soldByLength(unit: string | null | undefined): boolean {
  const u = (unit ?? "").trim().toLowerCase();
  return u === "" || LENGTH_WORDS.test(u);
}

// ─── The suit ───────────────────────────────────────────────────────────────

type SuitLength = { suit_meters?: number | null; category_id?: string | null };
type SuitProduct = SuitLength & {
  price: number; suit_price?: number | null;
  /** "auto" = worked out; anything else = by hand. */
  suit_pricing?: string | null;
  /** This product's own %, instead of the shop's. */
  suit_percent?: number | null;
};

/** Metres in one suit of this product: its own, else its category's, else the shop's usual. */
export function suitMetersOf(p: SuitLength, s: ClothSettings): number {
  const own = Number(p.suit_meters ?? 0);
  return own > 0 ? own : (p.category_id ? s.category_meters[p.category_id] : 0) || s.suit_meters;
}

export const suitPercentOf = (p: { suit_percent?: number | null }, s: ClothSettings): number => percentOf(p.suit_percent) ?? s.suit_percent;

/** (Metre price + %) × metres, before it is rounded. */
export const exactSuitPrice = (metrePrice: number, p: SuitProduct, s: ClothSettings) =>
  round2(Number(metrePrice || 0) * (1 + suitPercentOf(p, s) / 100) * suitMetersOf(p, s));

/** A worked-out suit price goes DOWN to a multiple of this: 4,380 sells at 4,350, 4,530 at 4,500. */
export const SUIT_ROUND_TO = 50;
/** ⚠️ Only a worked-out price, never one typed by hand. Under one step it stays exact, or it would sell at 0. */
function autoSuitPrice(metrePrice: number, p: SuitProduct, s: ClothSettings): number {
  const exact = exactSuitPrice(metrePrice, p, s);
  return exact < SUIT_ROUND_TO ? exact : Math.floor(exact / SUIT_ROUND_TO) * SUIT_ROUND_TO;
}

/** How a product in the form is priced: a new one starts the way the shop chose. */
export const suitPricingOf = (p: { id?: string | null; suit_pricing?: string | null }, s: ClothSettings): SuitPricing =>
  p.suit_pricing === "auto" || p.suit_pricing === "manual" ? p.suit_pricing : p.id ? "manual" : s.suit_pricing;

/** The price of one suit: worked out, or the product's own, else its metre price × the metres. */
export function suitPriceOf(p: SuitProduct, s: ClothSettings): number {
  if (p.suit_pricing === "auto") return autoSuitPrice(p.price, p, s);
  if (p.suit_price != null && Number(p.suit_price) > 0) return round2(Number(p.suit_price));
  return round2(Number(p.price || 0) * suitMetersOf(p, s));
}

/**
 * The suit price of a variant (a colour, a quality). One with a metre price of
 * its own moves the suit price in the same proportion.
 */
export function variantSuitPriceOf(p: SuitProduct, variantPrice: number | null | undefined, s: ClothSettings): number {
  const base = Number(p.price || 0);
  if (variantPrice == null || Number(variantPrice) === base) return suitPriceOf(p, s);
  if (p.suit_pricing === "auto") return autoSuitPrice(Number(variantPrice), p, s);
  if (p.suit_price != null && Number(p.suit_price) > 0 && base > 0) return round2((Number(p.suit_price) * Number(variantPrice)) / base);
  return round2(Number(variantPrice) * suitMetersOf(p, s));
}

// ─── The detail: "14x20", "8x20 + 2x16", "36 + 35.5 + 34" ───────────────────

export interface ParsedDetail {
  /** Metres it comes to. */
  meters: number;
  /** Taan it comes to, when it can be told. */
  pieces: number;
}

const MAX_TERMS = 40;
const isCount = (n: number) => Number.isInteger(n) && n > 0;

/** The pairs and single lengths in the text, or null when it isn't arithmetic. */
function termsOf(text: string): { a: number; b: number | null }[] | null {
  const parts = text.replace(/[×✕*X]/g, "x").split(/[+,;&\n]+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > MAX_TERMS) return null;
  const out: { a: number; b: number | null }[] = [];
  for (const part of parts) {
    const m = /^(\d+(?:\.\d+)?)(?:\s*x\s*(\d+(?:\.\d+)?))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] === undefined ? null : Number(m[2]);
    if (!(a > 0) || (b !== null && !(b > 0))) return null;
    out.push({ a, b });
  }
  // One number alone is a note, not a sum.
  return out.length === 1 && out[0].b === null ? null : out;
}

/**
 * What a detail comes to. Shops write both "14x20" and "20x5" for taan and
 * metres, so the taan are taken to be the way round that gives `typed`, when
 * the counter has already said how many; otherwise the smaller number, since a
 * roll is nearly always longer than there are rolls. A length on its own is
 * one taan ("36 + 35.5 + 34" = 3).
 */
export function parseDetail(text: string | null | undefined, typed?: number | null): ParsedDetail | null {
  const terms = termsOf(text ?? "");
  if (!terms) return null;
  const meters = round2(terms.reduce((s, t) => s + (t.b === null ? t.a : t.a * t.b), 0));
  const guess = terms.reduce((s, t) => s + smaller(t), 0);
  if (typed != null && typed > 0 && typed !== guess) {
    // Every total the terms can give, one way round or the other.
    let sums = new Set<number>([0]);
    for (const t of terms) {
      const next = new Set<number>();
      for (const s of sums) for (const c of countsOf(t)) if (s + c <= typed) next.add(s + c);
      sums = next;
    }
    if (sums.has(typed)) return { meters, pieces: typed };
  }
  return { meters, pieces: guess };
}

const countsOf = (t: { a: number; b: number | null }): number[] =>
  t.b === null ? [1] : [...new Set([t.a, t.b].filter(isCount))];

function smaller(t: { a: number; b: number | null }): number {
  const c = countsOf(t);
  return c.length ? Math.min(...c) : 0;
}

/** "8*20, 2x16" as it is printed: "8×20 + 2×16". Words are kept as typed. */
export function tidyDetail(text: string | null | undefined): string | null {
  const raw = (text ?? "").trim().slice(0, 200);
  if (!raw) return null;
  const terms = termsOf(raw);
  if (!terms) return raw;
  return terms.map((t) => (t.b === null ? String(t.a) : `${t.a}×${t.b}`)).join(" + ");
}

// ─── A wholesale line while it is being typed ───────────────────────────────

/** The boxes of a wholesale line. `auto` = the detail filled it, not a person. */
export interface WholesaleDraft {
  pieces: string;
  detail: string;
  meters: string;
  pieces_auto?: boolean;
  meters_auto?: boolean;
}

export const blankWholesale: WholesaleDraft = { pieces: "", detail: "", meters: "" };

const num = (s: string) => {
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
};

/**
 * One box typed. The detail works out the metres and the taan, but never writes
 * over a figure the counter typed: a short roll is a real thing.
 */
export function typeWholesale(d: WholesaleDraft, field: "pieces" | "detail" | "meters", text: string): WholesaleDraft {
  if (field === "meters") return { ...d, meters: text, meters_auto: false };
  const next: WholesaleDraft = field === "pieces"
    ? { ...d, pieces: text, pieces_auto: false }
    : { ...d, detail: text };
  const typedPieces = next.pieces_auto ? null : num(next.pieces) || null;
  const p = parseDetail(next.detail, typedPieces);
  if (field === "detail") {
    if (next.meters === "" || next.meters_auto) {
      next.meters = p ? String(p.meters) : next.meters_auto ? "" : next.meters;
      next.meters_auto = !!p;
    }
    if (next.pieces === "" || next.pieces_auto) {
      next.pieces = p && p.pieces > 0 ? String(p.pieces) : next.pieces_auto ? "" : next.pieces;
      next.pieces_auto = !!p && p.pieces > 0;
    }
  }
  return next;
}

/** Where the boxes don't agree, in words — a warning, never a refusal. */
export function wholesaleWarning(d: WholesaleDraft, s: ClothSettings): string | null {
  const pieces = num(d.pieces);
  const p = parseDetail(d.detail, pieces || null);
  if (!p) return null;
  const meters = num(d.meters);
  if (meters > 0 && Math.abs(meters - p.meters) > 0.005) return `The detail comes to ${p.meters} metres`;
  if (pieces > 0 && p.pieces > 0 && pieces !== p.pieces) return `The detail comes to ${p.pieces} ${s.piece_label}`;
  return null;
}

// ─── On paper ───────────────────────────────────────────────────────────────

type PieceLine = { pieces?: number | string | null; detail?: string | null };

/** "14 Taan · 14×20" — the line under a product on a bill. Empty = nothing to print. */
export function pieceNote(line: PieceLine, s: ClothSettings, opts?: { always?: boolean }): string {
  const n = Number(line.pieces ?? 0);
  return [
    n > 0 && (opts?.always || s.print_pieces) ? `${round2(n)} ${s.piece_label}` : "",
    line.detail && (opts?.always || s.print_detail) ? line.detail : "",
  ].filter(Boolean).join(" · ");
}

/** "39 Taan · 710 metres" for the foot of a bill that has taan on it. Null = none. */
export function pieceTotals(lines: (PieceLine & { quantity: number | string })[], s: ClothSettings): { pieces: string; meters: string } | null {
  if (!s.print_pieces) return null;
  const withPieces = lines.filter((l) => Number(l.pieces ?? 0) > 0);
  if (withPieces.length === 0) return null;
  return {
    pieces: `${round2(withPieces.reduce((t, l) => t + Number(l.pieces), 0))} ${s.piece_label}`,
    meters: String(round2(withPieces.reduce((t, l) => t + Number(l.quantity), 0))),
  };
}

// ─── The till's line ────────────────────────────────────────────────────────

/** What makes a cart line a cloth line. Laid over an ordinary one by the till. */
export interface ClothLine {
  cloth: ClothKind;
  quantity: number;
  unit_price: number;
  base_price: number;
  unit_label: string | null;
  unit_factor: number;
  units: { id: string; name: string; factor: number }[];
  price_fixed?: boolean;
  /** Wholesale only: the boxes as typed. */
  piece?: WholesaleDraft;
  list_price?: number | null;
}

/**
 * A product added at a till. Wholesale starts with no metres, because nobody
 * sells "1 metre" by default; retail starts at one suit.
 */
export function newClothLine(kind: ClothKind, p: SuitProduct, variantPrice: number | null, s: ClothSettings): ClothLine {
  if (kind === "wholesale") {
    const price = Number(variantPrice ?? p.price);
    return { cloth: kind, quantity: 0, unit_price: price, base_price: price, unit_label: null, unit_factor: 1, units: [], piece: { ...blankWholesale } };
  }
  const factor = suitMetersOf(p, s);
  const price = variantSuitPriceOf(p, variantPrice, s);
  // Its price is per suit, so a customer's price per metre must not replace it.
  return { cloth: kind, quantity: 1, unit_price: price, base_price: price / factor, unit_label: s.suit_label, unit_factor: factor, units: [], price_fixed: true, list_price: null };
}

/** The metres typed, as a quantity (2 places, like every quantity). */
export const metersOf = (d: WholesaleDraft): number => Math.max(0, round2(num(d.meters)));

/** What a finished line sends with the bill. Nothing for any other line. */
export function pieceColumns(c: { cloth?: ClothKind; piece?: WholesaleDraft }): { pieces?: number; detail?: string } {
  if (c.cloth !== "wholesale" || !c.piece) return {};
  const pieces = round2(num(c.piece.pieces));
  const detail = tidyDetail(c.piece.detail);
  return { ...(pieces > 0 ? { pieces } : {}), ...(detail ? { detail } : {}) };
}

/**
 * Why the cloth on the bill can't be charged yet: a line with no metres, or
 * more metres than there are. Null = it can.
 */
export function clothProblem(
  cart: { key: string; product_name: string; cloth?: ClothKind; quantity: number; returned?: number; unit_factor: number; stock: number }[],
  allowNegative: boolean,
): { key: string; text: string } | null {
  for (const c of cart) {
    if (!c.cloth) continue;
    if (!(c.quantity > 0)) return { key: c.key, text: `Enter the metres of ${c.product_name}` };
    const need = round2((c.quantity - (c.returned ?? 0)) * c.unit_factor);
    if (!allowNegative && need > c.stock + 0.005) return { key: c.key, text: `Only ${round2(Math.max(0, c.stock))} metres of ${c.product_name} in stock, this bill needs ${need}` };
  }
  return null;
}

/** A saved line back in its boxes. A figure the detail explains follows it again. */
export function draftOf(line: PieceLine & { quantity: number | string }): WholesaleDraft {
  const pieces = Number(line.pieces ?? 0);
  const meters = Number(line.quantity ?? 0);
  const p = parseDetail(line.detail, pieces || null);
  return {
    pieces: pieces > 0 ? String(pieces) : "",
    detail: line.detail ?? "",
    meters: meters > 0 ? String(round2(meters)) : "",
    pieces_auto: !!p && p.pieces === pieces,
    meters_auto: !!p && Math.abs(p.meters - meters) < 0.005,
  };
}

/** True when only the retail till is on: the shop thinks in suits, never in a metre price. */
export const suitsOnly = (shop: ShopLike): boolean =>
  isCloth(shop) && !tillOrderTypes(shop).some((t) => t.key === WHOLESALE_TILL);

/** The retail till is on, so a suit has a price to ask for. */
export const sellsSuits = (shop: ShopLike): boolean =>
  isCloth(shop) && tillOrderTypes(shop).some((t) => t.key === RETAIL_TILL);

/** The suit price to show in a product list, or null where it says nothing. */
export function listedSuitPrice(shop: ShopLike, p: SuitProduct & { unit?: string | null; is_service?: boolean | null }): number | null {
  if (!sellsSuits(shop) || p.is_service || !soldByLength(p.unit)) return null;
  const v = suitPriceOf(p, clothSettingsOf(shop?.cloth_settings));
  return v > 0 ? v : null;
}

/**
 * What a product form saves for a cloth shop. The metre price is worked out
 * from the suit's when it was left empty, or when the shop sells only suits.
 * Empty for every other shop, so nothing of theirs is touched.
 */
export function clothPricesToSave(
  shop: ShopLike,
  v: {
    id?: string | null; price?: number | string | null; suit_price?: number | string | null; suit_meters?: number | string | null;
    suit_pricing?: string | null; suit_percent?: number | string | null; category_id?: string | null;
    unit?: string | null; is_service?: boolean | null;
  },
): { price?: number; suit_price?: number | null; suit_meters?: number | null; suit_pricing?: SuitPricing; suit_percent?: number | null } {
  if (!isCloth(shop)) return {};
  const pos = (x: unknown) => { const n = Number(x ?? 0); return Number.isFinite(n) && n > 0 ? round2(n) : null; };
  if (v.is_service || !soldByLength(v.unit)) return { suit_price: null, suit_meters: null, suit_pricing: "manual", suit_percent: null };
  const s = clothSettingsOf(shop?.cloth_settings);
  const suit_meters = pos(v.suit_meters), suit_percent = percentOf(v.suit_percent);
  if (sellsSuits(shop) && suitPricingOf(v, s) === "auto") {
    // The price is worked out when it is read; this copy is for a terminal
    // that hasn't updated and only knows suit_price.
    const worked = suitPriceOf({ price: pos(v.price) ?? 0, suit_pricing: "auto", suit_percent, suit_meters, category_id: v.category_id }, s);
    return { suit_price: worked || null, suit_meters, suit_pricing: "auto", suit_percent };
  }
  const suit_price = pos(v.suit_price);
  const metres = suitMetersOf({ suit_meters, category_id: v.category_id }, s);
  const derive = suit_price !== null && (suitsOnly(shop) || !pos(v.price));
  return { suit_price, suit_meters, suit_pricing: "manual", suit_percent, ...(derive ? { price: round2(suit_price! / metres) } : {}) };
}

/**
 * The unit as a cloth shop's slip prints it. "meter" and a wholesale amount
 * (115,200.00) don't fit an 80mm roll side by side, so metres print as "m"
 * and the column they save goes to the amount.
 */
export function slipUnit(shop: ShopLike, unit: string | null | undefined): string {
  const u = (unit ?? "").trim();
  return isCloth(shop) && u && LENGTH_WORDS.test(u.toLowerCase()) && !/^(g|y)/i.test(u) ? "m" : u;
}
