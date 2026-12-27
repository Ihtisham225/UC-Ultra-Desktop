import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { uploadFirst } from "@/lib/uploadFirst";
import { TransfersScreen } from "@/components/transfers/TransfersScreen";
import type { TransfersApi } from "@/lib/stock-transfers";

/** Branch transfers on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: TransfersApi = {
  list: (...a) => rpc("listTransfersAction", ...a),
  form: async (...a) => { await uploadFirst(); return rpc("loadTransferFormAction", ...a); },
  send: (...a) => rpc("sendTransferAction", ...a),
  receive: (...a) => rpc("receiveTransferAction", ...a),
  cancel: (...a) => rpc("cancelTransferAction", ...a),
};

export default function Transfers() {
  usePageMeta({ title: "Branch transfers — UCU", description: "Send stock to another branch and receive what comes.", path: "/transfers" });
  const { currentShop, hasPerm } = useShop();
  if (!currentShop) return null;
  return <TransfersScreen api={api} shop={currentShop} can={{ create: hasPerm("stock_transfers", "create"), edit: hasPerm("stock_transfers", "edit") }} />;
}
