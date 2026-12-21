/**
 * Which of a shop's numbered sequences are locked. Like an accounting book,
 * a sequence can be set (prefix + where it starts) only until it has numbered
 * something: from then on the numbers are on customers' slips, and moving the
 * counter would hand out a number twice or leave a gap nobody can explain.
 *
 * A sequence locks (1) the moment it issues its first number (lib/receipt-number
 * stamps it in the same statement), (2) when the owner sets it and locks it, or
 * (3) for shops that numbered things before locks existed, the first time the
 * server looks (lib/numbering-locks-server::usedLocks). It never unlocks —
 * only "Clear all store data" opens them again.
 *
 * Order numbers keep their own column (`receipt_numbering_locked_at`); the rest
 * live in `shops.numbering_locks` as `{ return: iso, … }`.
 *
 * Pure — ⚠️ COPIED verbatim to the desktop.
 */
export const NUMBER_SEQUENCES = [
  "receipt",
  "return",
  "supplier_return",
  "payment_receipt",
  "purchase_order",
  "delivery_order",
] as const;

export type LockableSequence = (typeof NUMBER_SEQUENCES)[number];

export const SEQUENCE_INFO: Record<LockableSequence, { label: string; noun: string; defaultPrefix: string }> = {
  receipt: { label: "Order numbers", noun: "bill", defaultPrefix: "" },
  return: { label: "Customer returns", noun: "return", defaultPrefix: "RET-" },
  supplier_return: { label: "Supplier returns", noun: "supplier return", defaultPrefix: "SRET-" },
  payment_receipt: { label: "Ledger payment receipts", noun: "payment receipt", defaultPrefix: "PR-" },
  purchase_order: { label: "Purchase orders", noun: "purchase order", defaultPrefix: "PO-" },
  delivery_order: { label: "Delivery orders", noun: "delivery order", defaultPrefix: "DO-" },
};

export function isLockableSequence(v: unknown): v is LockableSequence {
  return typeof v === "string" && (NUMBER_SEQUENCES as readonly string[]).includes(v);
}

/** The stored json, read safely: only known keys with a value count. */
export function storedLocks(raw: unknown): Partial<Record<LockableSequence, string>> {
  const out: Partial<Record<LockableSequence, string>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isLockableSequence(k) && k !== "receipt" && v) out[k] = String(v);
  }
  return out;
}

/** Every sequence, locked or not. */
export function lockedMap(receiptLockedAt: unknown, raw: unknown): Record<LockableSequence, boolean> {
  const s = storedLocks(raw);
  return {
    receipt: !!receiptLockedAt,
    return: !!s.return,
    supplier_return: !!s.supplier_return,
    payment_receipt: !!s.payment_receipt,
    purchase_order: !!s.purchase_order,
    delivery_order: !!s.delivery_order,
  };
}

/** One row of the Numbering screen. */
export interface SequenceState {
  seq: LockableSequence;
  /** As stored; null = never set (prints the default prefix). */
  prefix: string | null;
  /** The number the next one will get. */
  next: number;
  locked: boolean;
}

/** The prefix a sequence prints with. Order numbers default to none. */
export function shownPrefix(s: Pick<SequenceState, "seq" | "prefix">): string {
  return s.prefix ?? SEQUENCE_INFO[s.seq].defaultPrefix;
}
