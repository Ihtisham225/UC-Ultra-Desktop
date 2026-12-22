import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Inventory Health — the four questions a lot ledger can answer that one stock
 * number cannot: what expires next, what has already expired, what has stopped
 * moving, and what is on the shelf that no purchase accounts for.
 *
 * Only useful to a shop that tracks lots (Settings → Shop), except dead stock,
 * which reads movements and works for anyone.
 */

const DAY = 24 * 60 * 60 * 1000;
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

const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/**
 * Everything in a shop that HOLDS stock: each active variant of a variant
 * product, else the product itself.
 *
 * ⚠️ Both reports below are built on this, because a variant product's own
 * `products.stock` is 0 — the stock sits on the variants. A query over
 * `products` alone silently leaves every pack size out, which is most of a
 * pharmacy's shelf.
 */
const HOLDERS = (shopId: string) => Prisma.sql`
  SELECT p.id AS product_id, NULL::uuid AS variant_id, p.name AS name, p.stock AS stock
    FROM "products" p
   WHERE p.shop_id = ${shopId}::uuid AND p.is_active AND NOT p.is_service
     AND NOT EXISTS (
       SELECT 1 FROM "product_variants" v WHERE v.product_id = p.id AND v.is_active
     )
  UNION ALL
  SELECT v.product_id, v.id, p.name || ' — ' || v.name, v.stock
    FROM "product_variants" v
    JOIN "products" p ON p.id = v.product_id
   WHERE p.shop_id = ${shopId}::uuid AND v.is_active AND p.is_active
`;
const dayString = (d: Date) => d.toISOString().slice(0, 10);

type LotQueryRow = {
  id: string;
  productId: string | null;
  variantId: string | null;
  productName: string;
  batchNo: string | null;
  expiryDate: Date | null;
  quantity: Prisma.Decimal;
  remainingQty: Prisma.Decimal | null;
  unitCost: Prisma.Decimal;
  sellingPrice: Prisma.Decimal | null;
  purchaseId: string;
  purchase: { referenceNumber: string | null; createdAt: Date; supplier: { name: string } | null };
};

const toLotRow = (l: LotQueryRow, today: number): LotRow => ({
  id: l.id,
  product_id: l.productId,
  variant_id: l.variantId,
  product_name: l.productName,
  batch_no: l.batchNo,
  expiry_date: l.expiryDate ? dayString(l.expiryDate) : null,
  quantity: Number(l.quantity),
  remaining_qty: l.remainingQty === null ? 0 : Number(l.remainingQty),
  unit_cost: Number(l.unitCost),
  selling_price: l.sellingPrice === null ? null : Number(l.sellingPrice),
  purchase_id: l.purchaseId,
  reference_number: l.purchase.referenceNumber,
  supplier_name: l.purchase.supplier?.name ?? null,
  purchased_at: l.purchase.createdAt.toISOString(),
  days_left: l.expiryDate ? Math.round((utcDay(l.expiryDate) - today) / DAY) : null,
});

const LOT_SELECT = {
  id: true,
  productId: true,
  variantId: true,
  productName: true,
  batchNo: true,
  expiryDate: true,
  quantity: true,
  remainingQty: true,
  unitCost: true,
  sellingPrice: true,
  purchaseId: true,
  purchase: { select: { referenceNumber: true, createdAt: true, supplier: { select: { name: true } } } },
} as const;

/**
 * Lots with stock left in them, by how close they are to expiry.
 *
 * ⚠️ Only lots are listed, never products: a shop's stock from before tracking
 * began has no expiry date to judge, and showing it as "no expiry" would read
 * as "never expires".
 */
export async function loadInventoryHealth(
  shopId: string,
  opts: { tracksLots: boolean; expiryDays?: number | null; deadDays?: number; now?: Date },
): Promise<InventoryHealth> {
  const now = opts.now ?? new Date();
  const today = utcDay(now);
  const expiryDays = Math.max(1, opts.expiryDays ?? DEFAULT_EXPIRY_DAYS);
  const deadDays = Math.max(1, opts.deadDays ?? DEFAULT_DEAD_DAYS);

  const [expiring, expired, dead, gaps] = await Promise.all([
    opts.tracksLots
      ? prisma.purchaseItem.findMany({
          where: {
            purchase: { shopId },
            remainingQty: { gt: 0 },
            expiryDate: { gte: new Date(today), lte: new Date(today + expiryDays * DAY) },
          },
          orderBy: [{ expiryDate: "asc" }],
          select: LOT_SELECT,
          take: 300,
        })
      : Promise.resolve([]),
    opts.tracksLots
      ? prisma.purchaseItem.findMany({
          where: { purchase: { shopId }, remainingQty: { gt: 0 }, expiryDate: { lt: new Date(today) } },
          orderBy: [{ expiryDate: "asc" }],
          select: LOT_SELECT,
          take: 300,
        })
      : Promise.resolve([]),
    deadStock(shopId, new Date(today - deadDays * DAY), today),
    opts.tracksLots ? stockGaps(shopId) : Promise.resolve([]),
  ]);

  return {
    expiring: expiring.map((l) => toLotRow(l, today)),
    expired: expired.map((l) => toLotRow(l, today)),
    dead,
    gaps,
    expiry_days: expiryDays,
    dead_days: deadDays,
    tracks_lots: opts.tracksLots,
  };
}

/**
 * Stock sitting on the shelf that nothing has taken out since `since`.
 *
 * ⚠️ "Out" is `quantity < 0` on the movement ledger, which holds only because
 * `delta` and `quantity` always share a sign at every applyStockMovement call
 * site. That invariant was broken once (edited bills wrote `sale +qty`), and
 * if it breaks again this report quietly calls moving stock dead.
 */
async function deadStock(shopId: string, since: Date, today: number): Promise<DeadRow[]> {
  const rows = await prisma.$queryRaw<
    { product_id: string; variant_id: string | null; name: string; stock: Prisma.Decimal; last_out: Date | null }[]
  >`
    WITH holders AS (${HOLDERS(shopId)})
    SELECT h.product_id, h.variant_id, h.name, h.stock, MAX(m.created_at) AS last_out
      FROM holders h
      LEFT JOIN "inventory_movements" m
        ON m.product_id = h.product_id
       AND m.variant_id IS NOT DISTINCT FROM h.variant_id
       AND m.quantity < 0
     WHERE h.stock > 0
     GROUP BY h.product_id, h.variant_id, h.name, h.stock
    HAVING MAX(m.created_at) IS NULL OR MAX(m.created_at) < ${since}
     ORDER BY h.stock DESC
     LIMIT 200
  `;
  return rows.map((r) => ({
    product_id: r.product_id,
    variant_id: r.variant_id,
    name: r.name,
    stock: Number(r.stock),
    last_out: r.last_out ? r.last_out.toISOString() : null,
    days_idle: r.last_out ? Math.round((today - utcDay(r.last_out)) / DAY) : null,
  }));
}

/**
 * Where stock and the lot ledger disagree.
 *
 * This is the reconcile figure, on screen: a positive gap is stock no purchase
 * accounts for (an opening balance, a physical count, a production batch, or
 * anything bought before tracking began), a negative one is lots holding more
 * than the shelf does. Neither is an error by itself — it is the number a shop
 * should be able to see rather than discover.
 *
 * ⚠️ `IS NOT DISTINCT FROM` matches the variant, because a plain product's
 * lots carry a NULL variant and `=` never matches NULL.
 */
async function stockGaps(shopId: string): Promise<GapRow[]> {
  const rows = await prisma.$queryRaw<
    { product_id: string; variant_id: string | null; name: string; stock: Prisma.Decimal; allocated: Prisma.Decimal }[]
  >`
    WITH lots AS (
      SELECT pi.product_id, pi.variant_id, SUM(pi.remaining_qty) AS rem
        FROM "purchase_items" pi
        JOIN "purchases" pu ON pu.id = pi.purchase_id
       WHERE pu.shop_id = ${shopId}::uuid AND pi.remaining_qty IS NOT NULL
       GROUP BY pi.product_id, pi.variant_id
    ),
    holders AS (${HOLDERS(shopId)})
    SELECT h.product_id, h.variant_id, h.name, h.stock, COALESCE(l.rem, 0) AS allocated
      FROM holders h
      LEFT JOIN lots l
        ON l.product_id = h.product_id AND l.variant_id IS NOT DISTINCT FROM h.variant_id
     WHERE h.stock <> COALESCE(l.rem, 0)
     ORDER BY ABS(h.stock - COALESCE(l.rem, 0)) DESC
     LIMIT 200
  `;
  return rows.map((r) => ({
    product_id: r.product_id,
    variant_id: r.variant_id,
    name: r.name,
    stock: Number(r.stock),
    allocated: Number(r.allocated),
  }));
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
