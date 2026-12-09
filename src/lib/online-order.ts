/**
 * Online orders (Phase 3) — the words and rules every screen shares.
 *
 * ⚠️ PURE (no server, no React) and COPIED VERBATIM into the desktop
 * (`src/lib/online-order.ts`) and the phone app. Change all three together:
 * a terminal that thinks an order can be dispatched while the server refuses
 * shows a button that only ever fails.
 */

export type OnlineOrderStatus = "new" | "accepted" | "dispatched" | "delivered" | "rejected" | "cancelled";

export const ONLINE_ORDER_STATUSES: OnlineOrderStatus[] = ["new", "accepted", "dispatched", "delivered", "rejected", "cancelled"];

export const ONLINE_ORDER_LABEL: Record<OnlineOrderStatus, string> = {
  new: "New",
  accepted: "Accepted",
  dispatched: "Dispatched",
  delivered: "Delivered",
  rejected: "Rejected",
  cancelled: "Cancelled by customer",
};

/** Badge colours (Tailwind), one per status, the same on every screen. */
export const ONLINE_ORDER_TONE: Record<OnlineOrderStatus, string> = {
  new: "bg-amber-500 text-white",
  accepted: "bg-sky-600 text-white",
  dispatched: "bg-indigo-600 text-white",
  delivered: "bg-emerald-600 text-white",
  rejected: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

export interface OnlineOrderLine {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  name: string;
  variant_name: string | null;
  unit: string | null;
  quantity: number;
  unit_price: number;
  /** What the shop supplied, once accepted. */
  accepted_quantity: number | null;
}

export interface OnlineOrderDto {
  id: string;
  ref: string;
  status: OnlineOrderStatus;
  /** Zapzetta's own status: "pending_payment" means not paid online yet. */
  store_status: string;
  payment_status: string;
  payment_method: string | null;
  currency: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  address: OnlineOrderAddress;
  notes: string | null;
  subtotal: number;
  shipping: number;
  shipping_method: string | null;
  total: number;
  placed_at: string;
  sale_id: string | null;
  receipt_number: string | null;
  /** What is still owed on the bill (cash on delivery not yet collected). */
  balance_due: number | null;
  party_id: string | null;
  tracking_number: string | null;
  reason: string | null;
  cancel_requested: boolean;
  accepted_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  cash_collected_at: string | null;
  /** A change the store hasn't confirmed yet ("Not sent to the store yet"). */
  status_unsent: boolean;
  status_error: string | null;
  /** Staff mode: the rider taking it out (optional — older servers send none). */
  rider_id?: string | null;
  rider_name?: string | null;
  lines: OnlineOrderLine[];
}

export interface OnlineOrderAddress {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  region?: string | null;
  postal_code?: string | null;
  country?: string | null;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** "House 4, Street 2, Lahore" — the parts that were given, in order. */
export function addressLine(a: OnlineOrderAddress | null | undefined): string {
  if (!a) return "";
  return [a.line1, a.line2, a.city, a.region, a.postal_code]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

/** Waiting for an online payment that hasn't come through — not ready to accept. */
export function awaitingPayment(o: Pick<OnlineOrderDto, "store_status" | "payment_status">): boolean {
  return o.store_status === "pending_payment" && o.payment_status !== "paid";
}

/**
 * What the shop can do to an order right now. `asRider` = staff mode: a rider
 * only takes their own order out and brings the cash back — accepting,
 * rejecting and giving it to someone else stay with the shop.
 */
export function orderActions(
  o: Pick<OnlineOrderDto, "status" | "store_status" | "payment_status" | "sale_id" | "cash_collected_at" | "balance_due">,
  asRider = false,
) {
  const live = o.status === "accepted" || o.status === "dispatched";
  return {
    accept: !asRider && o.status === "new" && !awaitingPayment(o),
    reject: !asRider && (o.status === "new" || (live && !o.sale_id)),
    dispatch: o.status === "accepted",
    deliver: live,
    /** Cash on delivery taken in, once the bill still has something owed. */
    collect: (live || o.status === "delivered") && !!o.sale_id && !o.cash_collected_at && (o.balance_due ?? 0) > 0,
    /** Give it to a rider (or take it back). */
    assign: !asRider && live,
  };
}

/** The total of what the shop is supplying, with the delivery charge. */
export function acceptedTotal(lines: { quantity: number; unit_price: number }[], shipping: number): number {
  return round2(lines.reduce((a, l) => a + round2(l.quantity * l.unit_price), 0) + (lines.some((l) => l.quantity > 0) ? shipping : 0));
}

/** The order's total: what the shop supplied once accepted, else what was ordered. */
export function orderTotal(o: Pick<OnlineOrderDto, "lines" | "shipping" | "total">): number {
  if (!o.lines.some((l) => l.accepted_quantity !== null)) return o.total;
  return acceptedTotal(o.lines.map((l) => ({ quantity: l.accepted_quantity ?? 0, unit_price: l.unit_price })), o.shipping);
}

/** "2 items" / "Engine oil 4L × 2" — the one-line summary used in alerts and lists. */
export function linesSummary(lines: { name: string; variant_name?: string | null; quantity: number }[]): string {
  if (!lines.length) return "No items";
  const first = lines[0];
  const name = `${first.name}${first.variant_name ? ` (${first.variant_name})` : ""} × ${trimQty(first.quantity)}`;
  return lines.length === 1 ? name : `${name} and ${lines.length - 1} more`;
}

export function trimQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(round2(n));
}
