/**
 * The salesmen the till offers. Employees aren't synced to terminals (wages
 * are on them), so the server's names-only list is kept here per shop: a till
 * with no line still credits its bills.
 */
import type { SalesmanOption } from "@/lib/payroll";
import { getSession } from "@/lib/deviceSession";
import { isOnline, withinDeadline } from "@/lib/connectivity";
import { rpc } from "@/lib/apiClient";

const keyOf = (shopId: string) => `ucu.salesmen.${shopId}`;

function cached(shopId: string): SalesmanOption[] {
  try {
    const list = JSON.parse(localStorage.getItem(keyOf(shopId)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function loadSalesmen(): Promise<SalesmanOption[]> {
  const shopId = getSession()?.currentShopId;
  if (!shopId) return [];
  if (isOnline()) {
    const fresh = rpc<SalesmanOption[]>("listSalesmenAction")
      .then((l) => {
        localStorage.setItem(keyOf(shopId), JSON.stringify(l));
        return l;
      })
      .catch(() => null);
    // Never waits long on a weak line; a late answer still updates the copy.
    const got = await withinDeadline(fresh, 4_000);
    if (got.done && got.value) return got.value;
  }
  return cached(shopId);
}
