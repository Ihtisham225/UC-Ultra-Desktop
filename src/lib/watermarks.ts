/**
 * Pull watermarks are kept PER STORE.
 *
 * ⚠️ They used to be one per table for the whole terminal. Switching store
 * then asked the server for the new store's rows changed since the last pull
 * of the OLD store, so everything the new store held from before that moment
 * never came down — a branch looked emptier on the till than it really was.
 *
 * The key is `<shopId>|<table>`. A key that is just `<table>` is the old shared
 * watermark: it is only trusted for a terminal signed in to ONE store (then it
 * can only have been that store's), and it is dropped the first time the store
 * saves its own. Anywhere else the store pulls from nothing once, which is
 * also what heals a till that was missing rows.
 */

const SESSION_KEY = 'ucu.device.session'

export function watermarkKey(shopId: string, table: string): string {
  return `${shopId}|${table}`
}

/** Whether a sync_state key belongs to this store (or is an old shared one). */
export function isWatermarkOf(key: string, shopId: string): boolean {
  return key.startsWith(`${shopId}|`)
}

export function isLegacyWatermark(key: string): boolean {
  return !key.includes('|')
}

/** The store the device token is scoped to, i.e. the one a pull returns. */
export function syncShop(): { shopId: string; onlyShop: boolean } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as { currentShopId?: string; shops?: unknown[] }
    if (!s.currentShopId) return null
    return { shopId: s.currentShopId, onlyShop: (s.shops?.length ?? 0) <= 1 }
  } catch {
    return null
  }
}
