import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { rpc } from "@/lib/apiClient";
import { OnlineOrdersScreen, type OnlineOrdersApi } from "@/components/OnlineOrdersScreen";
import { ONLINE_ORDERS_CHANGED } from "@/hooks/useWaitingOnlineOrders";

/**
 * Online orders (Phase 3). Server-side over RPC, like Sell online: orders live
 * on the server, and accepting one writes a bill there through the till's own
 * sale code.
 */
// A write that can't reach the server reads as a failed result, not a throw,
// so the screen shows its usual error toast.
const act = (action: string) => async (...args: unknown[]): Promise<never> => {
  try {
    return await rpc<never>(action, ...args);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach the server." } as never;
  }
};

export default function OnlineOrders() {
  const navigate = useNavigate();
  const { currentShop } = useShop();
  const api = useMemo<OnlineOrdersApi>(() => ({
    // A failed load throws, and the screen shows it in place of the list.
    list: (f) => rpc("listOnlineOrdersAction", f),
    accept: act("acceptOnlineOrderAction"),
    reject: act("rejectOnlineOrderAction"),
    dispatch: act("dispatchOnlineOrderAction"),
    deliver: act("deliverOnlineOrderAction"),
    collect: act("collectOnlineOrderCashAction"),
    openBill: (saleId) => navigate(`/sales?sale=${saleId}`),
    // Every successful write over rpc() already schedules a sync (lib/serverWrites),
    // which brings the new bill, stock and khata down to this till.
    onChanged: () => window.dispatchEvent(new Event(ONLINE_ORDERS_CHANGED)),
    // Staff mode: give an order to a delivery rider (set on the web's Staff page).
    riders: () => rpc("listRidersAction"),
    assignRider: act("assignOnlineOrderRiderAction"),
  }), [navigate]);
  return <OnlineOrdersScreen api={api} currency={currentShop?.currency ?? ""} />;
}
