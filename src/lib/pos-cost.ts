/**
 * Which purchase cost the till shows on a product card (Settings → Shop →
 * Features → "Show cost price at the till").
 *
 * - average: everything ever paid ÷ everything ever bought — the figure the
 *   profit reports use.
 * - latest: what the newest purchase cost.
 * - first: what the very first purchase cost.
 *
 * All three are LANDED costs (goods + that line's expenses and purchase tax,
 * per unit). Pure — ⚠️ COPIED verbatim to the desktop, whose till works it out
 * from its offline store.
 */
import { storedLineGoods } from "./purchase-line";

export type PosCostBasis = "average" | "latest" | "first";

export const POS_COST_OPTIONS: { value: PosCostBasis; label: string; short: string; help: string }[] = [
  { value: "latest", label: "Latest purchase cost", short: "Last cost", help: "What you paid the last time you bought it." },
  { value: "average", label: "Average cost", short: "Avg cost", help: "The average over every purchase — the cost your profit reports use." },
  { value: "first", label: "First purchase cost", short: "First cost", help: "What you paid the first time you bought it." },
];

export function posCostBasis(raw: unknown): PosCostBasis {
  return raw === "latest" || raw === "first" ? raw : "average";
}

/** The word on the card: "Last cost 120" reads differently from "Avg cost 120". */
export function posCostLabel(basis: PosCostBasis | null | undefined): string {
  return POS_COST_OPTIONS.find((o) => o.value === posCostBasis(basis))!.short;
}

export interface PosCostLine {
  product_id: string | null;
  quantity: number | string;
  unit_cost: number | string;
  expense_amount?: number | string | null;
  line_total?: number | string | null;
  /** When the purchase was made (purchases.created_at). */
  at: string | Date;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cost per product on the chosen basis. A product bought on several lines of
 * the same purchase takes the average of those lines for "latest" / "first".
 * `rounded: false` keeps the exact figure, for multiplying by a quantity.
 */
export function posCosts(lines: PosCostLine[], basis: PosCostBasis, rounded = true): Map<string, number> {
  const acc = new Map<string, { at: number; qty: number; cost: number }>();
  for (const l of lines) {
    if (!l.product_id) continue;
    const qty = Number(l.quantity);
    const at = new Date(l.at).getTime();
    if (!(qty > 0) || !Number.isFinite(at)) continue;
    const cost = storedLineGoods(l) + (Number(l.expense_amount ?? 0) || 0);
    const cur = acc.get(l.product_id);
    if (!cur) { acc.set(l.product_id, { at, qty, cost }); continue; }
    if (basis === "average" || at === cur.at) { cur.qty += qty; cur.cost += cost; continue; }
    if (basis === "latest" ? at > cur.at : at < cur.at) acc.set(l.product_id, { at, qty, cost });
  }
  return new Map([...acc].map(([id, v]) => [id, rounded ? round2(v.cost / v.qty) : v.cost / v.qty]));
}
