import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { uploadFirst } from "@/lib/uploadFirst";
import { QuotationsScreen } from "@/components/quotations/QuotationsScreen";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import type { QuotationsApi } from "@/lib/quotations";

/** Quotations on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: QuotationsApi = {
  list: async (...a) => { await uploadFirst(); return rpc("listQuotationsAction", ...a); },
  form: async (...a) => { await uploadFirst(); return rpc("loadQuotationFormAction", ...a); },
  pricing: (...a) => rpc("getCustomerPricingAction", ...a),
  save: (...a) => rpc("saveQuotationAction", ...a),
  setStatus: (...a) => rpc("setQuotationStatusAction", ...a),
  remove: (...a) => rpc("deleteQuotationAction", ...a),
};

export default function Quotations() {
  usePageMeta({ title: "Quotations — UCU", description: "Offer a price, print it, and turn it into a bill.", path: "/quotations" });
  const navigate = useNavigate();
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
      <QuotationsScreen api={api} shop={currentShop} onConvert={(q) => navigate(`/pos?from_quote=${q.id}`)} onOpenBill={(id) => void openBill(id)}
        can={{ create: hasPerm("quotations", "create"), edit: hasPerm("quotations", "edit"), remove: hasPerm("quotations", "delete"), bill: hasPerm("pos", "view") }} />
      {bill && <ReceiptDialog sale={bill} onClose={() => setBill(null)} />}
    </>
  );
}
