import { getAll, getById } from "@/lib/localDb";
import { whereKept, type LocationRow } from "@/lib/storage-locations";

type Line = { product_id?: string | null; variant_id?: string | null; shelf?: string | null };
type Placed = { location_id?: string | null; shelf_location?: string | null };

/**
 * Adds `shelf` ("Godown › Rack A › Shelf 3") to a bill's lines for the slip,
 * from the till's own store, so it prints offline too. Lines the server already
 * answered for (`shelf` set, or null for "nowhere") are left alone. Never
 * throws: a slip without its shelves still has to print.
 */
export async function withLocalShelves<T extends Line>(
  shop: { id?: string; show_shelf_on_receipt?: boolean } | null | undefined,
  items: T[],
): Promise<T[]> {
  if (!shop?.id || !shop.show_shelf_on_receipt || items.every((i) => i.shelf !== undefined)) return items;
  try {
    const places = await getAll<LocationRow>("storage_locations", shop.id);
    return await Promise.all(
      items.map(async (i) => {
        if (i.shelf !== undefined || !i.product_id) return i;
        const [product, variant] = await Promise.all([
          getById<Placed>("products", i.product_id),
          i.variant_id ? getById<Placed>("product_variants", i.variant_id) : null,
        ]);
        return { ...i, shelf: product ? whereKept(product, variant, places) : null };
      }),
    );
  } catch {
    return items;
  }
}
