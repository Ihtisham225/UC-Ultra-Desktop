import { useEffect, useMemo, useState } from "react";
import { useShop } from "@/contexts/ShopContext";
import { getAll, onLocalChange } from "@/lib/localDb";
import { customerTypeOf, usesCustomerTypes, type CustomerType } from "@/lib/customer-type";

/**
 * Which customers are wholesale and which retail (cloth shops, lib/customer-type),
 * for every list and picker that names people. Read from this till's own store,
 * so it works offline. One copy for the whole app: every badge asks.
 *
 * `typeOf`: null = a customer nobody has marked, undefined = not a customer.
 *
 * ⚠️ NOT copied from the web, which has its own asking the server. Same exports.
 */
type Types = Record<string, CustomerType | null>;
type Party = { id: string; is_customer?: boolean; price_level?: string | null };
const NONE: Types = {};
let cache: { shopId: string; types: Types } | null = null;
/** The store being read; an answer for any other is dropped. */
let wanted: string | null = null;
let watching = false;
const listeners = new Set<() => void>();

async function load(shopId: string): Promise<void> {
  wanted = shopId;
  const rows = await getAll<Party>("suppliers", shopId).catch(() => [] as Party[]);
  if (wanted !== shopId) return;
  cache = { shopId, types: Object.fromEntries(rows.filter((p) => p.is_customer).map((p) => [p.id, customerTypeOf(p.price_level)])) };
  listeners.forEach((l) => l());
}

/** After a customer was added or re-marked here. */
export function refreshCustomerTypes(): void {
  if (wanted) void load(wanted);
}

export function useCustomerTypes(): { on: boolean; types: Types; typeOf: (partyId: string | null | undefined) => CustomerType | null | undefined } {
  const { currentShop } = useShop();
  const on = usesCustomerTypes(currentShop);
  const shopId = currentShop?.id ?? null;
  const [types, setTypes] = useState<Types>(NONE);
  useEffect(() => {
    if (!on || !shopId) return;
    if (!watching) {
      watching = true;
      onLocalChange((table) => { if (table === "suppliers") refreshCustomerTypes(); });
    }
    const show = () => setTypes(cache?.shopId === shopId ? cache.types : NONE);
    show();
    listeners.add(show);
    if (wanted !== shopId) void load(shopId);
    return () => { listeners.delete(show); };
  }, [on, shopId]);
  return useMemo(() => {
    const known = on ? types : NONE;
    return { on, types: known, typeOf: (id) => (id ? known[id] : undefined) };
  }, [on, types]);
}
