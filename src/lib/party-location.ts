/**
 * Where a customer or supplier is. The forms ask ONE thing, the Area (stored in
 * `city`), and every list and report filters by it. There used to be a separate
 * `address` box beside it, which only confused people; addresses written then
 * are kept, and someone who has only an address is grouped by that.
 *
 * "Mingora", "mingora " and "MINGORA" are one place, so grouping goes through
 * areaKey and never compares the typed text.
 *
 * PURE and COPIED VERBATIM into the desktop app — change both together.
 */

export interface PartyLocation {
  city?: string | null;
  address?: string | null;
}

const tidy = (v: string | null | undefined) => (v ?? "").trim().replace(/\s+/g, " ");

/** The place someone is grouped under, as typed — "" when nothing is known. */
export const areaOf = (p: PartyLocation) => tidy(p.city) || tidy(p.address);

export const areaKey = (area: string) => tidy(area).toLowerCase();

// On a tie, "Mingora" is a better name for the area than "mingora".
const capitalised = (s: string) => (/^\p{Lu}/u.test(s) ? 1 : 0);

/** "Main Bazaar, Mingora" — the address and the area, without saying one twice. */
export function locationText(p: PartyLocation): string {
  const city = tidy(p.city);
  const address = tidy(p.address);
  if (!address || !city) return address || city;
  return areaKey(address).includes(areaKey(city)) ? address : `${address}, ${city}`;
}

/** Does this person match a typed search, by address or area? */
export const locationMatches = (p: PartyLocation, needle: string) =>
  areaKey(`${p.address ?? ""} ${p.city ?? ""}`).includes(areaKey(needle));

export interface AreaOption {
  key: string;
  /** The spelling most people on the list have. */
  label: string;
  count: number;
}

/** Every area on a list, most people first; people with none are left out. */
export function areaOptions(people: PartyLocation[]): AreaOption[] {
  const map = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const p of people) {
    const area = areaOf(p);
    if (!area) continue;
    const key = areaKey(area);
    const g = map.get(key) ?? { count: 0, spellings: new Map<string, number>() };
    g.count += 1;
    g.spellings.set(area, (g.spellings.get(area) ?? 0) + 1);
    map.set(key, g);
  }
  return [...map]
    .map(([key, g]) => ({ key, count: g.count, label: [...g.spellings].sort((a, b) => b[1] - a[1] || capitalised(b[0]) - capitalised(a[0]))[0][0] }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
