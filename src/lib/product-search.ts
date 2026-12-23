/**
 * Does a product match what was typed into a product search box?
 *
 * Names are matched loosely — every word typed must appear somewhere in the
 * name (or generic name / variant name), in any order. Codes (barcode, SKU)
 * are matched from their START only. Matching a code anywhere inside it made
 * "3119" find "3001 BT Polyster", whose barcode 806311939900 happens to hold
 * those four digits (SHAMSHER CORPORATION, 2026-11-24): a person typing digits
 * is either typing a product's number or scanning its whole barcode, never a
 * slice out of the middle of someone else's.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop — change both.
 */

export interface SearchableVariant {
  name?: string | null;
  sku?: string | null;
  barcode?: string | null;
}

export interface SearchableProduct {
  name: string;
  generic_name?: string | null;
  sku?: string | null;
  barcode?: string | null;
  variants?: SearchableVariant[] | null;
}

/** Lower-cased words of a search, empty when nothing was typed. */
export function searchWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

const hasAll = (text: string | null | undefined, words: string[]) => {
  if (!text) return false;
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
};

/** A barcode / SKU matches when it STARTS with what was typed. */
export function codeMatches(code: string | null | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!code || !q) return false;
  return code.trim().toLowerCase().startsWith(q);
}

export function productMatchesSearch(p: SearchableProduct, query: string): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;
  const name = p.name ?? "";
  if (hasAll(name, words) || hasAll(p.generic_name, words)) return true;
  if (codeMatches(p.barcode, query) || codeMatches(p.sku, query)) return true;
  return (p.variants ?? []).some(
    (v) =>
      // "Shirt Large" — product words and variant words together.
      hasAll(`${name} ${v.name ?? ""}`, words) ||
      codeMatches(v.barcode, query) ||
      codeMatches(v.sku, query),
  );
}

/** The words of a name, split on anything that isn't a letter or a digit. */
const nameWords = (text: string) => text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/**
 * How close a match is; lower is closer. The till's Enter adds the FIRST
 * result, so typing "3000" must put "3000 BT Polyster" above "03000 Royal
 * Viscose", which only holds those digits inside another number
 * (2026-12-23: both were listed in catalogue order).
 */
function matchRank(p: SearchableProduct, query: string): number {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  const variants = p.variants ?? [];
  const exact = (c: string | null | undefined) => !!c && c.trim().toLowerCase() === q;
  // A full barcode scan must land on its product even when another's name
  // also contains those digits.
  if (exact(p.barcode) || exact(p.sku) || variants.some((v) => exact(v.barcode) || exact(v.sku))) return 0;

  const name = (p.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (name === q) return 1;
  // Starts with it as a whole word: "3000 BT", not "30005 BT".
  if (name.startsWith(q) && !/^[\p{L}\p{M}\p{N}]/u.test(name.slice(q.length))) return 2;

  const typed = nameWords(q);
  const texts = [name, p.generic_name ?? "", ...variants.map((v) => `${name} ${v.name ?? ""}`)].map(nameWords);
  const every = (test: (word: string, t: string) => boolean) =>
    typed.length > 0 && texts.some((words) => typed.every((t) => words.some((w) => test(w, t))));
  if (every((w, t) => w === t)) return 3;
  if (name.startsWith(q)) return 4;
  if (every((w, t) => w.startsWith(t))) return 5;
  if ([p, ...variants].some((c) => codeMatches(c.barcode, q) || codeMatches(c.sku, q))) return 6;
  return 7; // somewhere in the middle of a word
}

/** The matches, closest first; equally close ones keep the list's own order. */
export function searchProducts<P extends SearchableProduct>(list: P[], query: string): P[] {
  if (searchWords(query).length === 0) return list;
  return list
    .filter((p) => productMatchesSearch(p, query))
    .map((p) => ({ p, rank: matchRank(p, query) }))
    .sort((x, y) => x.rank - y.rank)
    .map((x) => x.p);
}
