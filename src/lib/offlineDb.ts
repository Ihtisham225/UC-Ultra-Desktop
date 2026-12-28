import { openDB, type IDBPDatabase } from 'idb'

export interface CachedProduct {
  id: string
  name: string
  barcode: string | null
  /** Matched by the scanner when no barcode is (lib/barcode-wedge). */
  sku?: string | null
  price: number
  /** The normal price while a discount is in force (lib/discount); null/absent = none. */
  list_price?: number | null
  /** What a wholesale customer pays (lib/price-levels); null/absent = none. */
  wholesale_price?: number | null
  stock: number
  shop_id: string
  imei1?: string | null
  imei2?: string | null
  tracks_imei?: boolean
  expiry_date?: string | null
  batch_no?: string | null
  generic_name?: string | null
  shelf_location?: string | null
  is_service?: boolean
  is_lab_test?: boolean
  /** Hospitals: a procedure, and what one of it uses (lib/used-items). */
  is_procedure?: boolean
  uses?: import('@/lib/used-items').TillUse[]
  /** A deal / combo (cafe recipes) — marked on the till's card. */
  is_deal?: boolean
  /** Photo / colour to spot it by — only set while the shop has the switch on. */
  image_url?: string | null
  color?: string | null
  /** Cloth shops: the price of one suit and its metres (lib/cloth). */
  suit_price?: number | null
  suit_meters?: number | null
  /** "auto" = worked out from the metre price, this % and the category's metres. */
  suit_pricing?: string | null
  suit_percent?: number | null
  category_id?: string | null
  /** What stock is counted in — the unit a bare quantity means. */
  unit?: string | null
  /** Other units it can be billed in, e.g. a 4-litre bottle of a litre oil. */
  units?: { id: string; name: string; factor: number }[]
  variants: CachedVariant[]
  _syncedAt: number
}

export interface CachedVariant {
  id: string
  product_id: string
  name: string
  sku: string | null
  barcode: string | null
  price_override: number | null
  /** The normal price while a discount is in force (lib/discount); null/absent = none. */
  list_price?: number | null
  /** What a wholesale customer pays (lib/price-levels); null/absent = none. */
  wholesale_price?: number | null
  stock: number
  imei1?: string | null
  imei2?: string | null
  expiry_date?: string | null
  batch_no?: string | null
  /** "Rack A › Shelf 3" when kept apart from its product. */
  location?: string | null
}

export interface PendingSale {
  localId: string
  shopId: string
  payload: unknown
  createdAt: number
}

let _db: IDBPDatabase | null = null

async function getDb() {
  if (_db) return _db
  _db = await openDB('uc-ultra-offline', 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('products', { keyPath: 'id' })
        const sales = db.createObjectStore('pending_sales', { keyPath: 'localId' })
        sales.createIndex('shopId', 'shopId')
      }
      if (oldVersion < 2) {
        // Generic key-value cache for any page query
        db.createObjectStore('query_cache', { keyPath: 'key' })
      }
    },
  })
  return _db
}

// ─── Generic query cache ────────────────────────────────────────────────────

interface CacheEntry<T> {
  key: string
  data: T
  cachedAt: number
}

export async function getCacheEntry<T>(key: string): Promise<T | null> {
  const db = await getDb()
  const entry: CacheEntry<T> | undefined = await db.get('query_cache', key)
  return entry?.data ?? null
}

export async function setCacheEntry<T>(key: string, data: T): Promise<void> {
  const db = await getDb()
  await db.put('query_cache', { key, data, cachedAt: Date.now() } satisfies CacheEntry<T>)
}

// ─── Products ──────────────────────────────────────────────────────────────

export async function cacheProducts(shopId: string, products: CachedProduct[]) {
  const db = await getDb()
  const tx = db.transaction('products', 'readwrite')
  for (const p of products) {
    await tx.store.put({ ...p, shop_id: shopId, _syncedAt: Date.now() })
  }
  await tx.done
}

export async function getCachedProducts(shopId: string): Promise<CachedProduct[]> {
  const db = await getDb()
  const all = await db.getAll('products')
  return all.filter((p) => p.shop_id === shopId)
}

// ─── Pending sales (offline queue) ─────────────────────────────────────────

export async function enqueueSale(shopId: string, payload: unknown): Promise<string> {
  const db = await getDb()
  const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2)}`
  await db.put('pending_sales', { localId, shopId, payload, createdAt: Date.now() })
  return localId
}

export async function getPendingSales(shopId: string): Promise<PendingSale[]> {
  const db = await getDb()
  return db.getAllFromIndex('pending_sales', 'shopId', shopId)
}

export async function removePendingSale(localId: string) {
  const db = await getDb()
  await db.delete('pending_sales', localId)
}

export async function pendingSaleCount(shopId: string): Promise<number> {
  return (await getPendingSales(shopId)).length
}
