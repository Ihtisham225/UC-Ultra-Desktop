/**
 * Lines of a purchase (or a return) that are still in this till's upload queue.
 *
 * ⚠️ Tech Town Swat, 2026-12-21: a new purchase was saved on the till, but for
 * half an hour every server refused purchase lines (a schema change left them
 * with a stale query plan — fixed on the web in lib/prisma). The purchase
 * itself arrived, its four lines did not, and the screens that read it from
 * the server showed it EMPTY: the voucher printed no products, and Edit opened
 * a form with no lines. The owner deleted it, which left the lines queued
 * forever — the server answers "parent-missing" to each on every upload.
 *
 * So a screen that reads a purchase from the server first asks whether its
 * lines are still here, and says so instead of showing an empty purchase; and
 * a line whose purchase is gone everywhere is dropped from the queue.
 *
 * Pure (no IndexedDB), so the rules can be tested.
 */

export interface QueuedOp {
  qid: string
  table: string
  recordId: string
  op: string
  payload: Record<string, unknown>
}

/** Child table → its parent table and the column that names the parent. */
export const LINE_PARENTS: Record<string, { parent: string; fk: string }> = {
  purchase_items: { parent: 'purchases', fk: 'purchase_id' },
  sale_return_items: { parent: 'sale_returns', fk: 'return_id' },
}

/** Queued uploads of one parent's lines. */
export function unsentLines(queue: readonly QueuedOp[], childTable: string, parentId: string): QueuedOp[] {
  const link = LINE_PARENTS[childTable]
  if (!link) return []
  return queue.filter(
    (q) => q.table === childTable && q.op === 'upsert' && String(q.payload?.[link.fk] ?? '') === parentId,
  )
}

/**
 * Queued lines the server refused because their parent doesn't exist, whose
 * parent this till no longer has either — not in its store and not waiting to
 * upload. Those were deleted (on the server, or pruned here after a delete)
 * and can never land.
 *
 * A line whose parent is still here is kept: the parent may simply not have
 * reached the server yet, and the next upload will carry both.
 */
export function orphanedLines(
  refused: readonly { table: string; recordId: string; status: string }[],
  queue: readonly QueuedOp[],
  parentHeldLocally: (parentTable: string, parentId: string) => boolean,
): QueuedOp[] {
  const byKey = new Map(queue.map((q) => [`${q.table}:${q.recordId}`, q]))
  const queuedParents = new Set(queue.map((q) => `${q.table}:${q.recordId}`))
  const out: QueuedOp[] = []
  for (const r of refused) {
    if (r.status !== 'parent-missing') continue
    const link = LINE_PARENTS[r.table]
    if (!link) continue
    const op = byKey.get(`${r.table}:${r.recordId}`)
    if (!op) continue
    const parentId = String(op.payload?.[link.fk] ?? '')
    if (!parentId) continue
    if (queuedParents.has(`${link.parent}:${parentId}`)) continue
    if (parentHeldLocally(link.parent, parentId)) continue
    out.push(op)
  }
  return out
}
