import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { notUploaded, uploadFirst } from "@/lib/uploadFirst";
import { TillClosingScreen } from "@/components/till-closing/TillClosingScreen";
import type { TillClosingApi } from "@/lib/till-closing";

const MONEY = ["sales", "sale_payments", "debts", "debt_payments", "expenses", "purchases"];

/** Till closing on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: TillClosingApi = {
  load: async (...a) => { await uploadFirst(); return rpc("loadTillStateAction", ...a); },
  open: (...a) => rpc("openTillAction", ...a),
  // The drawer is checked against the server's figures, so this till's own bills must be there.
  close: async (...a) => {
    const waiting = await notUploaded(MONEY);
    return waiting ? { ok: false as const, error: waiting } : rpc("closeTillAction", ...a);
  },
  remove: (...a) => rpc("deleteTillClosingAction", ...a),
};

export default function TillClosing() {
  usePageMeta({ title: "Till closing — UCU", description: "Count the drawer at the end of the day or shift.", path: "/till-closing" });
  const { currentShop, hasPerm } = useShop();
  if (!currentShop) return null;
  return <TillClosingScreen api={api} shop={currentShop} can={{ create: hasPerm("till_closing", "create"), remove: hasPerm("till_closing", "delete") }} />;
}
