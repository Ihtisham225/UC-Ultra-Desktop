import { useCallback, useEffect, useRef, useState } from 'react'
import { getAll, onLocalChange } from '@/lib/localDb'
import { syncNow } from '@/lib/syncEngine'
import type { CachedProduct, CachedVariant } from '@/lib/offlineDb'
import { locationPath, type LocationRow } from '@/lib/storage-locations'
import { bookFromRows, makeableCount } from '@/lib/recipe'
import { defaultUsedItems } from '@/lib/used-items'
import { productSellingPrice, variantSellingPrice } from '@/lib/discount'
import { validWholesale, variantWholesale } from '@/lib/price-levels'

// Raw synced rows (snake_case, from /api/sync/pull) as they land in the local store.
interface ProductRow { id: string; name: string; sku?: string | null; barcode: string | null; price: number | string; stock: number | string; shop_id: string; is_active?: boolean; is_sellable?: boolean }
interface RecipeLineRow { product_id: string; ingredient_id: string; quantity: number | string; unit: string; sort_order?: number }
interface UnitRow { id: string; product_id: string; name: string; factor: number | string; sort_order?: number }
interface VariantRow { id: string; product_id: string; name: string; sku: string | null; barcode: string | null; price_override: number | string | null; stock: number | string; is_active?: boolean; sort_order?: number; imei1?: string | null; imei2?: string | null }

const num = (v: number | string | null | undefined): number | null => (v == null ? null : Number(v))

/**
 * POS product feed, backed by the two-way sync store (localDb `records`).
 * The sync engine pulls products/product_variants from the backend in the
 * background; this hook just assembles them into the CachedProduct shape POS
 * expects and re-reads whenever the local store changes. Works fully offline.
 */
export function useOfflineProducts(shopId: string | undefined, discountsOn = false, proceduresOn = false, wholesaleOn = false) {
  const [products, setProducts] = useState<CachedProduct[]>([])
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [lastSynced, setLastSynced] = useState<Date | null>(null)
  const syncingRef = useRef(false)

  // Track online state
  useEffect(() => {
    const on = () => setIsOnline(true)
    const off = () => setIsOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const loadFromStore = useCallback(async () => {
    if (!shopId) { setProducts([]); return }
    const [prods, vars, unitRows, places, recipeLines] = await Promise.all([
      getAll<ProductRow>('products', shopId),
      getAll<VariantRow>('product_variants', shopId),
      getAll<UnitRow>('product_units', shopId),
      // Shelves, so the card can say where to fetch it — synced, so offline too.
      getAll<LocationRow>('storage_locations', shopId),
      // Recipes (cafe shops): a made-to-order item shows how many the
      // ingredients on the shelf can make, as its stock.
      getAll<RecipeLineRow>('product_recipe_lines', shopId),
    ])
    const book = bookFromRows(prods as (ProductRow & { unit?: string | null; recipe_mode?: string | null; recipe_yield?: number | string | null })[], recipeLines)
    const stockById = new Map(prods.map((p) => [p.id, Number(p.stock)]))
    // Alternate sale units (oil sold by the bottle), so an offline till can
    // still offer them.
    const unitsByProduct = new Map<string, { id: string; name: string; factor: number }[]>()
    for (const u of unitRows) {
      const arr = unitsByProduct.get(u.product_id) ?? []
      arr.push({ id: u.id, name: u.name, factor: Number(u.factor) })
      unitsByProduct.set(u.product_id, arr)
    }
    for (const [, arr] of unitsByProduct) {
      const order = new Map(unitRows.map((u) => [u.id, u.sort_order ?? 0]))
      arr.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    }
    // Settings → Shop → "Discounted prices": sell at the discounted price,
    // remember the normal one for the slip (lib/discount).
    const prodById = new Map(prods.map((p) => [p.id, p as ProductRow & { discounted_price?: number | string | null }]))
    const variantsByProduct = new Map<string, CachedVariant[]>()
    for (const v of vars) {
      if (v.is_active === false) continue
      const arr = variantsByProduct.get(v.product_id) ?? []
      const parent = prodById.get(v.product_id)
      const own = v.price_override === null || v.price_override === undefined ? null : Number(v.price_override)
      const sp = parent ? variantSellingPrice(discountsOn, parent.price, parent.discounted_price, own) : { price: own ?? 0, list_price: null }
      arr.push({
        id: v.id,
        product_id: v.product_id,
        name: v.name,
        sku: v.sku,
        barcode: v.barcode,
        // No price of its own = null, falling back to the product's (already discounted) price.
        price_override: own === null ? null : sp.price,
        list_price: sp.list_price,
        wholesale_price: wholesaleOn && parent ? variantWholesale(parent.price, (parent as { wholesale_price?: number | string | null }).wholesale_price, own) : null,
        stock: Number(v.stock),
        imei1: (v as { imei1?: string | null }).imei1 ?? null,
        imei2: (v as { imei2?: string | null }).imei2 ?? null,
        expiry_date: (v as { expiry_date?: string | null }).expiry_date ?? null,
        batch_no: (v as { batch_no?: string | null }).batch_no ?? null,
        location: locationPath((v as { location_id?: string | null }).location_id, places),
      })
      variantsByProduct.set(v.product_id, arr)
    }
    const merged: CachedProduct[] = prods
      // "Sold at the till" off = raw materials and shop-use items (cafe shops).
      // A hospital's procedures are here only while it bills them at the till.
      .filter((p) => p.is_active !== false && p.is_sellable !== false && (proceduresOn || !(p as { is_procedure?: boolean }).is_procedure))
      .map((p) => {
        const sp = productSellingPrice(discountsOn, p.price, (p as { discounted_price?: number | string | null }).discounted_price)
        return {
        id: p.id,
        name: p.name,
        sku: p.sku ?? null,
        barcode: p.barcode,
        price: sp.price,
        list_price: sp.list_price,
        wholesale_price: wholesaleOn ? validWholesale(p.price, (p as { wholesale_price?: number | string | null }).wholesale_price) : null,
        stock: makeableCount(book, p.id, (id) => stockById.get(id) ?? 0) ?? Number(p.stock),
        shop_id: shopId,
        imei1: (p as { imei1?: string | null }).imei1 ?? null,
        imei2: (p as { imei2?: string | null }).imei2 ?? null,
        // Without this the offline cart would prompt for an IMEI on every
        // accessory, since POS reads the flag from the cached row.
        tracks_imei: (p as { tracks_imei?: boolean }).tracks_imei !== false,
        expiry_date: (p as { expiry_date?: string | null }).expiry_date ?? null,
        batch_no: (p as { batch_no?: string | null }).batch_no ?? null,
        generic_name: (p as { generic_name?: string | null }).generic_name ?? null,
        // The shelf it's on; the old typed label only when it has none.
        shelf_location:
          locationPath((p as { location_id?: string | null }).location_id, places) ??
          (p as { shelf_location?: string | null }).shelf_location ?? null,
        is_service: (p as { is_service?: boolean }).is_service ?? false,
        is_lab_test: (p as { is_lab_test?: boolean }).is_lab_test ?? false,
        ...((p as { is_procedure?: boolean }).is_procedure ? {
          is_procedure: true,
          uses: defaultUsedItems(book, p.id).map((u) => {
            const item = prodById.get(u.product_id) as (ProductRow & { unit?: string | null }) | undefined
            return { ...u, name: item?.name ?? 'Item', unit: item?.unit ?? null, stock: Number(item?.stock ?? 0) }
          }),
        } : {}),
        // A deal / combo (cafe recipes) — marked on the till's card.
        is_deal: (p as { recipe_mode?: string | null }).recipe_mode === "deal",
        // Cloth shops: a suit's price and metres (lib/cloth).
        suit_price: num((p as { suit_price?: number | string | null }).suit_price),
        suit_meters: num((p as { suit_meters?: number | string | null }).suit_meters),
        suit_pricing: (p as { suit_pricing?: string | null }).suit_pricing ?? null,
        suit_percent: num((p as { suit_percent?: number | string | null }).suit_percent),
        category_id: (p as { category_id?: string | null }).category_id ?? null,
        // Photo / colour (Settings → Shop); the till shows them only while the switch is on.
        image_url: (p as { image_url?: string | null }).image_url ?? null,
        color: (p as { color?: string | null }).color ?? null,
        unit: (p as { unit?: string | null }).unit ?? null,
        units: unitsByProduct.get(p.id) ?? [],
        variants: variantsByProduct.get(p.id) ?? [],
        _syncedAt: Date.now(),
      }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
    setProducts(merged)
  }, [shopId, discountsOn, proceduresOn, wholesaleOn])

  // Force a pull+push, then re-read from the store.
  const refresh = useCallback(async () => {
    if (!shopId || syncingRef.current) return
    syncingRef.current = true
    try {
      if (navigator.onLine) {
        await syncNow()
        setLastSynced(new Date())
      }
      await loadFromStore()
    } finally {
      syncingRef.current = false
    }
  }, [shopId, loadFromStore])

  // Initial: read the store immediately, then sync fresh in the background.
  useEffect(() => {
    if (!shopId) return
    loadFromStore().then(() => { if (navigator.onLine) refresh() })
  }, [shopId, loadFromStore, refresh])

  // Re-read when the sync engine (or another screen) writes products/variants.
  useEffect(() => {
    return onLocalChange((table) => {
      if (table === 'products' || table === 'product_variants' || table === 'product_units' || table === 'product_recipe_lines') loadFromStore()
    })
  }, [loadFromStore])

  // When coming back online, sync.
  useEffect(() => {
    if (isOnline && shopId) refresh()
  }, [isOnline, shopId, refresh])

  return { products, isOnline, lastSynced, refresh }
}
