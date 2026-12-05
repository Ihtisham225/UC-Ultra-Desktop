import { useEffect, useState } from "react";
import { useShop } from "@/contexts/ShopContext";
import { rpc } from "@/lib/apiClient";
import { isOnline } from "@/lib/connectivity";

/** Fired by the Online orders page after it changes an order, so the badge follows at once. */
export const ONLINE_ORDERS_CHANGED = "ucu:online-orders-changed";

const POLL_MS = 60_000;

/**
 * New online orders waiting to be accepted — the badge on the nav.
 *
 * Asked only by shops that HAVE an online store, only while the window is
 * visible and the line is up: every ask is a server round trip and a database
 * read, and an idle till polling all day would keep the database awake.
 */
export function useWaitingOnlineOrders(): number {
  const { currentShop } = useShop();
  const enabled = !!currentShop?.online_store;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible" || !isOnline()) return;
      rpc<number>("countWaitingOnlineOrdersAction").then((n) => live && setCount(n)).catch(() => {});
    };
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener("focus", load);
    window.addEventListener(ONLINE_ORDERS_CHANGED, load);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener(ONLINE_ORDERS_CHANGED, load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [enabled, currentShop?.id]);

  return enabled ? count : 0;
}
