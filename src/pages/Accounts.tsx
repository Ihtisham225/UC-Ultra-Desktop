import { useState } from "react";
import { toast } from "sonner";
import { AccountsScreen, type AccountsApi } from "@/components/AccountsScreen";
import { PersonLedgerDialog } from "@/components/PersonLedgerDialog";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { PurchaseReceiptDialog } from "@/components/PurchaseReceiptDialog";
import type { PurchaseSlip } from "@/lib/purchase-receipt";
import type { StatementDebt, StatementPayment, StatementSide } from "@/lib/person-ledger";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { printDocumentA4 } from "@/lib/printA4";
import { printThermalHtml } from "@/lib/printThermal";

/** What getPersonLedgerAction answers (loose shape: strict is off here). */
interface LedgerResult {
  ok: boolean;
  error?: string;
  name?: string;
  phone?: string | null;
  currency?: string | null;
  side?: StatementSide;
  debts?: StatementDebt[];
  payments?: StatementPayment[];
}

export default function Accounts() {
  usePageMeta({ title: "Accounts — UCU", description: "Cash, bank and wallet balances.", path: "/accounts" });
  const { hasPerm, role, currentShop } = useShop();
  const canEdit = role === "owner" || role === "manager" || hasPerm("accounts", "edit");

  // What a history line came from opens over the history, so the page never
  // changes and the next line is one click away. The history itself is read
  // from the server, so these are too.
  const [openSale, setOpenSale] = useState<Record<string, unknown> | null>(null);
  const [voucher, setVoucher] = useState<PurchaseSlip | null>(null);
  const [ledger, setLedger] = useState<LedgerResult | null>(null);

  const openBill = async (b: { sale_id: string | null; purchase_id: string | null }) => {
    if (b.sale_id) {
      const data = await rpc<Record<string, unknown> | null>("getSaleReceiptAction", b.sale_id).catch(() => null);
      if (!data) return void toast.error("This bill could not be opened — it may have been deleted.");
      setOpenSale({ ...data, shop: currentShop });
    } else if (b.purchase_id) {
      const slip = await rpc<PurchaseSlip | null>("getPurchaseReceiptAction", b.purchase_id).catch(() => null);
      if (!slip) return void toast.error("This purchase could not be opened — it may have been deleted.");
      setVoucher(slip);
    }
  };

  /** Desktop talks to the same server actions over rpc. */
  const api: AccountsApi = {
    list: (includeArchived) => rpc("listAccountsAction", includeArchived),
    detail: (id) => rpc("getAccountDetailAction", id),
    create: (input) => rpc("createAccountAction", input),
    update: (id, input) => rpc("updateAccountAction", id, input),
    setArchived: (id, archived) => rpc("setAccountArchivedAction", id, archived),
    adjust: (input) => rpc("adjustAccountAction", input),
    transfer: (input) => rpc("transferAccountAction", input),
    // A4 fixed, whatever the printer's default paper (lib/printA4).
    printDocument: (html, name) => printDocumentA4(html, name),
    openEntry: (link) => {
      if (link.sale_id || link.purchase_id) return void openBill(link);
      if (!link.debt_id) return;
      rpc<LedgerResult>("getPersonLedgerAction", link.debt_id)
        .then((res) => {
          if (res?.ok) setLedger(res);
          else toast.error(res?.error ?? "This ledger could not be opened.");
        })
        .catch(() => toast.error("This ledger could not be opened."));
    },
  };

  return (
    <>
      <AccountsScreen api={api} canEdit={canEdit} />
      <PersonLedgerDialog
        open={!!ledger}
        onClose={() => setLedger(null)}
        name={ledger?.name ?? ""}
        phone={ledger?.phone ?? null}
        currency={ledger?.currency ?? currentShop?.currency ?? "PKR"}
        side={ledger?.side}
        debts={ledger?.debts ?? []}
        payments={ledger?.payments ?? []}
        onOpenBill={(b) => void openBill(b)}
      />
      {openSale && <ReceiptDialog sale={openSale} onClose={() => setOpenSale(null)} />}
      <PurchaseReceiptDialog slip={voucher} onClose={() => setVoucher(null)} print={printThermalHtml} />
    </>
  );
}
