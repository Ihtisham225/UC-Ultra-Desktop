/**
 * Whether a queued write belongs to the store that is open.
 *
 * ⚠️ A till used by two branches keeps ONE queue, while the token it uploads
 * with names one store. Rows still waiting when the branch was switched used to
 * go up under the new one's token and land in its books. A row that doesn't say
 * whose it is (queued by an older build) goes, as it always did.
 */
export function ofOpenShop(op: { payload?: Record<string, unknown> | null }, openShopId: string | null | undefined): boolean {
  const own = op.payload?.shop_id
  return typeof own !== 'string' || !own || !openShopId || own === openShopId
}
