/**
 * syncEngine.ts — Two-way sync between IndexedDB and the UC Ultra backend
 * (Next.js on ucultra.com), via apiClient.
 *
 * Pull: batch-fetch rows newer than each table's watermark, upsert locally.
 * Push: drain sync_queue in one request; the server resolves conflicts
 *       (last-write-wins) and runs stock/inventory logic for sale/purchase
 *       items, returning any server-newer rows to apply locally.
 */

import { syncPush, syncPull, getToken, type PushOp } from './apiClient'
import { getSession } from './deviceSession'
import { ofOpenShop } from './queueShop'
import { onServerWrite } from './serverWrites'
import { onQueued } from './queueSignal'
import { ACTIVE_MS, IDLE_AFTER_MS, QUIET_AFTER_MS, nextSyncDelay } from './syncSchedule'
import { mustWipe, rememberResetAt, storedResetAt } from './resetMarker'
import { syncShop } from './watermarks'
import {
  purgeLocalChildren,
  pruneLocalRows,
  pruneOrphanChildren,
  SYNC_TABLES,
  getAllQueued,
  wipeLocalShop,
  removeFromQueue,
  bulkUpsertLocal,
  getLastPulledAt,
  setLastPulledAt,
  hasLocalShopRows,
  notifyChange,
  getById,
  deleteLocal,
} from './localDb'
import { rememberKhataLocks } from './khataLocks'
import { LINE_PARENTS, orphanedLines } from './unsentLines'

// ─── Pull ───────────────────────────────────────────────────────────────────

/**
 * Rows uploaded while the current pull was in flight. The pull's live-id list
 * was read from the server BEFORE they landed, so without this the prune step
 * would drop a row this till had only just uploaded (it comes back on the next
 * pull, but a ledger row vanishing for a moment looks like lost money).
 */
const pushedDuringPull = new Set<string>()

export async function pullAll() {
  pushedDuringPull.clear()
  // Gather THIS store's watermark for each table (lib/watermarks) and fetch
  // all changes in one request.
  const scope = syncShop()
  const shopId = scope?.shopId ?? null
  const tables = await Promise.all(
    SYNC_TABLES.map(async (table) => ({ table, since: await getLastPulledAt(table, shopId, !!scope?.onlyShop) })),
  )

  const { changes, serverTime, liveIds, liveShopId, dataResetAt, khataLocks } = await syncPull(tables)
  if (khataLocks && liveShopId) rememberKhataLocks(liveShopId, khataLocks)
  // The store was switched while this pull was in flight: the rows are still
  // right (each carries its shop_id), but these watermarks belong to the
  // store the token now names — and its next pull will fetch them itself.
  const watermarksFor = liveShopId && shopId && liveShopId !== shopId ? undefined : (liveShopId ?? shopId)

  // The owner cleared this store since the terminal last looked: everything it
  // holds for the shop is from before, so drop it and pull again from nothing.
  // This pull's own changes are thrown away with it — the re-pull fetches them.
  if (liveShopId && dataResetAt) {
    // A store pulled from nothing has nothing stale — unless the terminal
    // already holds its rows (they came down under the old shared watermarks).
    const fresh = tables.every((t) => !t.since) && !(await hasLocalShopRows(liveShopId))
    if (mustWipe(dataResetAt, storedResetAt(liveShopId), fresh)) {
      await wipeLocalShop(liveShopId)
      rememberResetAt(liveShopId, dataResetAt)
      for (const table of SYNC_TABLES) notifyChange(table)
      return pullAll()
    }
    rememberResetAt(liveShopId, dataResetAt)
  }

  // ⚠️ A corrected bill REPLACES its lines and tenders, so the server's set is
  // the whole truth for that sale. Upserting alone would leave the rows it
  // removed sitting locally — which is how a bill showed its old total beside
  // a tender that had already been deleted. The stale children go first.
  const changedSaleIds = new Set(
    (changes['sales'] ?? []).map((r) => String((r as { id?: unknown }).id ?? '')).filter(Boolean),
  )
  if (changedSaleIds.size > 0) {
    for (const child of ['sale_items', 'sale_payments'] as const) {
      await purgeLocalChildren(child, 'sale_id', changedSaleIds)
    }
  }
  // The same for a purchase or a return edited on the server: its lines were
  // replaced, and the new set arrives in this very pull (they follow the
  // parent's clock). Without this an edited purchase showed its old lines AND
  // its new ones, and the landed cost behind every margin counted both.
  const idsOf = (table: string) =>
    new Set((changes[table] ?? []).map((r) => String((r as { id?: unknown }).id ?? '')).filter(Boolean))
  const changedPurchaseIds = idsOf('purchases')
  const changedReturnIds = idsOf('sale_returns')
  if (changedPurchaseIds.size > 0 && (changes['purchase_items'] ?? []).length > 0) {
    await purgeLocalChildren('purchase_items', 'purchase_id', changedPurchaseIds)
  }
  if (changedReturnIds.size > 0 && (changes['sale_return_items'] ?? []).length > 0) {
    await purgeLocalChildren('sale_return_items', 'return_id', changedReturnIds)
  }

  for (const table of SYNC_TABLES) {
    const rows = changes[table] ?? []
    if (rows.length > 0) {
      await bulkUpsertLocal(table, rows)
      notifyChange(table)
    }
    // Watermark = server time captured before the queries (safe against skew).
    if (watermarksFor !== undefined) await setLastPulledAt(table, serverTime, watermarksFor)
  }
  if (changedSaleIds.size > 0) {
    notifyChange('sale_items')
    notifyChange('sale_payments')
  }

  // ⚠️ Upserting alone never removes a row the server deleted, so a catalogue
  // re-imported under fresh ids left every product on the till twice — and a
  // sale rung up against the stale card moved no stock on the server. The
  // server names every live catalogue id; drop the rest of this shop's.
  //
  // This runs AFTER the upserts, and pushAll has already run before pullAll, so
  // anything created offline has reached the server and is in the live set.
  // Whatever a failed push left in the queue is kept regardless.
  if (liveIds && liveShopId) {
    const queued = await getAllQueued()
    for (const [table, ids] of Object.entries(liveIds)) {
      const keep = new Set(queued.filter((q) => q.table === table).map((q) => q.recordId))
      for (const k of pushedDuringPull) if (k.startsWith(`${table}:`)) keep.add(k.slice(table.length + 1))
      const removed = await pruneLocalRows(table, liveShopId, new Set(ids), keep)
      if (removed > 0) notifyChange(table)
    }
    // A deleted purchase or return takes its lines with it.
    for (const [parent, child, fk] of [
      ['purchases', 'purchase_items', 'purchase_id'],
      ['sale_returns', 'sale_return_items', 'return_id'],
    ] as const) {
      const live = liveIds[parent]
      if (!live) continue
      const keep = new Set(queued.filter((q) => q.table === parent).map((q) => q.recordId))
      for (const k of pushedDuringPull) if (k.startsWith(`${parent}:`)) keep.add(k.slice(parent.length + 1))
      const removed = await pruneOrphanChildren(child, fk, liveShopId, new Set(live), keep)
      if (removed > 0) notifyChange(child)
    }
  }
}

// ─── Push ───────────────────────────────────────────────────────────────────

/** The upload in flight. Uploads never overlap each other… */
let pushing: Promise<void> | null = null

/**
 * …but they do NOT wait behind a download. ⚠️ The sync used to hold one lock
 * for upload-then-download, so on a weak line a bill rung up while a pull was
 * crawling sat in the queue until that pull finished — minutes — even though
 * the upload itself is small and the counter was waiting for its number.
 */
async function runPush(): Promise<void> {
  while (pushing) await pushing.catch(() => {})
  const run = pushAll()
  pushing = run
  try {
    await run
  } finally {
    if (pushing === run) pushing = null
  }
}

export async function pushAll() {
  // ⚠️ In the order the rows were written. IndexedDB hands the queue back
  // sorted by its key (table:recordId:…) — random uuid order — and the server
  // numbers offline bills in the order they arrive (SHAMSHER CORPORATION's
  // power cut: 525, 524, 526, 532…). The server sorts too; this is the belt.
  // ⚠️ Only the open branch's: the token names one store, and rows still waiting
  // from another used to be written into this one. They stay queued until that
  // branch is open again (the server refuses them too).
  const openShop = getSession()?.currentShopId
  const queue = (await getAllQueued())
    .filter((q) => ofOpenShop(q, openShop))
    .sort((a, b) => (a.queuedAt ?? 0) - (b.queuedAt ?? 0))
  if (queue.length === 0) return

  const ops: PushOp[] = queue.map((q) => ({
    table: q.table,
    recordId: q.recordId,
    op: q.op,
    payload: q.payload,
  }))

  const { results, pulled } = await syncPush(ops)

  // Remove every op the server accepted; keep only genuine failures for retry.
  const qidByKey = new Map(queue.map((q) => [`${q.table}:${q.recordId}`, q.qid]))
  for (const r of results) {
    const failed = r.status.startsWith('error') || r.status === 'parent-missing'
    if (failed) continue
    const qid = qidByKey.get(`${r.table}:${r.recordId}`)
    if (qid) await removeFromQueue(qid)
    pushedDuringPull.add(`${r.table}:${r.recordId}`)
  }

  // A purchase's (or return's) lines refused because the purchase is gone —
  // deleted while they were still waiting to upload. If this till no longer
  // holds the purchase either, they can never land: drop them, or they are
  // re-sent and refused on every upload for good (lib/unsentLines).
  const refused = results.filter((r) => r.status === 'parent-missing' && LINE_PARENTS[r.table])
  if (refused.length > 0) {
    const remaining = await getAllQueued()
    const held = new Set<string>()
    for (const r of refused) {
      const op = queue.find((q) => q.table === r.table && q.recordId === r.recordId)
      const link = LINE_PARENTS[r.table]
      const parentId = String(op?.payload?.[link.fk] ?? '')
      if (parentId && (await getById(link.parent, parentId))) held.add(`${link.parent}:${parentId}`)
    }
    for (const op of orphanedLines(refused, remaining, (t, id) => held.has(`${t}:${id}`))) {
      await removeFromQueue(op.qid)
      await deleteLocal(op.table, op.recordId, false)
      notifyChange(op.table)
    }
  }

  // Apply any server-newer rows the push returned (LWW conflicts).
  for (const table of Object.keys(pulled)) {
    const rows = pulled[table] ?? []
    if (rows.length > 0) {
      await bulkUpsertLocal(table, rows)
      notifyChange(table)
    }
  }
}

// ─── Full sync ───────────────────────────────────────────────────────────────

const synced = new Set<() => void>()

/**
 * Called after every successful sync. Other server reads that should stay
 * current (the shop's settings) ride on it, so they reach the database only
 * when the sync already has — never on a timer of their own.
 */
export function onSynced(fn: () => void): () => void {
  synced.add(fn)
  return () => { synced.delete(fn) }
}

/** The sync currently in flight, so callers can wait on it instead of racing. */
let current: Promise<void> | null = null

function startSync(): Promise<void> {
  const run = (async () => {
    try {
      await runPush()
      await pullAll()
      for (const fn of synced) {
        try { fn() } catch { /* a listener must never break the sync */ }
      }
    } catch (e) {
      console.warn('[sync] syncAll failed:', e)
    }
  })()
  current = run
  void run.finally(() => { if (current === run) current = null })
  return run
}

/**
 * Best-effort sync. Skips outright when one is already running — right for the
 * background loop, which only cares that a sync happens soon.
 */
export async function syncAll(): Promise<void> {
  if (current || !navigator.onLine || !getToken()) return
  return startSync()
}

/**
 * Wait for whatever is in flight, then run a sync guaranteed to include
 * everything queued up to this moment.
 *
 * Anything whose next step depends on the server having its rows must use this
 * and not syncAll(). syncAll() returns instantly while the background loop
 * is mid-sync, so the caller would carry on against rows that had never been
 * pushed — which is how a till asking for its server-issued order number got
 * told the sale did not exist, and kept the provisional code on the slip.
 * Waiting on the in-flight run alone is not enough either: it may have
 * snapshotted the queue before these rows were written.
 */
export async function syncNow(): Promise<void> {
  if (!navigator.onLine || !getToken()) return
  if (current) await current.catch(() => {})
  return startSync()
}

/**
 * Upload what this till has queued — no download. Waits only for an upload
 * already in flight (two must not race), never for a download, and asks for
 * the full sync (the pull) to follow in the background.
 *
 * ⚠️ A screen that needs its own rows on the server (a bill's order number, a
 * payment receipt's number) used to call syncNow(), which also DOWNLOADS every
 * table — on a weak line that alone took minutes, with the counter waiting.
 * The upload is the only part that screen needs.
 *
 * Callers that wait on this should wrap it in withinDeadline (lib/connectivity)
 * so a slow line never holds the counter: the upload carries on regardless.
 */
export async function pushNow(): Promise<void> {
  if (!navigator.onLine || !getToken()) return
  try {
    await runPush()
  } catch (e) {
    console.warn('[sync] pushNow failed:', e)
  }
  requestSync(500)
}

// ─── Sync right after a server write ────────────────────────────────────────

let requested: ReturnType<typeof setTimeout> | null = null
/** When the pending request fires — a sooner request replaces a later one. */
let requestedFor = 0

/**
 * Pull as soon as possible after the server changed something. Calls within a
 * moment of each other collapse into one sync (a save that runs three actions
 * back to back pulls once), and it waits for a sync already in flight rather
 * than being skipped by it — the in-flight one may have read the server before
 * this write landed.
 */
export function requestSync(delayMs = 150): void {
  const due = Date.now() + delayMs
  if (requested && requestedFor <= due) return
  if (requested) clearTimeout(requested)
  requestedFor = due
  requested = setTimeout(() => {
    requested = null
    void syncNow().catch(() => {})
  }, delayMs)
}

// ─── Background sync loop ───────────────────────────────────────────────────

/** A till's own write is sent this soon after it is queued (a burst sends once). */
const QUEUED_WRITE_DELAY_MS = 2_000

let loopRunning = false

/**
 * Keeps this till in step with the server and the other tills. The PACE follows
 * whether anyone is using it (see syncSchedule.ts — fast while in use, slow
 * when quiet, stopped when idle, minimised, locked or asleep), because every
 * pull keeps the shared Neon database awake. Its own writes don't wait for the
 * pace: they go out within seconds of being made.
 */
export function startSyncLoop(getShopId: () => string | null, activeMs = ACTIVE_MS) {
  if (loopRunning) return
  loopRunning = true

  let timer: ReturnType<typeof setTimeout> | null = null
  let lastRun = 0
  let lastActivity = Date.now()
  let away = false

  const run = () => {
    lastRun = Date.now()
    // Only sync when signed in (device token present) with an active shop.
    if (getShopId() && getToken()) syncAll().catch(() => {})
  }

  const delay = () => nextSyncDelay({
    now: Date.now(),
    lastActivity,
    hidden: document.visibilityState === 'hidden',
    away,
    activeMs,
  })

  // Wake for the next sync, or at the moment the till goes quiet or idle,
  // whichever is first — so a change of pace takes effect on time rather than
  // after one more sync at the old pace.
  const schedule = () => {
    if (timer) clearTimeout(timer)
    timer = null
    const d = delay()
    if (d === null) return // paused until someone comes back
    const now = Date.now()
    const candidates = [Math.max(lastRun + d, now)]
    for (const edge of [lastActivity + QUIET_AFTER_MS, lastActivity + IDLE_AFTER_MS]) {
      if (edge > now) candidates.push(edge)
    }
    timer = setTimeout(tick, Math.min(...candidates) - now)
  }

  const tick = () => {
    timer = null
    const d = delay()
    if (d === null) return
    if (Date.now() >= lastRun + d) run()
    schedule()
  }

  // Back from quiet or paused: catch up now (unless a sync just ran), then
  // carry on at the active pace.
  const wake = () => {
    if (Date.now() - lastRun >= activeMs) run()
    schedule()
  }

  const onActivity = () => {
    const wasSlow = delay() !== activeMs
    lastActivity = Date.now()
    if (wasSlow) wake()
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') onActivity()
    else schedule() // minimised / hidden to the tray: pause
  }

  const onOnline = () => { run(); schedule() }

  // ⚠️ The background tick alone left a save made through the server (a
  // purchase, a return, a cheque) invisible in the offline store for up to half
  // a minute — longer behind a slow sync — while the web showed it at once.
  const stopWrites = onServerWrite(() => {
    if (getShopId() && getToken()) requestSync()
  })
  // This till's own bills, payments and edits: sent within seconds, not on the
  // next background sync (which may now be 15 minutes away, or paused).
  const stopQueued = onQueued(() => {
    if (getShopId() && getToken()) requestSync(QUEUED_WRITE_DELAY_MS)
  })
  // The computer locking or going to sleep pauses; unlocking or waking catches up.
  const stopPower = window.electronAPI?.onPowerState?.((state) => {
    away = state === 'lock' || state === 'suspend'
    if (away) schedule()
    else onActivity()
  })

  const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
  for (const ev of ACTIVITY) window.addEventListener(ev, onActivity, { capture: true, passive: true })
  window.addEventListener('focus', onActivity)
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)
  run()
  schedule()

  return () => {
    if (timer) clearTimeout(timer)
    timer = null
    loopRunning = false
    stopWrites()
    stopQueued()
    stopPower?.()
    for (const ev of ACTIVITY) window.removeEventListener(ev, onActivity, { capture: true })
    window.removeEventListener('focus', onActivity)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
