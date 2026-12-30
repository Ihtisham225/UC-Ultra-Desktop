import { businessWords } from "@/lib/business-word";
import { useCallback } from "react";
import { ChequesScreen, type ChequeEdit } from "@/components/ChequesScreen";
import type { ChequeCreate, ChequeLink, ChequeLinkOptions, ChequePaymentCreate } from "@/lib/cheques";
import { useShop } from "@/contexts/ShopContext";
import { rpc } from "@/lib/apiClient";
import { syncNow } from "@/lib/syncEngine";
import { bulkUpsertLocal, notifyChange } from "@/lib/localDb";
import type { ChequeDto } from "@/lib/cheques";

type Result = { ok: boolean; error?: string; rows?: { debts: Record<string, unknown>[]; debt_payments: Record<string, unknown>[] } };

/**
 * Cheques live on the server (like the rest of the money-side registers), so
 * this screen is online-only. Clearing or bouncing moves khata rows and money,
 * so the terminal syncs straight after to show the new balances.
 */
export default function Cheques() {
  const { currentShop, role, hasPerm } = useShop();

  const list = useCallback(
    (status: "pending" | "cleared" | "bounced" | "all") => rpc<ChequeDto[]>("listChequesAction", { status }),
    [],
  );
  const after = async (res: Result) => {
    if (res.ok) {
      // A bounce writes khata rows: apply them now rather than trusting the pull.
      if (res.rows) {
        await bulkUpsertLocal("debts", res.rows.debts);
        await bulkUpsertLocal("debt_payments", res.rows.debt_payments);
      }
      await syncNow().catch(() => {});
      notifyChange("debts");
      notifyChange("debt_payments");
    }
    return res;
  };
  const clear = async (id: string, accountId: string | null) => after(await rpc<Result>("clearChequeAction", id, accountId));
  const bounce = async (id: string) => after(await rpc<Result>("bounceChequeAction", id));
  // Money paid towards a cheque in parts moves accounts only, never the khata.
  const addPayment = async (id: string, input: ChequePaymentCreate) => {
    const res = await rpc<Result & { completed?: boolean }>("addChequePaymentAction", id, input);
    await after(res);
    return res;
  };
  const removePayment = async (id: string, paymentId: string) => after(await rpc<Result>("deleteChequePaymentAction", id, paymentId));
  // Correcting the number/bank/date rewrites the cheque's label on its khata
  // entries, so the returned rows are applied the same way.
  const update = async (id: string, input: ChequeEdit) => after(await rpc<Result>("updateChequeAction", id, input));
  // Adding or linking against a ledger writes khata rows too. A ledger may
  // have been opened on this till and not pushed yet, so push first.
  const create = async (input: ChequeCreate) => {
    if (input.link.kind === "ledger") await syncNow().catch(() => {});
    return after(await rpc<Result>("createChequeAction", input));
  };
  const link = async (id: string, l: ChequeLink) => {
    if (l.kind === "ledger") await syncNow().catch(() => {});
    return after(await rpc<Result>("linkChequeAction", id, l));
  };
  const linkOptions = useCallback(
    (direction: "received" | "issued") => rpc<ChequeLinkOptions>("chequeLinkOptionsAction", direction),
    [],
  );

  if (!currentShop?.cheques_enabled) {
    return (
      <div className="max-w-xl mx-auto text-center py-16 text-muted-foreground">
        Cheques are switched off. Turn them on in Settings → {businessWords().tab}.
      </div>
    );
  }
  return (
    <ChequesScreen
      currency={currentShop.currency}
      reminderDays={currentShop.cheque_reminder_days ?? 10}
      canManage={hasPerm("cheques", "edit")}
      list={list}
      clear={clear}
      bounce={bounce}
      addPayment={addPayment}
      removePayment={removePayment}
      update={update}
      create={create}
      link={link}
      linkOptions={linkOptions}
    />
  );
}
