/**
 * localDb.ts — IndexedDB as the single source of truth.
 *
 * Schema
 * ──────
 * records      { _table, id, ...row }   — all entity data, keyed by [_table, id]
 * sync_state   { table, lastPulledAt }  — watermark per store and table;
 *                `table` holds `<shopId>|<table>` (lib/watermarks)
 * sync_queue   { qid, table, recordId, op, payload, queuedAt } — outbound ops
 */

import { localPhone } from './phone'
import { openDB, type IDBPDatabase } from 'idb'
import { announceQueued } from './queueSignal'
import { orphanIds, staleIds } from './prune'
import { isLegacyWatermark, isWatermarkOf, watermarkKey } from './watermarks'

export type SyncOp = 'upsert' | 'delete'

export interface QueueItem {
  qid: string
  table: string
  recordId: string
  op: SyncOp
  payload: Record<string, unknown>
  queuedAt: number
}

export interface SyncState {
  table: string
  lastPulledAt: string | null  // ISO timestamp
}

// Tables the sync engine manages
export const SYNC_TABLES = [
  'products',
  'product_variants',
  'sales',
  'sale_items',
  'sale_payments',
  'money_accounts',
  'customers',
  'patients',
  'expenses',
  'purchases',
  'purchase_items',
  'suppliers',
  'debts',
  // Settlements against a khata. Two-way, so the counter can take money with
  // no line. Insert-once on the server, which recomputes the khata's paid
  // figure from these — never write paid_amount from here.
  'debt_payments',
  // Receipts for khata payments. Two-way: written with an offline payment,
  // numbered by the server when it lands (and handed straight back).
  'payment_receipts',
  'sale_returns',
  // What came back on each return. Pull-only: the P&L takes returned goods'
  // cost off COGS (lib/pnl) and must do it offline too.
  'sale_return_items',
  // Alternate sale units (oil sold by the bottle). Pull-only — edited on the
  // Products page through an online action, but the till needs them offline.
  'product_units',
  // Recipes (cafe shops). Pull-only like product_units — saved through an
  // online action, but a made-to-order sale needs them offline. Pruned by the
  // server's live ids, since a save replaces every line.
  'product_recipe_lines',
  // A customer's own prices (wholesale shops). Pull-only: edited through an
  // online action, but the till must charge them with no connection.
  'customer_prices',
  // Cafe batches. Pull-only (made on the online Production page); the P&L
  // costs a batch-made item from its runs, so they're needed offline.
  'production_runs',
  // Used in the shop / wasted. Pull-only (recorded on the online page); the
  // P&L shows them as their own lines, so they're needed offline.
  'stock_write_offs',
  // Shelves and racks. Pull-only like product_units: the till shows where a
  // product is kept offline, but places are edited through online actions.
  'storage_locations',
  // The vehicle register. Two-way: a terminal with no connection still takes
  // the car's details at the counter and pushes them with the sale.
  'oil_changes',
  // The vehicle register. Two-way, so the counter can pick a car — and
  // register one that just drove in — with no connection.
  'vehicles',
] as const

export type SyncTable = typeof SYNC_TABLES[number]

let _db: IDBPDatabase | null = null

export async function getLocalDb() {
  if (_db) return _db
  _db = await openDB('uc-ultra-local', 1, {
    upgrade(db) {
      // Generic entity store: composite key [_table, id]
      const records = db.createObjectStore('records', { keyPath: ['_table', 'id'] })
      records.createIndex('byTable', '_table')
      records.createIndex('byTableShop', ['_table', 'shop_id'])

      db.createObjectStore('sync_state', { keyPath: 'table' })

      const queue = db.createObjectStore('sync_queue', { keyPath: 'qid' })
      queue.createIndex('byTable', 'table')
    },
  })
  return _db
}

// ─── Records ───────────────────────────────────────────────────────────────

export async function getAll<T>(table: string, shopId: string): Promise<T[]> {
  const db = await getLocalDb()
  const all = await db.getAllFromIndex('records', 'byTableShop', [table, shopId])
  return all as T[]
}

export async function getById<T>(table: string, id: string): Promise<T | null> {
  const db = await getLocalDb()
  const rec = await db.get('records', [table, id])
  return (rec as T) ?? null
}

/** Upsert a record locally. Pass enqueue=true to add to outbound sync queue. */
export async function upsertLocal(
  table: string,
  record: Record<string, unknown>,
  enqueue: boolean,
) {
  const db = await getLocalDb()
  // A +92 number is kept as 03…, as the server keeps it (lib/phone-fields there).
  const row = { ...record }
  for (const k of ['phone', 'patient_phone', 'seller_phone', 'customer_phone']) {
    if (typeof row[k] === 'string') row[k] = localPhone(row[k] as string)
  }
  const entry = { ...row, _table: table }
  await db.put('records', entry)
  if (enqueue) {
    await enqueueOp(table, record.id as string, 'upsert', row)
  }
}

/** Bulk-upsert from server (no queue — these are already on the server). */
export async function bulkUpsertLocal(table: string, records: Record<string, unknown>[]) {
  const db = await getLocalDb()
  const tx = db.transaction('records', 'readwrite')
  for (const r of records) {
    await tx.store.put({ ...r, _table: table })
  }
  await tx.done
}

export async function deleteLocal(table: string, id: string, enqueue: boolean) {
  const db = await getLocalDb()
  // Whose it was goes with the delete, so it waits for its own branch (lib/queueShop).
  const shop_id = enqueue ? (await db.get('records', [table, id]))?.shop_id : undefined
  await db.delete('records', [table, id])
  if (enqueue) {
    await enqueueOp(table, id, 'delete', shop_id ? { id, shop_id } : { id })
  }
}

// ─── Sync state ────────────────────────────────────────────────────────────

/**
 * This store's watermark for a table. `adoptLegacy` lets a terminal signed in
 * to one store carry on from the old shared watermark (lib/watermarks).
 */
export async function getLastPulledAt(
  table: string,
  shopId: string | null = null,
  adoptLegacy = false,
): Promise<string | null> {
  const db = await getLocalDb()
  if (shopId) {
    const own: SyncState | undefined = await db.get('sync_state', watermarkKey(shopId, table))
    if (own) return own.lastPulledAt ?? null
    if (!adoptLegacy) return null
  }
  const legacy: SyncState | undefined = await db.get('sync_state', table)
  return legacy?.lastPulledAt ?? null
}

export async function setLastPulledAt(table: string, ts: string, shopId: string | null = null) {
  const db = await getLocalDb()
  if (!shopId) {
    await db.put('sync_state', { table, lastPulledAt: ts })
    return
  }
  const tx = db.transaction('sync_state', 'readwrite')
  await tx.store.put({ table: watermarkKey(shopId, table), lastPulledAt: ts })
  // The shared one has been taken over by this store; no other store may use it.
  await tx.store.delete(table)
  await tx.done
}

/** Whether the terminal holds any rows of this store (any table). */
export async function hasLocalShopRows(shopId: string): Promise<boolean> {
  const db = await getLocalDb()
  for (const table of SYNC_TABLES) {
    if ((await db.countFromIndex('records', 'byTableShop', [table, shopId])) > 0) return true
  }
  return false
}

// ─── Sync queue ────────────────────────────────────────────────────────────

async function enqueueOp(
  table: string,
  recordId: string,
  op: SyncOp,
  payload: Record<string, unknown>,
) {
  const db = await getLocalDb()
  // Replace any existing queued op for the same record (last write wins locally)
  const existing = await db.getAllFromIndex('sync_queue', 'byTable', table)
  const prev = existing.find((q) => q.recordId === recordId)
  if (prev) await db.delete('sync_queue', prev.qid)

  const qid = `${table}:${recordId}:${Date.now()}`
  await db.put('sync_queue', { qid, table, recordId, op, payload, queuedAt: Date.now() })
  announceQueued()
}

export async function getAllQueued(): Promise<QueueItem[]> {
  const db = await getLocalDb()
  return db.getAll('sync_queue')
}

export async function removeFromQueue(qid: string) {
  const db = await getLocalDb()
  await db.delete('sync_queue', qid)
}

export async function queueCount(): Promise<number> {
  const db = await getLocalDb()
  return db.count('sync_queue')
}

// ─── Change notification ───────────────────────────────────────────────────

const channel = typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('uc-ultra-local-changes')
  : null

/**
 * ⚠️ BroadcastChannel does NOT deliver a message back to the context that
 * posted it — by spec it only reaches OTHER browsing contexts. The app holds
 * one channel for the whole window, so a page that wrote a row never heard its
 * own notification: the screen that just saved a ledger entry, a payment or a
 * purchase went on showing the old list until it was reloaded by hand.
 *
 * Subscribers are therefore kept in-process and called directly, with the
 * channel still used to reach any other window.
 */
const listeners = new Set<(table: string) => void>()

export function notifyChange(table: string) {
  for (const cb of [...listeners]) {
    try {
      cb(table)
    } catch {
      /* one bad subscriber must not stop the rest being told */
    }
  }
  channel?.postMessage({ table })
}

export function onLocalChange(cb: (table: string) => void): () => void {
  listeners.add(cb)
  const handler = (e: MessageEvent) => cb(e.data.table)
  channel?.addEventListener('message', handler)
  return () => {
    listeners.delete(cb)
    channel?.removeEventListener('message', handler)
  }
}

/**
 * Drop every locally-held child row belonging to the given parents.
 *
 * Used before applying a pull that carries a replaced set: a corrected bill
 * rewrites its lines and tenders, and an upsert alone would leave the removed
 * ones behind, so the bill would read with both the old and the new.
 */
/**
 * Drop this shop's cached `table` rows that the server no longer has.
 * The decision lives in `staleIds` (lib/prune.ts); this only does the I/O.
 * Reading through the `byTableShop` index means another shop's rows are never
 * even visited, and `staleIds` checks the shop again besides.
 */
export async function pruneLocalRows(
  table: string,
  shopId: string,
  liveIds: ReadonlySet<string>,
  keepIds: ReadonlySet<string>,
): Promise<number> {
  const db = await getLocalDb()
  const tx = db.transaction('records', 'readwrite')
  const store = tx.objectStore('records')
  const rows = (await store.index('byTableShop').getAll([table, shopId])) as Record<string, unknown>[]
  const doomed = staleIds(rows, shopId, liveIds, keepIds)
  for (const id of doomed) await store.delete([table, id])
  await tx.done
  return doomed.length
}

/** Drop this shop's cached children whose parent the server no longer has. */
export async function pruneOrphanChildren(
  table: string,
  fkField: string,
  shopId: string,
  liveParentIds: ReadonlySet<string>,
  keepParentIds: ReadonlySet<string>,
): Promise<number> {
  const db = await getLocalDb()
  const tx = db.transaction('records', 'readwrite')
  const store = tx.objectStore('records')
  const rows = (await store.index('byTableShop').getAll([table, shopId])) as Record<string, unknown>[]
  const doomed = orphanIds(rows, fkField, shopId, liveParentIds, keepParentIds)
  for (const id of doomed) await store.delete([table, id])
  await tx.done
  return doomed.length
}

export async function purgeLocalChildren(
  table: string,
  fkField: string,
  parentIds: Set<string>,
) {
  if (parentIds.size === 0) return
  const db = await getLocalDb()
  const tx = db.transaction('records', 'readwrite')
  const store = tx.objectStore('records')
  let cursor = await store.openCursor()
  const doomed: IDBValidKey[] = []
  while (cursor) {
    const v = cursor.value as Record<string, unknown>
    if (v._table === table && parentIds.has(String(v[fkField] ?? ''))) {
      doomed.push(cursor.primaryKey)
    }
    cursor = await cursor.continue()
  }
  for (const key of doomed) await store.delete(key)
  await tx.done
}

/**
 * Forget everything this terminal holds for one shop: its rows, its queued
 * writes, and every pull watermark — used after the owner cleared the store
 * (lib/resetMarker), so the next pull starts from nothing.
 *
 * Child rows pulled from the server carry the shop's id (the pull stamps it);
 * the few written locally without one are left, and are harmless — nothing
 * reaches them once their parent is gone. Queued writes are dropped because the
 * server discards anything made before the clear anyway. Another shop's rows
 * and queue are untouched, and so are its watermarks (they are per store).
 */
export async function wipeLocalShop(shopId: string): Promise<void> {
  const db = await getLocalDb()
  const tx = db.transaction(['records', 'sync_queue', 'sync_state'], 'readwrite')
  const records = tx.objectStore('records')
  let cursor = await records.openCursor()
  while (cursor) {
    if ((cursor.value as Record<string, unknown>).shop_id === shopId) await cursor.delete()
    cursor = await cursor.continue()
  }
  const queue = tx.objectStore('sync_queue')
  for (const q of (await queue.getAll()) as QueueItem[]) {
    if ((q.payload as Record<string, unknown> | undefined)?.shop_id === shopId) await queue.delete(q.qid)
  }
  const state = tx.objectStore('sync_state')
  for (const key of (await state.getAllKeys()) as string[]) {
    if (isWatermarkOf(key, shopId) || isLegacyWatermark(key)) await state.delete(key)
  }
  await tx.done
}
