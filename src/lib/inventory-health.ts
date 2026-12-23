/**
 * Inventory Health — the four questions a lot ledger can answer that one stock
 * number cannot: what expires next, what has already expired, what has stopped
 * moving, and what is on the shelf that no purchase accounts for.
 *
 * Only useful to a shop that tracks lots (Settings → Shop), except dead stock,
 * which reads movements and works for anyone.
 */

export const DEFAULT_EXPIRY_DAYS = 60;
export const DEFAULT_DEAD_DAYS = 90;

export interface LotRow {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  batch_no: string | null;
  expiry_date: string | null;
  quantity: number;
  remaining_qty: number;
  unit_cost: number;
  selling_price: number | null;
  purchase_id: string;
  reference_number: string | null;
  supplier_name: string | null;
  purchased_at: string;
  /** Negative once it is past. */
  days_left: number | null;
}

export interface DeadRow {
  product_id: string;
  variant_id: string | null;
  name: string;
  stock: number;
  /** Null when it has never gone out at all. */
  last_out: string | null;
  days_idle: number | null;
}

export interface GapRow {
  product_id: string;
  variant_id: string | null;
  name: string;
  stock: number;
  /** What the lots account for. */
  allocated: number;
}

export interface InventoryHealth {
  expiring: LotRow[];
  expired: LotRow[];
  dead: DeadRow[];
  gaps: GapRow[];
  expiry_days: number;
  dead_days: number;
  /** The shop keeps lots; without it only dead stock is meaningful. */
  tracks_lots: boolean;
}

/**
 * Each app passes its own: server actions on the web, `rpc()` on a terminal.
 *
 * ⚠️ Read-only, so there is nothing here to go wrong offline — but a terminal
 * has no copy of the lot ledger either, so the screen simply needs a line.
 */
export interface InventoryHealthApi {
  load: (deadDays?: number) => Promise<InventoryHealth>;
}
