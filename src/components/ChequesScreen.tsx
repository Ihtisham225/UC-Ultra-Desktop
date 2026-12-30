import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, Ban, FileCheck2, HandCoins, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AccountPicker } from "@/components/AccountPicker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateInput } from "@/components/DateInput";
import { useConfirm } from "@/components/ConfirmDialog";
import { Pagination } from "@/components/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { formatMoney } from "@/lib/format";
import { chequeLeft, chequeWho, daysUntil, dueLabel, paidInParts } from "@/lib/cheques";
import type { ChequeCreate, ChequeDto, ChequeLink, ChequeLinkOptions, ChequePaymentCreate } from "@/lib/cheques";
import { PartySelect } from "@/components/PartySelect";
import { fmtDate } from "@/lib/date-format";
import { todayISO } from "@/lib/salary-period";

type Status = "pending" | "cleared" | "bounced" | "all";
// One loose shape: the terminal compiles without strict mode, where a
// `{ok:true}|{ok:false}` union doesn't narrow on `ok`.
type Result = { ok: boolean; error?: string };

/** What a cheque's details can be corrected to. The amount is fixed once taken. */
export interface ChequeEdit {
  cheque_number: string;
  bank_name: string | null;
  cheque_date: string;
  notes: string | null;
}

/**
 * Post-dated cheques. One taken from the Ledger (Record payment → Paid by
 * cheque) came off the person's balance when it was recorded. One added here
 * can be on nobody's books, just name a customer or supplier, or go on their
 * ledger the same way. Either way it is CLEARED — its money reaches the chosen
 * account — or BOUNCED, which puts a ledger cheque's amount back on the khata.
 *
 * The data calls are passed in so the web (server actions) and the terminal
 * (RPC) share this screen.
 */
export function ChequesScreen({
  currency, reminderDays, canManage, list, clear, bounce, addPayment, removePayment, update, create, link, linkOptions,
}: {
  currency: string;
  reminderDays: number;
  canManage: boolean;
  list: (status: Status) => Promise<ChequeDto[]>;
  clear: (id: string, accountId: string | null) => Promise<Result>;
  bounce: (id: string) => Promise<Result>;
  /** Money paid towards a pending cheque. Omitted = no payments. */
  addPayment?: (id: string, input: ChequePaymentCreate) => Promise<Result & { completed?: boolean }>;
  removePayment?: (id: string, paymentId: string) => Promise<Result>;
  /** Correct a mistyped number / bank / date / note. Omitted = no Edit button. */
  update?: (id: string, input: ChequeEdit) => Promise<Result>;
  /** Add a cheque from this page. Omitted = no "Add cheque" button. */
  create?: (input: ChequeCreate) => Promise<Result>;
  /** Link an unlinked cheque to a person or their ledger. */
  link?: (id: string, link: ChequeLink) => Promise<Result>;
  /** People and open ledgers a cheque facing this way can be linked to. */
  linkOptions?: (direction: "received" | "issued") => Promise<ChequeLinkOptions>;
}) {
  const [status, setStatus] = useState<Status>("pending");
  const [rows, setRows] = useState<ChequeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState<ChequeDto | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ChequeDto | null>(null);
  const [edit, setEdit] = useState<ChequeEdit>({ cheque_number: "", bank_name: null, cheque_date: "", notes: null });
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState<ChequeDto | null>(null);
  const [paying, setPaying] = useState<ChequeDto | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await list(status)); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't load cheques"); }
    setLoading(false);
  }, [list, status]);
  useEffect(() => { void load(); }, [load]);

  const { page, pageSize, setPage, visible, totalItems } = usePagination(rows, { key: "cheques", resetDeps: [status] });

  const pending = useMemo(() => rows.filter((r) => r.status === "pending"), [rows]);
  const dueSoon = pending.filter((r) => daysUntil(r.cheque_date) <= reminderDays);
  const pendingTotal = pending.reduce((a, r) => a + chequeLeft(r), 0);

  const doClear = async () => {
    if (!clearing) return;
    setBusy(true);
    const res = await clear(clearing.id, accountId);
    setBusy(false);
    if (!res.ok) return toast.error(res.error ?? "Couldn't clear the cheque");
    toast.success(`Cheque ${clearing.cheque_number} cleared`);
    setClearing(null);
    await load();
  };

  const startEdit = (c: ChequeDto) => {
    setEdit({ cheque_number: c.cheque_number, bank_name: c.bank_name, cheque_date: c.cheque_date, notes: c.notes });
    setEditing(c);
  };
  const doEdit = async () => {
    if (!editing || !update) return;
    if (!edit.cheque_number.trim()) return toast.error("Enter the cheque number");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(edit.cheque_date)) return toast.error("Enter the date on the cheque");
    setBusy(true);
    try {
      const res = await update(editing.id, {
        cheque_number: edit.cheque_number.trim(),
        bank_name: edit.bank_name?.trim() || null,
        cheque_date: edit.cheque_date,
        notes: edit.notes?.trim() || null,
      });
      if (!res.ok) return toast.error(res.error ?? "Couldn't save the cheque");
      toast.success("Cheque updated");
      setEditing(null);
      await load();
    } finally {
      setBusy(false);
    }
  };
  const doBounce = async (c: ChequeDto) => {
    const left = chequeLeft(c);
    const kept = c.paid_amount ? ` The ${formatMoney(c.paid_amount, currency)} already paid stays as it is.` : "";
    const ok = await confirm({
      title: `Cheque ${c.cheque_number} bounced?`,
      description: c.link === "ledger" || c.link === undefined
        ? `${formatMoney(left, currency)} goes back on ${c.person_name}'s khata.${kept}`
        : `It isn't on any ledger, so nothing changes on a khata — it is only marked bounced.${kept}`,
      confirmLabel: "Mark bounced",
      variant: "destructive",
    });
    if (!ok) return;
    const res = await bounce(c.id);
    if (!res.ok) return toast.error(res.error ?? "Couldn't mark it bounced");
    toast.success(c.link === "ledger" || c.link === undefined
      ? `Put ${formatMoney(left, currency)} back on ${c.person_name}'s khata`
      : `Cheque ${c.cheque_number} marked bounced`);
    await load();
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileCheck2 className="size-6 text-primary" /> Cheques
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Add a cheque here — on its own, for a customer or supplier, or against their ledger — or from the Ledger (Record payment → Paid by cheque).
            Mark it cleared once the bank pays it, or bounced. If it is paid off in parts instead, record each payment on it.
          </p>
        </div>
        {canManage && create && linkOptions && (
          <Button onClick={() => setAdding(true)}><Plus className="size-4 mr-1" /> Add cheque</Button>
        )}
      </header>

      {status === "pending" && (
        <div className="grid grid-cols-2 gap-3 max-w-lg">
          <Card className="p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Pending</div>
            <div className="text-xl font-bold tabular-nums">{formatMoney(pendingTotal, currency)}</div>
            <div className="text-xs text-muted-foreground">{pending.length} cheque{pending.length === 1 ? "" : "s"}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Due in {reminderDays} days</div>
            <div className={`text-xl font-bold tabular-nums ${dueSoon.length ? "text-warning" : ""}`}>{dueSoon.length}</div>
          </Card>
        </div>
      )}

      <Tabs value={status} onValueChange={(v) => setStatus(v as Status)}>
        <TabsList>
          <TabsTrigger value="pending">Pending</TabsTrigger>
          <TabsTrigger value="cleared">Cleared</TabsTrigger>
          <TabsTrigger value="bounced">Bounced</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-start p-3">Cheque #</th>
                <th className="text-start p-3">From / to</th>
                <th className="text-start p-3">Cheque date</th>
                <th className="text-end p-3">Amount</th>
                <th className="text-start p-3">Status</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading…</td></tr>
              ) : visible.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No cheques here.</td></tr>
              ) : visible.map((c) => {
                const days = daysUntil(c.cheque_date);
                const soon = c.status === "pending" && days <= reminderDays;
                return (
                  <tr key={c.id} className="border-t">
                    <td className="p-3">
                      <div className="font-mono">{c.cheque_number}</div>
                      {c.bank_name && <div className="text-xs text-muted-foreground">{c.bank_name}</div>}
                    </td>
                    <td className="p-3">
                      <div className={`font-medium ${c.person_name ? "" : "text-muted-foreground"}`}>{chequeWho(c)}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.direction === "received" ? "Received" : "Given"}
                        {c.link === "ledger" && " · on their ledger"}
                        {c.link === "party" && " · not on the ledger"}
                        {c.link === "none" && " · not linked"}
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div>{fmtDate(new Date(`${c.cheque_date}T00:00:00`))}</div>
                      {c.status === "pending" && (
                        <div className={`text-xs ${days < 0 ? "text-destructive" : soon ? "text-warning" : "text-muted-foreground"}`}>{dueLabel(days)}</div>
                      )}
                    </td>
                    <td className="p-3 text-end tabular-nums font-medium whitespace-nowrap">
                      {formatMoney(c.amount, currency)}
                      {(c.paid_amount ?? 0) > 0 && !paidInParts(c) && (
                        <div className="text-xs font-normal text-muted-foreground">
                          <div>{formatMoney(c.paid_amount!, currency)} paid</div>
                          {c.status === "pending" && <div className="text-warning">{formatMoney(chequeLeft(c), currency)} left</div>}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      {c.status === "pending" && <Badge variant="outline" className="whitespace-nowrap">{c.paid_amount ? "Part paid" : "Pending"}</Badge>}
                      {c.status === "cleared" && (
                        <Badge variant="outline" className="text-success border-success/40">{paidInParts(c) ? "Paid in parts" : `Cleared${c.account_name ? ` · ${c.account_name}` : ""}`}</Badge>
                      )}
                      {c.status === "bounced" && <Badge variant="outline" className="text-destructive border-destructive/40">Bounced</Badge>}
                    </td>
                    <td className="p-3 text-end whitespace-nowrap">
                      {!canManage && !!c.payments?.length && (
                        <Button size="sm" variant="ghost" onClick={() => setPaying(c)}>
                          <HandCoins className="size-4 mr-1" /> Payments
                        </Button>
                      )}
                      {canManage && (
                        <div className="flex flex-wrap justify-end gap-1.5 min-w-[11.5rem]">
                          {link && linkOptions && c.link && c.link !== "ledger" && (
                            <Button size="sm" variant="ghost" onClick={() => setLinking(c)} aria-label={`Link cheque ${c.cheque_number}`} title="Link to a customer, supplier or ledger">
                              <Link2 className="size-4" />
                            </Button>
                          )}
                          {update && (
                            <Button size="sm" variant="ghost" onClick={() => startEdit(c)} aria-label={`Edit cheque ${c.cheque_number}`} title="Edit cheque details">
                              <Pencil className="size-4" />
                            </Button>
                          )}
                          {addPayment && (c.status === "pending" || !!c.payments?.length) && (
                            <Button size="sm" variant={c.status === "pending" ? "outline" : "ghost"} onClick={() => setPaying(c)}>
                              <HandCoins className="size-4 mr-1" /> {c.status === "pending" ? "Payment" : "Payments"}
                            </Button>
                          )}
                          {c.status === "pending" && (<>
                          <Button size="sm" variant="outline" onClick={() => { setAccountId(null); setClearing(c); }}>
                            <BadgeCheck className="size-4 mr-1" /> Cleared
                          </Button>
                          <Button size="sm" variant="outline" className="text-destructive" onClick={() => void doBounce(c)}>
                            <Ban className="size-4 mr-1" /> Bounced
                          </Button>
                          </>)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} />
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit cheque</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); void doEdit(); }}
          >
            <div className="space-y-1.5">
              <Label>Cheque number</Label>
              <Input value={edit.cheque_number} onChange={(e) => setEdit({ ...edit, cheque_number: e.target.value })} autoFocus />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Bank</Label>
                <Input value={edit.bank_name ?? ""} onChange={(e) => setEdit({ ...edit, bank_name: e.target.value })} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label>Cheque date</Label>
                <DateInput value={edit.cheque_date} onChange={(e) => setEdit({ ...edit, cheque_date: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Textarea rows={2} value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </div>
            {editing && (
              <p className="text-xs text-muted-foreground">
                {editing.link === "ledger" || editing.link === undefined
                  ? `${formatMoney(editing.amount, currency)} ${editing.direction === "received" ? "from" : "to"} ${editing.person_name}. The amount cannot be changed here — it is already on the khata. If it is wrong, mark the cheque bounced and record it again.`
                  : `${formatMoney(editing.amount, currency)}. The amount cannot be changed — if it is wrong, mark the cheque bounced and add it again.`}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!clearing} onOpenChange={(o) => !o && setClearing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cheque {clearing?.cheque_number} cleared</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {clearing && `${clearing.paid_amount ? `${formatMoney(clearing.paid_amount, currency)} was already paid. The other ` : ""}${formatMoney(chequeLeft(clearing), currency)} ${clearing.direction === "received" ? "goes into" : "comes out of"} the account you choose.${clearing.link === "ledger" || clearing.link === undefined ? ` ${clearing.person_name}'s khata already shows it as paid.` : ""}`}
          </p>
          <AccountPicker value={accountId} onChange={setAccountId} label={clearing?.direction === "issued" ? "Paid from" : "Deposited into"} allowNone={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearing(null)}>Cancel</Button>
            <Button onClick={() => void doClear()} disabled={busy}>{busy ? "Saving…" : "Mark cleared"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ChequePaymentsDialog
        key={paying?.id ?? "closed"}
        cheque={paying}
        onClose={() => setPaying(null)}
        currency={currency}
        add={canManage ? addPayment : undefined}
        remove={canManage ? removePayment : undefined}
        onChanged={() => { setPaying(null); void load(); }}
      />
      {create && linkOptions && (
        <AddChequeDialog
          open={adding}
          onClose={() => setAdding(false)}
          currency={currency}
          create={create}
          linkOptions={linkOptions}
          onSaved={() => { setAdding(false); void load(); }}
        />
      )}
      {link && linkOptions && (
        <LinkChequeDialog
          cheque={linking}
          onClose={() => setLinking(null)}
          currency={currency}
          link={link}
          linkOptions={linkOptions}
          onSaved={() => { setLinking(null); void load(); }}
        />
      )}
      {confirmDialog}
    </div>
  );
}

/** What was paid towards a cheque in parts, and the next part. */
function ChequePaymentsDialog({
  cheque, onClose, currency, add, remove, onChanged,
}: {
  cheque: ChequeDto | null; onClose: () => void; currency: string;
  add?: (id: string, input: ChequePaymentCreate) => Promise<Result & { completed?: boolean }>;
  remove?: (id: string, paymentId: string) => Promise<Result>;
  onChanged: () => void;
}) {
  // One id per payment typed: pressing Save again after a lost reply can't
  // record it twice. The host keys this dialog by cheque, so each opening
  // starts afresh.
  const [paymentId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const left = cheque ? chequeLeft(cheque) : 0;
  const paid = cheque?.paid_amount ?? 0;
  const amt = Number(amount) || 0;
  const received = cheque?.direction !== "issued";
  const canAdd = !!add && cheque?.status === "pending";
  // One the bank cleared, or that bounced, was settled around its payments.
  const canRemove = !!remove && !!cheque && (cheque.status === "pending" || paidInParts(cheque));

  const save = async () => {
    if (!cheque || !add) return;
    if (!(amt > 0)) return toast.error("Enter the amount");
    if (amt > left) return toast.error(`Only ${formatMoney(left, currency)} is left on this cheque`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast.error("Enter the payment date");
    if (!accountId) return toast.error("Choose the account");
    setBusy(true);
    try {
      const res = await add(cheque.id, { id: paymentId, amount: amt, account_id: accountId, date, notes: notes.trim() || null });
      if (!res.ok) return toast.error(res.error ?? "Couldn't save the payment");
      toast.success(res.completed ? `Cheque ${cheque.cheque_number} is paid in full` : "Payment saved");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the payment");
    } finally {
      setBusy(false);
    }
  };
  const doRemove = async (id: string, value: number) => {
    if (!cheque || !remove) return;
    const ok = await confirm({
      title: `Remove this payment of ${formatMoney(value, currency)}?`,
      description: `Its money ${received ? "comes back out of" : "goes back into"} the account, and it is left on the cheque again.`,
      confirmLabel: "Remove payment",
      variant: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await remove(cheque.id, id);
      if (!res.ok) return toast.error(res.error ?? "Couldn't remove the payment");
      toast.success("Payment removed");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove the payment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={!!cheque} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Payments on cheque {cheque?.cheque_number}</DialogTitle>
          </DialogHeader>
          {cheque && (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (canAdd) void save(); }}>
              <div className="grid grid-cols-3 gap-2 text-sm">
                {([["Cheque", cheque.amount], [received ? "Received" : "Paid", paid], [cheque.status === "bounced" ? "Bounced" : cheque.status === "cleared" && left > 0 ? "Cleared by bank" : "Left", left]] as const).map(([label, value]) => (
                  <div key={label} className="rounded-lg border p-2.5">
                    <div className="text-xs text-muted-foreground">{label}</div>
                    <div className="font-semibold tabular-nums">{formatMoney(value, currency)}</div>
                  </div>
                ))}
              </div>
              {!!cheque.payments?.length && (
                <div className="divide-y rounded-lg border max-h-52 overflow-y-auto">
                  {cheque.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <div>{fmtDate(p.date)}{p.account_name ? <span className="text-muted-foreground"> · {p.account_name}</span> : null}</div>
                        {p.notes && <div className="text-xs text-muted-foreground break-words">{p.notes}</div>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-medium tabular-nums">{formatMoney(p.amount, currency)}</span>
                        {canRemove && (
                          <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} data-enter-skip
                            onClick={() => void doRemove(p.id, p.amount)} aria-label={`Remove payment of ${formatMoney(p.amount, currency)}`} title="Remove payment">
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {canAdd && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="cheque-payment-amount">{received ? "Amount received" : "Amount paid"} ({currency})</Label>
                      <Input id="cheque-payment-amount" autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Date</Label>
                      <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
                    </div>
                  </div>
                  <AccountPicker value={accountId} onChange={setAccountId} label={received ? "Received into" : "Paid from"} allowNone={false} />
                  <div className="space-y-1.5">
                    <Label htmlFor="cheque-payment-note">Note</Label>
                    <Input id="cheque-payment-note" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
                  </div>
                  <p className={`text-xs ${amt > left ? "text-destructive" : "text-muted-foreground"}`}>
                    {amt > left
                      ? `Only ${formatMoney(left, currency)} is left on this cheque.`
                      : amt > 0 && amt === left
                        ? "This completes the cheque. It moves to Cleared."
                        : amt > 0
                          ? `${formatMoney(left - amt, currency)} will be left on the cheque.`
                          : cheque.link === "ledger"
                            ? `${cheque.person_name}'s ledger doesn't change: the whole cheque came off it when it was recorded.`
                            : "The money goes through the account you choose. No ledger changes."}
                  </p>
                </>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>{canAdd ? "Cancel" : "Close"}</Button>
                {canAdd && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save payment"}</Button>}
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}

type LinkKind = ChequeLink["kind"];

/** Loads who a cheque facing this way can be linked to, whenever the dialog opens. */
function useLinkOptions(open: boolean, direction: "received" | "issued", load: (d: "received" | "issued") => Promise<ChequeLinkOptions>) {
  const [state, setState] = useState<{ key: string; data: ChequeLinkOptions } | null>(null);
  const key = `${open}|${direction}`;
  useEffect(() => {
    if (!open) return;
    let live = true;
    load(direction)
      .then((data) => { if (live) setState({ key, data }); })
      .catch((e) => { if (live) { setState({ key, data: { parties: [], ledgers: [] } }); toast.error(e instanceof Error ? e.message : "Couldn't load customers and ledgers"); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state.data : null;
}

/** Not linked / a customer or supplier / their ledger — shared by Add and Link. */
function LinkFields({
  direction, currency, options, kind, setKind, name, setName, partyId, setPartyId, ledgerKey, setLedgerKey, amount,
}: {
  direction: "received" | "issued";
  currency: string;
  options: ChequeLinkOptions | null;
  kind: LinkKind; setKind: (k: LinkKind) => void;
  name: string; setName: (v: string) => void;
  partyId: string; setPartyId: (v: string) => void;
  ledgerKey: string; setLedgerKey: (v: string) => void;
  /** The cheque's amount, to say what happens on the ledger. */
  amount: number;
}) {
  const ledger = options?.ledgers.find((l) => l.key === ledgerKey) ?? null;
  const choices: { k: LinkKind; label: string }[] = [
    { k: "none", label: "Not linked" },
    { k: "party", label: "Customer or supplier" },
    { k: "ledger", label: "Their ledger" },
  ];
  return (
    <div className="space-y-2">
      <Label>Link to</Label>
      <div className="grid grid-cols-3 gap-1 rounded-lg border p-1">
        {choices.map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setKind(c.k)}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${kind === c.k ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {kind === "none" && (
        <>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={direction === "received" ? "Whose cheque (optional)" : "Who it is for (optional)"} />
          <p className="text-xs text-muted-foreground">On nobody&apos;s ledger. Its money moves only when you mark it cleared.</p>
        </>
      )}
      {kind === "party" && (
        <>
          {options ? (
            <PartySelect
              value={partyId}
              onChange={setPartyId}
              options={options.parties.map((p) => ({ id: p.id, party_number: p.party_number, name: `${p.name}${p.is_customer && p.is_supplier ? " (customer & supplier)" : p.is_supplier ? " (supplier)" : " (customer)"}`, phone: p.phone }))}
              placeholder="Choose a customer or supplier"
              emptyLabel={null}
              className="w-full"
            />
          ) : <p className="text-xs text-muted-foreground">Loading…</p>}
          <p className="text-xs text-muted-foreground">Shows whose cheque it is. Their ledger is not touched — link it to their ledger instead if it pays what they owe.</p>
        </>
      )}
      {kind === "ledger" && (
        <>
          {options ? (
            options.ledgers.length ? (
              <PartySelect
                value={ledgerKey}
                onChange={setLedgerKey}
                options={options.ledgers.map((l) => ({ id: l.key, party_number: l.party_number, name: `${l.name} — ${direction === "received" ? "owes you" : "you owe"} ${formatMoney(l.remaining, currency)}`, phone: l.phone }))}
                placeholder="Choose a ledger"
                emptyLabel={null}
                className="w-full"
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                {direction === "received" ? "Nobody owes you anything on the ledger right now." : "You don't owe anyone on the ledger right now."}
              </p>
            )
          ) : <p className="text-xs text-muted-foreground">Loading…</p>}
          <p className="text-xs text-muted-foreground">
            {ledger && amount > 0
              ? amount > ledger.remaining
                ? `Clears the ${formatMoney(ledger.remaining, currency)} on their ledger now; the other ${formatMoney(amount - ledger.remaining, currency)} is held as credit. If it bounces, it all goes back.`
                : `Comes off their ledger now (${formatMoney(ledger.remaining - amount, currency)} left). If it bounces, it goes back on.`
              : "Comes off their ledger now, like a cheque taken from the Ledger. If it bounces, it goes back on."}
          </p>
        </>
      )}
    </div>
  );
}

function linkFrom(kind: LinkKind, name: string, partyId: string, ledgerKey: string, options: ChequeLinkOptions | null): ChequeLink | string {
  if (kind === "none") return { kind, name: name.trim() || null };
  if (kind === "party") return partyId ? { kind, party_id: partyId } : "Choose the customer or supplier";
  const l = options?.ledgers.find((x) => x.key === ledgerKey);
  return l ? { kind, debt_ids: l.debt_ids } : "Choose the ledger";
}

function AddChequeDialog({
  open, onClose, currency, create, linkOptions, onSaved,
}: {
  open: boolean; onClose: () => void; currency: string;
  create: (input: ChequeCreate) => Promise<Result>;
  linkOptions: (d: "received" | "issued") => Promise<ChequeLinkOptions>;
  onSaved: () => void;
}) {
  const [direction, setDirection] = useState<"received" | "issued">("received");
  const [number, setNumber] = useState("");
  const [bank, setBank] = useState("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [kind, setKind] = useState<LinkKind>("none");
  const [name, setName] = useState("");
  const [partyId, setPartyId] = useState("");
  const [ledgerKey, setLedgerKey] = useState("");
  const [busy, setBusy] = useState(false);
  const options = useLinkOptions(open, direction, linkOptions);

  const reset = () => {
    setNumber(""); setBank(""); setDate(""); setAmount(""); setNotes("");
    setKind("none"); setName(""); setPartyId(""); setLedgerKey("");
  };
  const save = async () => {
    const amt = Number(amount);
    if (!number.trim()) return toast.error("Enter the cheque number");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast.error("Enter the date on the cheque");
    if (!(amt > 0)) return toast.error("Enter the amount");
    const l = linkFrom(kind, name, partyId, ledgerKey, options);
    if (typeof l === "string") return toast.error(l);
    setBusy(true);
    try {
      const res = await create({
        direction, cheque_number: number.trim(), bank_name: bank.trim() || null, cheque_date: date,
        amount: amt, notes: notes.trim() || null, link: l,
      });
      if (!res.ok) return toast.error(res.error ?? "Couldn't add the cheque");
      toast.success(`Cheque ${number.trim()} added`);
      reset();
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add cheque</DialogTitle>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid grid-cols-2 gap-1 rounded-lg border p-1">
            {(["received", "issued"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => { setDirection(d); setLedgerKey(""); }}
                className={`rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${direction === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {d === "received" ? "Cheque received" : "Cheque given"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Cheque number</Label>
              <Input value={number} onChange={(e) => setNumber(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label>Bank</Label>
              <Input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label>Cheque date</Label>
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Amount ({currency})</Label>
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
            </div>
          </div>
          <LinkFields
            direction={direction} currency={currency} options={options}
            kind={kind} setKind={setKind} name={name} setName={setName}
            partyId={partyId} setPartyId={setPartyId} ledgerKey={ledgerKey} setLedgerKey={setLedgerKey}
            amount={Number(amount) || 0}
          />
          <div className="space-y-1.5">
            <Label>Note</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Add cheque"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkChequeDialog({
  cheque, onClose, currency, link, linkOptions, onSaved,
}: {
  cheque: ChequeDto | null; onClose: () => void; currency: string;
  link: (id: string, link: ChequeLink) => Promise<Result>;
  linkOptions: (d: "received" | "issued") => Promise<ChequeLinkOptions>;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<LinkKind>("party");
  const [name, setName] = useState("");
  const [partyId, setPartyId] = useState("");
  const [ledgerKey, setLedgerKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // A fresh cheque: start from what it is linked to now (adjusted while rendering).
  if (cheque && shownFor !== cheque.id) {
    setShownFor(cheque.id);
    setKind(cheque.link === "party" ? "party" : "none");
    setName(cheque.link === "none" ? cheque.person_name : "");
    setPartyId(cheque.party_id ?? "");
    setLedgerKey("");
  }
  const options = useLinkOptions(!!cheque, cheque?.direction ?? "received", linkOptions);
  // Only a pending cheque can go on a ledger — a cleared one already moved its money.
  const canLedger = cheque?.status === "pending";

  const save = async () => {
    if (!cheque) return;
    if (kind === "ledger" && !canLedger) return toast.error("Only a pending cheque can go on a ledger.");
    const l = linkFrom(kind, name, partyId, ledgerKey, options);
    if (typeof l === "string") return toast.error(l);
    setBusy(true);
    try {
      const res = await link(cheque.id, l);
      if (!res.ok) return toast.error(res.error ?? "Couldn't link the cheque");
      toast.success(l.kind === "ledger" ? "Cheque put on their ledger" : "Cheque linked");
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!cheque} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Link cheque {cheque?.cheque_number}</DialogTitle>
        </DialogHeader>
        {cheque && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <p className="text-sm text-muted-foreground">
              {formatMoney(cheque.amount, currency)} · {cheque.direction === "received" ? "received" : "given"} · dated {fmtDate(new Date(`${cheque.cheque_date}T00:00:00`))}
            </p>
            <LinkFields
              direction={cheque.direction} currency={currency} options={options}
              kind={kind} setKind={(k) => (k === "ledger" && !canLedger ? toast.error("Only a pending cheque can go on a ledger.") : setKind(k))}
              name={name} setName={setName}
              partyId={partyId} setPartyId={setPartyId} ledgerKey={ledgerKey} setLedgerKey={setLedgerKey}
              amount={cheque.amount}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
