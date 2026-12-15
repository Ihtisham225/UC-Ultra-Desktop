/**
 * Where a customer return's refund should go when the counter hasn't said.
 *
 * Goods sold on credit were never paid for, so handing cash back for them —
 * and leaving the customer owing the full bill — is wrong twice. A return of
 * such goods therefore STARTS on the customer's ledger; the counter can still
 * switch it to cash.
 *
 * Pure — no Prisma, no React. ⚠️ COPIED verbatim to the desktop app.
 */
export interface ReturnLedgerInfo {
  /** What the customer still owes the shop, over all their open entries. */
  owes: number;
  /** Was the bill (partly) on credit? Null when the return names no bill. */
  on_credit: boolean | null;
}

/**
 * On the ledger when the customer owes something, unless the goods came from a
 * bill that was paid in full at the till — that money is theirs to take back.
 */
export function returnGoesToLedger(info: ReturnLedgerInfo | null | undefined): boolean {
  return !!info && info.owes > 0 && info.on_credit !== false;
}

/** What crediting `refund` does to a customer who owes `owes`. */
export function returnLedgerEffect(refund: number, owes: number): { settles: number; stillOwes: number; credit: number } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const settles = r2(Math.min(Math.max(refund, 0), Math.max(owes, 0)));
  return { settles, stillOwes: r2(Math.max(owes, 0) - settles), credit: r2(Math.max(refund, 0) - settles) };
}
