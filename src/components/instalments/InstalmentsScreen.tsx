
/**
 * Instalment (qist) plans: who is late, what is due, and the schedule of each.
 * Taking a payment is an ordinary ledger payment on that bill, passed in by the
 * page as `pay`. ⚠️ COPIED verbatim to the desktop (minus "use client").
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Ban, Banknote, Loader2, MessageCircle, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccountPicker } from "@/components/AccountPicker";
import { DateInput } from "@/components/DateInput";
import { RowActions } from "@/components/RowActions";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAddNew } from "@/hooks/useAddNew";
import { formatMoney } from "@/lib/format";
import { fmtDate } from "@/lib/date-format";
import { buildWaReminderUrl } from "@/lib/debt-reminder";
import { buildDocHtml, type DocShop } from "@/lib/doc-html";
import { printReceipt } from "@/lib/print-receipt";
import {
  BLANK_GUARANTOR, FREQUENCIES, PLAN_STATE_LABEL, buildSchedule, lateMessage, planDoc,
  type Frequency, type Guarantor, type InstalmentsApi, type PlanDto, type PlanSource, type ScheduleRow,
} from "@/lib/instalments";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const STATE_CLASS: Record<string, string> = {
  late: "bg-destructive/10 text-destructive", active: "bg-success/10 text-success", completed: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground", bill_deleted: "bg-amber-500/10 text-amber-700",
};
const VIEWS = [["open", "Running"], ["late", "Late"], ["done", "Finished"], ["all", "All"]] as const;

export type PayInstalment = (input: {
  debt_id: string; amount: number; discount: number; payment_date: string; account_id: string | null; notes: string | null; request_id: string;
}) => Promise<{ ok: boolean }>;

export function InstalmentsScreen({ api, shop, can, pay }: {
  api: InstalmentsApi;
  shop: DocShop & { currency: string };
  can: { create: boolean; edit: boolean; remove: boolean; pay: boolean };
  pay: PayInstalment;
}) {
  const cur = shop.currency;
  const money = (n: number) => formatMoney(n, cur);
  const [plans, setPlans] = useState<PlanDto[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("open");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<PlanDto | "new" | null>(null);
  const [startSale, setStartSale] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [paying, setPaying] = useState<PlanDto | null>(null);
  const { confirm, dialog } = useConfirm();
  const opened = plans?.find((p) => p.id === openId) ?? null;

  const load = useCallback(async () => {
    try { setPlans(await api.list()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the instalments")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  useAddNew({ "instalment-plan": can.create && (() => setEditing("new")) });
  // "Put on instalments" on a bill lands here with that bill.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search || window.location.hash.split("?")[1] || "").get("sale");
    if (id && can.create) { setStartSale(id); setEditing("new"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const shown = useMemo(() => {
    const q = searchText(query);
    return (plans ?? []).filter((p) => {
      const running = p.state === "active" || p.state === "late";
      if (view === "open" ? !running : view === "late" ? p.state !== "late" : view === "done" ? running : false) return false;
      return !q || [p.number, p.customer_name, p.customer_phone, p.customer_cnic, p.bill_number, p.items_text].some((v) => v?.toLowerCase().includes(q));
    }).sort((a, b) => (view === "done" || view === "all" ? 0 : (a.next_due ?? "9").localeCompare(b.next_due ?? "9")));
  }, [plans, view, query]);
  const running = (plans ?? []).filter((p) => p.state === "active" || p.state === "late");
  const sum = (f: (p: PlanDto) => number) => running.reduce((s, p) => s + f(p), 0);
  const dueToday = sum((p) => p.instalments.filter((r) => r.status === "due").reduce((a, r) => a + r.left, 0));

  const remind = (p: PlanDto) => {
    const url = p.customer_phone ? buildWaReminderUrl(p.customer_phone, lateMessage(p, shop.name, cur)) : null;
    if (!url) return void toast.error("This customer has no usable phone number.");
    window.open(url, "_blank", "noopener");
  };
  const print = (p: PlanDto) => void printReceipt("sale", buildDocHtml(planDoc(p, cur), shop), "a4");
  const act = async (p: PlanDto, kind: "cancel" | "remove") => {
    const ok = await confirm({
      title: kind === "cancel" ? `Cancel ${p.number}?` : `Delete ${p.number}?`,
      description: `${p.customer_name}'s bill and payments stay on the ledger. Only the schedule ${kind === "cancel" ? "stops" : "is removed"}.`,
      confirmLabel: kind === "cancel" ? "Cancel the plan" : "Delete the plan",
    });
    if (!ok) return;
    try {
      const r = await (kind === "cancel" ? api.cancel(p.id) : api.remove(p.id));
      if (!r.ok) return void toast.error(failure(r));
      if (kind === "remove") setOpenId(null);
      await load();
    } catch (e) { toast.error(message(e, "That didn't work")); }
  };
  const badge = (p: PlanDto) => <Badge variant="secondary" className={STATE_CLASS[p.state]}>{PLAN_STATE_LABEL[p.state]}</Badge>;

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="me-auto">
          <h1 className="text-2xl font-bold tracking-tight">Instalments</h1>
          <p className="text-sm text-muted-foreground">Credit bills paid in parts. Every payment also shows on the customer&apos;s ledger.</p>
        </div>
        {can.create && <Button onClick={() => { setStartSale(null); setEditing("new"); }}><Plus className="size-4 me-1.5" /> New plan</Button>}
      </div>
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
        {([["Late", sum((p) => p.late_amount), "text-destructive"], ["Due today", dueToday, ""], ["Still to come in", sum((p) => p.left), ""]] as const).map(([l, v, c]) => (
          <Card key={l} className="p-4 shadow-card"><div className="text-xs text-muted-foreground">{l}</div><div className={`text-xl font-semibold tabular-nums ${v > 0 ? c : ""}`}>{money(v)}</div></Card>
        ))}
      </div>
      <Card className="shadow-card overflow-hidden">
        <div className="p-3 border-b flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52"><Search className="size-4 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="ps-9" placeholder="Name, phone, CNIC, bill or IMEI" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search instalments" /></div>
          <div className="flex gap-1">{VIEWS.map(([v, l]) => <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => setView(v)}>{l}</Button>)}</div>
        </div>
        {failed ? <p className="p-6 text-sm text-destructive">{failed}</p>
          : !plans ? <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
          : shown.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{plans.length ? "Nothing matches." : "Sell on credit at the till, then put that bill on instalments here."}</p>
          : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground"><tr className="border-b">
                <th className="text-start p-3 font-medium">Customer</th><th className="text-start p-3 font-medium">Next due</th>
                <th className="text-end p-3 font-medium">Late</th><th className="text-end p-3 font-medium">Paid</th><th className="text-end p-3 font-medium">Left</th><th className="p-3" /><th />
              </tr></thead>
              <tbody>{shown.map((p) => (
                <tr key={p.id} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="p-3"><button className="text-start hover:underline font-medium" onClick={() => setOpenId(p.id)}>{p.customer_name}</button>
                    <div className="text-xs text-muted-foreground">{[p.number, p.bill_number && `Bill ${p.bill_number}`, p.customer_phone].filter(Boolean).join(" · ")}</div></td>
                  <td className="p-3 whitespace-nowrap">{p.next_due && (p.state === "active" || p.state === "late") ? <>{fmtDate(p.next_due)}<div className="text-xs text-muted-foreground tabular-nums">{money(p.next_amount)}</div></> : "—"}</td>
                  <td className={`p-3 text-end tabular-nums ${p.late_amount > 0 ? "text-destructive font-medium" : ""}`}>{p.late_amount > 0 ? money(p.late_amount) : "—"}</td>
                  <td className="p-3 text-end tabular-nums">{money(p.paid)}</td>
                  <td className="p-3 text-end tabular-nums font-medium">{money(p.left)}</td>
                  <td className="p-3">{badge(p)}</td>
                  <td className="p-2"><RowActions actions={[
                    { label: "Take payment", icon: Banknote, onClick: () => setPaying(p), hidden: !can.pay || !p.debt_id || p.ledger_left <= 0 },
                    { label: "Remind on WhatsApp", icon: MessageCircle, onClick: () => remind(p), hidden: p.left <= 0 || p.state === "cancelled" },
                    { label: "Print agreement", icon: Printer, onClick: () => print(p) },
                    { label: "Change schedule", icon: Pencil, onClick: () => setEditing(p), hidden: !can.edit || !p.debt_id || p.ledger_left <= 0 },
                    { label: "Cancel plan", icon: Ban, onClick: () => void act(p, "cancel"), hidden: !can.edit || !(p.state === "active" || p.state === "late") },
                    { label: "Delete", icon: Trash2, onClick: () => void act(p, "remove"), destructive: true, hidden: !can.remove },
                  ]} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
      </Card>

      <Dialog open={!!opened} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
          {opened && <>
            <DialogHeader><DialogTitle className="flex items-center gap-2">{opened.customer_name} {badge(opened)}</DialogTitle></DialogHeader>
            <div className="text-sm text-muted-foreground space-y-0.5">
              <div>{[opened.number, opened.bill_number && `Bill ${opened.bill_number}`, opened.customer_phone, opened.customer_cnic && `CNIC ${opened.customer_cnic}`].filter(Boolean).join(" · ")}</div>
              {opened.customer_address && <div>{opened.customer_address}</div>}
              {opened.items_text && <div>{opened.items_text}</div>}
              {opened.guarantors.map((g, i) => <div key={i}>Guarantor: {[g.name, g.relation, g.phone, g.cnic && `CNIC ${g.cnic}`, g.address].filter(Boolean).join(" · ")}</div>)}
              {opened.notes && <div className="whitespace-pre-wrap">{opened.notes}</div>}
            </div>
            {opened.debt_id && opened.state !== "cancelled" && Math.abs(opened.ledger_left - opened.left) > 0.01 && (
              <p className="rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 p-3 text-sm">
                The ledger says {money(opened.ledger_left)} is left on this bill, because the bill changed after the plan was made. Use “Change schedule” to match it.
              </p>
            )}
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="text-start py-2 font-medium">Due</th><th className="text-end py-2 font-medium">Amount</th><th className="text-end py-2 font-medium">Paid</th><th className="text-end py-2 font-medium">Left</th></tr></thead>
              <tbody>{opened.instalments.map((r) => (
                <tr key={r.seq} className={`border-b last:border-0 ${r.status === "paid" ? "text-muted-foreground" : r.status === "late" ? "text-destructive" : ""}`}>
                  <td className="py-1.5">{r.seq}. {fmtDate(r.due_date)}{r.status === "late" && " · late"}{r.status === "due" && " · today"}</td>
                  <td className="py-1.5 text-end tabular-nums">{money(r.amount)}</td><td className="py-1.5 text-end tabular-nums">{money(r.paid)}</td><td className="py-1.5 text-end tabular-nums">{money(r.left)}</td>
                </tr>
              ))}</tbody>
            </table>
            <DialogFooter>
              <Button variant="outline" onClick={() => print(opened)}><Printer className="size-4 me-1.5" /> Print</Button>
              {can.pay && opened.debt_id && opened.ledger_left > 0 && <Button onClick={() => setPaying(opened)}><Banknote className="size-4 me-1.5" /> Take payment</Button>}
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
      {paying && <PayDialog plan={paying} currency={cur} pay={pay} onDone={(saved) => { setPaying(null); if (saved) void load(); }} />}
      {editing && (
        <PlanDialog api={api} currency={cur} plan={editing === "new" ? null : editing} saleId={editing === "new" ? startSale : null}
          onDone={(p) => { setEditing(null); setStartSale(null); if (p) { void load().then(() => setOpenId(p.id)); } }} />
      )}
      {dialog}
    </div>
  );
}

function PayDialog({ plan, currency, pay, onDone }: { plan: PlanDto; currency: string; pay: PayInstalment; onDone: (saved: boolean) => void }) {
  const suggested = plan.late_amount > 0 ? plan.late_amount : plan.next_amount || plan.ledger_left;
  const [amount, setAmount] = useState(String(suggested));
  const [discount, setDiscount] = useState("");
  const [date, setDate] = useState(today());
  const [account, setAccount] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  // Sent twice on a weak line, it is still one payment.
  const [requestId] = useState(() => crypto.randomUUID());
  const save = async () => {
    if (num(amount) + num(discount) <= 0) return void toast.error("Enter the amount received.");
    setBusy(true);
    try {
      const r = await pay({ debt_id: plan.debt_id!, amount: num(amount), discount: num(discount), payment_date: date, account_id: account, notes: notes.trim() || `Instalment ${plan.number}`, request_id: requestId });
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Payment saved");
      onDone(true);
    } catch (e) { toast.error(message(e, "Could not save the payment")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onDone(false); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Payment from {plan.customer_name}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {plan.late_amount > 0 ? `${formatMoney(plan.late_amount, currency)} is late.` : plan.next_due ? `${formatMoney(plan.next_amount, currency)} is due on ${fmtDate(plan.next_due)}.` : ""} {formatMoney(plan.ledger_left, currency)} is left in all.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="pay-amount">Amount received</Label><Input id="pay-amount" autoFocus type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.currentTarget.select()} /></div>
            <div className="space-y-1.5"><Label htmlFor="pay-discount">Discount (optional)</Label><Input id="pay-discount" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label>Date</Label><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <AccountPicker value={account} onChange={setAccount} label="Received into" />
          <div className="space-y-1.5"><Label htmlFor="pay-notes">Notes (optional)</Label><Input id="pay-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onDone(false)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy || !date}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save payment</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanDialog({ api, currency, plan, saleId, onDone }: {
  api: InstalmentsApi; currency: string; plan: PlanDto | null; saleId: string | null; onDone: (p: PlanDto | null) => void;
}) {
  const money = (n: number) => formatMoney(n, currency);
  const [sources, setSources] = useState<PlanSource[] | null>(plan ? [] : null);
  const [picked, setPicked] = useState<PlanSource | null>(null);
  const [query, setQuery] = useState("");
  const [count, setCount] = useState(plan ? String(Math.max(1, plan.instalments.filter((r) => r.left > 0).length)) : "6");
  const [frequency, setFrequency] = useState<Frequency>(plan?.frequency ?? "monthly");
  const [first, setFirst] = useState(plan?.next_due ?? "");
  const [custom, setCustom] = useState<{ due_date: string; amount: string }[] | null>(null);
  const [who, setWho] = useState({ phone: plan?.customer_phone ?? "", cnic: plan?.customer_cnic ?? "", address: plan?.customer_address ?? "" });
  const [guarantors, setGuarantors] = useState<Guarantor[]>(plan?.guarantors ?? []);
  const [notes, setNotes] = useState(plan?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const total = plan ? plan.ledger_left : (picked?.remaining ?? 0);
  const debtId = plan?.debt_id ?? picked?.debt_id ?? null;

  const choose = (s: PlanSource) => {
    setPicked(s); setCustom(null);
    setWho((w) => ({ cnic: w.cnic, phone: s.customer_phone ?? "", address: s.customer_address ?? "" }));
  };
  useEffect(() => {
    if (!first) { const d = new Date(); d.setMonth(d.getMonth() + 1); setFirst(d.toISOString().slice(0, 10)); }
    if (plan) return;
    api.sources().then((list) => {
      setSources(list);
      const wanted = saleId ? list.find((s) => s.sale_id === saleId) : null;
      if (wanted) choose(wanted);
      else if (saleId) toast.error("That bill has nothing left to pay, or is already on instalments.");
    }).catch((e) => { setSources([]); toast.error(message(e, "Could not load the credit bills")); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the form opens
  }, []);

  const auto = useMemo(() => buildSchedule(total, num(count), first, frequency), [total, count, first, frequency]);
  const rows: { due_date: string; amount: string }[] = custom ?? auto.map((r) => ({ due_date: r.due_date, amount: String(r.amount) }));
  const sum = Math.round(rows.reduce((s, r) => s + num(r.amount), 0) * 100) / 100;
  const off = Math.round((total - sum) * 100) / 100;
  const edit = (i: number, v: Partial<ScheduleRow & { amount: string }>) => setCustom(rows.map((r, n) => (n === i ? { ...r, ...v, amount: String(v.amount ?? r.amount) } : r)));
  const matches = (sources ?? []).filter((s) => {
    const q = searchText(query);
    return !q || [s.customer_name, s.customer_phone, s.bill_number, s.items_text].some((v) => v?.toLowerCase().includes(q));
  }).slice(0, 30);

  const save = async () => {
    if (!debtId) return void toast.error("Choose the credit bill first.");
    if (rows.some((r) => !r.due_date || num(r.amount) <= 0)) return void toast.error("Every instalment needs a date and an amount.");
    if (Math.abs(off) > 0.01) return void toast.error(`The instalments are ${money(Math.abs(off))} ${off > 0 ? "short of" : "over"} what is owed.`);
    setBusy(true);
    try {
      const r = await api.save({
        id: plan?.id ?? null, debt_id: debtId, customer_phone: who.phone, customer_cnic: who.cnic, customer_address: who.address, frequency,
        schedule: rows.map((x) => ({ due_date: x.due_date, amount: num(x.amount) })), guarantors: guarantors.filter((g) => g.name.trim()), notes,
      });
      if (!r.ok) return void toast.error(failure(r));
      toast.success(plan ? "Schedule changed" : `${r.plan.number} saved`);
      onDone(r.plan);
    } catch (e) { toast.error(message(e, "Could not save the plan")); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onDone(null); }}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{plan ? `Change ${plan.number}` : "New instalment plan"}</DialogTitle></DialogHeader>
        {!plan && !picked ? (
          <div className="space-y-2">
            <Label htmlFor="plan-bill">Which credit bill?</Label>
            <Input id="plan-bill" autoFocus placeholder="Customer, phone or bill number" value={query} onChange={(e) => setQuery(e.target.value)} />
            {!sources ? <div className="py-8 flex justify-center"><Loader2 className="size-5 animate-spin" /></div> : (
              <div className="border rounded-lg divide-y max-h-80 overflow-y-auto">
                {matches.map((s) => (
                  <button key={s.debt_id} type="button" onClick={() => choose(s)} className="w-full text-start p-3 hover:bg-muted flex justify-between gap-3">
                    <span className="min-w-0"><span className="font-medium">{s.customer_name}</span>
                      <span className="block text-xs text-muted-foreground truncate">{[s.bill_number ? `Bill ${s.bill_number}` : "Ledger entry", fmtDate(s.created_at), s.items_text].filter(Boolean).join(" · ")}</span></span>
                    <span className="tabular-nums whitespace-nowrap">{money(s.remaining)}</span>
                  </button>
                ))}
                {matches.length === 0 && <p className="p-4 text-sm text-muted-foreground">No unpaid bill found. Ring up the sale on credit first, with any down payment.</p>}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-3 text-sm flex justify-between gap-3">
              <span>{plan?.customer_name ?? picked?.customer_name}<span className="block text-xs text-muted-foreground">{plan ? "What is already paid stays as it is." : picked?.items_text}</span></span>
              <span className="text-end font-semibold tabular-nums whitespace-nowrap">{money(total)}<span className="block text-xs font-normal text-muted-foreground">left to pay</span></span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="plan-count">Instalments</Label><Input id="plan-count" type="number" min="1" max="120" step="1" value={count} onChange={(e) => { setCount(e.target.value); setCustom(null); }} /></div>
              <div className="space-y-1.5"><Label>Paid</Label>
                <Select value={frequency} onValueChange={(v) => { setFrequency(v as Frequency); setCustom(null); }}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{FREQUENCIES.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>First one on</Label><DateInput value={first} onChange={(e) => { setFirst(e.target.value); setCustom(null); }} /></div>
            </div>
            <div className="border rounded-lg divide-y max-h-60 overflow-y-auto">
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-[2rem_1fr_1fr] gap-2 items-center p-1.5 text-sm">
                  <span className="text-center text-muted-foreground">{i + 1}</span>
                  <DateInput value={r.due_date} onChange={(e) => edit(i, { due_date: e.target.value })} aria-label={`Date of instalment ${i + 1}`} />
                  <Input type="number" min="0" step="0.01" className="text-end tabular-nums" value={r.amount} onChange={(e) => edit(i, { amount: e.target.value as unknown as number & string })} aria-label={`Amount of instalment ${i + 1}`} />
                </div>
              ))}
            </div>
            {Math.abs(off) > 0.01 && <p className="text-sm text-destructive">{money(Math.abs(off))} {off > 0 ? "still to be placed" : "too much"}.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="plan-phone">Phone</Label><PhoneInput id="plan-phone" value={who.phone} maxLength={40} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="plan-cnic">CNIC (optional)</Label><Input id="plan-cnic" value={who.cnic} maxLength={30} onChange={(e) => setWho({ ...who, cnic: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="plan-address">Address (optional)</Label><Input id="plan-address" value={who.address} maxLength={300} onChange={(e) => setWho({ ...who, address: e.target.value })} /></div>
            </div>
            {guarantors.map((g, i) => (
              <div key={i} className="border rounded-lg p-3 space-y-2">
                <div className="flex justify-between items-center"><span className="text-sm font-medium">Guarantor {i + 1}</span>
                  <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={`Remove guarantor ${i + 1}`} onClick={() => setGuarantors(guarantors.filter((_, n) => n !== i))}><X className="size-4" /></Button></div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([["name", "Name"], ["relation", "Relation"], ["phone", "Phone"], ["cnic", "CNIC"]] as const).map(([k, l]) => {
                    const Box = k === "phone" ? PhoneInput : Input;
                    return <Box key={k} placeholder={l} aria-label={`${l} of guarantor ${i + 1}`} maxLength={k === "name" ? 120 : k === "relation" ? 60 : k === "phone" ? 40 : 30} value={g[k]} onChange={(e) => setGuarantors(guarantors.map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)))} />;
                  })}
                  <Input className="sm:col-span-2" placeholder="Address" aria-label={`Address of guarantor ${i + 1}`} maxLength={300} value={g.address} onChange={(e) => setGuarantors(guarantors.map((x, n) => (n === i ? { ...x, address: e.target.value } : x)))} />
                </div>
              </div>
            ))}
            {guarantors.length < 4 && <Button type="button" variant="outline" size="sm" onClick={() => setGuarantors([...guarantors, { ...BLANK_GUARANTOR }])}><Plus className="size-3.5 me-1.5" /> Add a guarantor</Button>}
            <div className="space-y-1.5"><Label htmlFor="plan-notes">Terms or notes (printed)</Label><Textarea id="plan-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
        )}
        <DialogFooter>
          {!plan && picked && <Button variant="ghost" className="me-auto" onClick={() => setPicked(null)}>Another bill</Button>}
          <Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void save()} disabled={busy || !debtId}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save plan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
