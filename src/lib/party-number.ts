/**
 * A customer's or supplier's ID — the short number a shop tells two people of
 * the same name (and the same address) apart by: "#1001".
 *
 * Unique WITHIN one store, never across stores: each shop counts its own from
 * FIRST_PARTY_NUMBER (lib/receipt-number::nextPartyNumber). Customers and
 * suppliers share one sequence because they share one record — somebody who is
 * both has one ID on both pages.
 *
 * Issued by the SERVER only. A person added on an offline terminal has none
 * until they sync, so every caller copes with null.
 *
 * PURE and COPIED VERBATIM into the desktop app — change both together.
 */

import { searchText } from "@/lib/phone";

/** Starts at 1001 so an ID always has four digits and never reads like a count. */
export const FIRST_PARTY_NUMBER = 1001;

/** "#1001", or "" for someone who has no ID yet. */
export const partyNumberLabel = (n: number | string | null | undefined): string =>
  n === null || n === undefined || n === "" ? "" : `#${n}`;

/** The digits of a typed ID — "1001", "#1001", "id 1001" — else "". */
export function partyNumberQuery(search: string): string {
  return /^\s*(?:#|id\b[\s:#]*)?\s*(\d{1,9})\s*$/i.exec(search)?.[1] ?? "";
}

/** Does this typed search name this ID? Matches from the start, as it is typed. */
export function partyNumberMatches(n: number | string | null | undefined, search: string): boolean {
  const q = partyNumberQuery(search);
  return !!q && n !== null && n !== undefined && String(n).startsWith(q);
}

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/**
 * cmdk's filter for a list of people. An ID typed in full comes first, then IDs
 * that start with it, then the plain text match (name, phone) — otherwise
 * "1001" would list everyone whose phone contains 1001 above the person.
 * Rows carry their ID as the first keyword. Their value ends in the record's
 * uuid (it keeps two people of one name apart), which must never itself match.
 */
export function partyFilter(value: string, search: string, keywords?: string[]): number {
  const q = partyNumberQuery(search);
  const number = keywords?.[0] ?? "";
  if (q && number === q) return 1;
  if (q && number.startsWith(q)) return 0.9;
  const s = searchText(search);
  if (!s) return 1;
  return `${value.replace(UUID, "")} ${(keywords ?? []).slice(1).join(" ")}`.toLowerCase().includes(s) ? 0.5 : 0;
}
