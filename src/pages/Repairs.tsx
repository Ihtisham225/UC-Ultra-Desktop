import { useState } from "react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { uploadFirst } from "@/lib/uploadFirst";
import { RepairsScreen } from "@/components/repairs/RepairsScreen";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import type { RepairsApi } from "@/lib/repairs";

/** Repairs and warranty on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: RepairsApi = {
  list: (...a) => rpc("listRepairsAction", ...a),
  form: async (...a) => { await uploadFirst(); return rpc("loadRepairFormAction", ...a); },
  save: (...a) => rpc("saveRepairAction", ...a),
  setStatus: (...a) => rpc("setRepairStatusAction", ...a),
  quote: (...a) => rpc("getRepairQuoteAction", ...a),
  advance: (...a) => rpc("takeRepairAdvanceAction", ...a),
  deliver: (...a) => rpc("deliverRepairAction", ...a),
  remove: (...a) => rpc("deleteRepairAction", ...a),
  warranty: async (...a) => { await uploadFirst(); return rpc("findWarrantyAction", ...a); },
};

export default function Repairs() {
  usePageMeta({ title: "Repairs — UCU", description: "Take a device in, note the parts, and bill it when it goes back.", path: "/repairs" });
  const { currentShop, hasPerm } = useShop();
  const [bill, setBill] = useState<Record<string, unknown> | null>(null);
  if (!currentShop) return null;
  const openBill = async (saleId: string) => {
    const sale = await rpc<Record<string, unknown> | null>("getSaleReceiptAction", saleId).catch(() => null);
    if (!sale) return void toast.error("Could not open the bill");
    setBill({ ...sale, shop: currentShop });
  };
  return (
    <>
      <RepairsScreen api={api} shop={currentShop} onOpenBill={(id) => void openBill(id)}
        can={{ create: hasPerm("repairs", "create"), edit: hasPerm("repairs", "edit"), remove: hasPerm("repairs", "delete") }} />
      {bill && <ReceiptDialog sale={bill} onClose={() => setBill(null)} />}
    </>
  );
}
