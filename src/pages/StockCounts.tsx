import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { notUploaded } from "@/lib/uploadFirst";
import { StockCountsScreen } from "@/components/stock-counts/StockCountsScreen";
import type { StockCountsApi } from "@/lib/stock-counts";

const STOCK = ["sales", "sale_items", "purchases", "purchase_items"];
/** What was sold here but not uploaded would read as missing from the shelf. */
const checked = async <T,>(go: () => Promise<T>): Promise<T | { ok: false; error: string }> => {
  const waiting = await notUploaded(STOCK);
  return waiting ? { ok: false, error: waiting } : go();
};

/** Stock counts on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: StockCountsApi = {
  list: (...a) => rpc("listStockCountsAction", ...a),
  options: (...a) => rpc("listStockCountOptionsAction", ...a),
  start: (...a) => checked(() => rpc("startStockCountAction", ...a)),
  open: (...a) => rpc("openStockCountAction", ...a),
  set: (...a) => rpc("setStockCountLineAction", ...a),
  post: (...a) => checked(() => rpc("postStockCountAction", ...a)),
  cancel: (...a) => rpc("cancelStockCountAction", ...a),
};

export default function StockCounts() {
  usePageMeta({ title: "Stock counts — UCU", description: "Count the shelves and put the difference right.", path: "/stock-counts" });
  const { currentShop, hasPerm } = useShop();
  if (!currentShop) return null;
  return <StockCountsScreen api={api} shop={currentShop} can={{ create: hasPerm("stock_counts", "create"), post: hasPerm("stock_counts", "edit") }} />;
}
