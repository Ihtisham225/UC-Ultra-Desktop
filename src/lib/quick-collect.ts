/**
 * Ledger → Bulk payments: many people's payments typed on one sheet and saved
 * together, instead of opening each person's ledger in turn. Two sides: money
 * received from whoever owes the shop, and money paid to whoever it owes.
 *
 * This is only the sheet's arithmetic. Each payment is saved as an ordinary
 * ledger payment (oldest bill first, its own numbered receipt, one money
 * line), so nothing downstream can tell which way it was entered.
 *
 * PURE and COPIED VERBATIM into the desktop app — change both together.
 */
import { areaKey } from "@/lib/party-location";
import { partyNumberMatches } from "@/lib/party-number";
import { searchText } from "@/lib/phone";

/** "receive" = they owe the shop; "pay" = the shop owes them. */
export type CollectSide = "receive" | "pay";

export const sideOf = (direction: string): CollectSide => (direction === "i_owe" ? "pay" : "receive");

export interface CollectPerson {
  side: CollectSide;
  /** The ledger key (lib/ledger-groups). */
  key: string;
  name: string;
  phone: string | null;
  party_number: number | null;
  /** Where they are (lib/party-location); "" when not known. */
  area: string;
  /** What is owed now, whichever way round. */
  remaining: number;
}

/** What has been typed on one person's row. */
export interface CollectDraft {
  amount: string;
  discount: string;
  /** This row's own account; undefined = the one at the top of the sheet. */
  account_id?: string | null;
}

/** One payment, ready to save. */
export interface CollectEntry {
  key: string;
  amount: number;
  discount: number;
  account_id: string | null;
  /** Becomes the receipt's id, so sending the same payment twice saves it once. */
  request_id: string;
}

export interface CollectResult {
  key: string;
  ok: boolean;
  error?: string;
  receipt_id?: string | null;
  receipt_number?: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "1,500" → 1500; blank → 0; anything that isn't a plain amount → NaN. */
export function parseMoney(text: string): number {
  const t = text.replace(/,/g, "").trim();
  if (!t) return 0;
  return /^\d*\.?\d*$/.test(t) && /\d/.test(t) ? round2(Number(t)) : NaN;
}

export const isEntered = (d: CollectDraft | undefined) => !!d && (d.amount.trim() !== "" || d.discount.trim() !== "");

export interface RowCheck {
  amount: number;
  discount: number;
  /** Still owed after this payment. */
  left: number;
  /** Paid beyond what was owed — kept on their account as an advance. */
  advance: number;
  error: string | null;
}

/** What a row's typed figures come to, and what is wrong with them if anything. */
export function checkRow(remaining: number, d: CollectDraft): RowCheck {
  const amount = parseMoney(d.amount);
  const discount = parseMoney(d.discount);
  const bad = (error: string): RowCheck => ({ amount: 0, discount: 0, left: remaining, advance: 0, error });
  if (Number.isNaN(amount) || Number.isNaN(discount)) return bad("Not a valid amount");
  if (amount + discount <= 0) return bad("Enter an amount");
  // The same rule as a single payment: only cash can go past what is owed.
  if (discount > remaining + 0.001) return bad("Discount is more than is owed");
  const after = round2(remaining - amount - discount);
  return { amount, discount, left: Math.max(after, 0), advance: Math.max(-after, 0), error: null };
}

/** How the sheet is ordered. */
export type CollectOrder = "name" | "area" | "largest";

/**
 * The rows on screen. Only people with something owed, until a search names
 * somebody — then a settled account shows too, since they may be paying an
 * advance.
 */
export function visiblePeople(
  people: CollectPerson[],
  q: { search: string; area: string; order: CollectOrder },
): CollectPerson[] {
  const needle = searchText(q.search);
  const rows = people.filter((p) => {
    if (q.area && areaKey(p.area) !== q.area) return false;
    if (!needle) return p.remaining > 0.001;
    return (
      p.name.toLowerCase().includes(needle) ||
      (p.phone ?? "").toLowerCase().includes(needle) ||
      partyNumberMatches(p.party_number, needle)
    );
  });
  const byName = (a: CollectPerson, b: CollectPerson) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
  return rows.sort((a, b) => {
    if (needle) return Number(b.remaining > 0.001) - Number(a.remaining > 0.001) || byName(a, b);
    if (q.order === "largest") return b.remaining - a.remaining || byName(a, b);
    // People with no area go last, not first.
    if (q.order === "area") return Number(!a.area) - Number(!b.area) || areaKey(a.area).localeCompare(areaKey(b.area)) || byName(a, b);
    return byName(a, b);
  });
}

/** Everything typed so far, whatever the search is showing. */
export function sheetTotals(people: CollectPerson[], drafts: Record<string, CollectDraft>) {
  const byKey = new Map(people.map((p) => [p.key, p]));
  let count = 0;
  let amount = 0;
  let discount = 0;
  const problems: string[] = [];
  for (const [key, d] of Object.entries(drafts)) {
    if (!isEntered(d)) continue;
    const c = checkRow(byKey.get(key)?.remaining ?? 0, d);
    if (c.error) { problems.push(key); continue; }
    count += 1;
    amount += c.amount;
    discount += c.discount;
  }
  return { count, amount: round2(amount), discount: round2(discount), problems };
}
