import { useState } from "react";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { uploadFirst } from "@/lib/uploadFirst";
import { InstalmentsScreen } from "@/components/instalments/InstalmentsScreen";
import { PaymentReceiptDialog } from "@/components/PaymentReceiptDialog";
import type { PaymentReceiptDto } from "@/lib/payment-receipt";
import type { InstalmentsApi } from "@/lib/instalments";

/** Instalment plans on the terminal: the shared screen, over RPC. */
// ⚠️ rpc() is variadic: every argument on its own, never as an array.
const api: InstalmentsApi = {
  list: async (...a) => { await uploadFirst(); return rpc("listInstalmentPlansAction", ...a); },
  sources: async (...a) => { await uploadFirst(); return rpc("listInstalmentSourcesAction", ...a); },
  save: (...a) => rpc("saveInstalmentPlanAction", ...a),
  cancel: (...a) => rpc("cancelInstalmentPlanAction", ...a),
  remove: (...a) => rpc("deleteInstalmentPlanAction", ...a),
};

export default function Instalments() {
  usePageMeta({ title: "Instalments — UCU", description: "Credit bills paid in parts, and who is late.", path: "/instalments" });
  const { currentShop, hasPerm } = useShop();
  const [receipt, setReceipt] = useState<PaymentReceiptDto | null>(null);
  if (!currentShop) return null;
  return (
    <>
      <InstalmentsScreen
        api={api}
        shop={currentShop}
        can={{
          create: hasPerm("instalments", "create"), edit: hasPerm("instalments", "edit"),
          remove: hasPerm("instalments", "delete"), pay: hasPerm("debts", "create"),
        }}
        // An ordinary ledger payment on that bill: the plan reads it back.
        pay={async (i) => {
          const r = await rpc<{ ok: boolean; error?: string; receipt?: PaymentReceiptDto }>("createPersonLedgerEntryAction", { ...i, debt_ids: [i.debt_id], kind: "payment" });
          if (r.ok && r.receipt) setReceipt(r.receipt);
          return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not save the payment" };
        }}
      />
      {receipt && <PaymentReceiptDialog receipt={receipt} shop={{ ...currentShop, options: currentShop.receipt_slips?.payment }} onClose={() => setReceipt(null)} />}
    </>
  );
}
