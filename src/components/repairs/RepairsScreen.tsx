
/**
 * Repairs: job cards, billing them, and the warranty lookup.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Ban, HandCoins, Loader2, MessageCircle, PackageCheck, Pencil, Plus, Printer, Receipt, RotateCcw, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartySelect } from "@/components/PartySelect";
import { AccountPicker } from "@/components/AccountPicker";
import { ProductPick } from "@/components/ProductPick";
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
  REPAIR_STATUS_LABEL, REPAIR_STEPS, isOpenRepair, jobCardDoc, readyMessage, repairTotal,
  type RepairDto, type RepairInput, type RepairStatus, type RepairsApi, type WarrantyHit,
} from "@/lib/repairs";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const TONE: Record<RepairStatus, string> = { received: "bg-muted", working: "bg-primary/10 text-primary", waiting: "bg-amber-500/10 text-amber-700", ready: "bg-success/10 text-success", delivered: "bg-muted text-muted-foreground", cancelled: "bg-muted text-muted-foreground" };
type Shop = DocShop & { currency: string; receipt_footer?: string | null };
type Can = { create: boolean; edit: boolean; remove: boolean };

export function RepairsScreen({ api, shop, can, onOpenBill }: { api: RepairsApi; shop: Shop; can: Can; onOpenBill: (saleId: string) => void }) {
  const [list, setList] = useState<RepairDto[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [view, setView] = useState<"open" | "ready" | "closed">("open");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ job: RepairDto | null; from?: WarrantyHit } | null>(null);
  const [billing, setBilling] = useState<RepairDto | null>(null);
  const [advance, setAdvance] = useState<RepairDto | null>(null);
  const [lookup, setLookup] = useState(false);
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async () => {
    try { setList(await api.list()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the repairs")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  useAddNew({ repair: can.create && (() => setEditing({ job: null })) });
  const shown = useMemo(() => {
    const q = searchText(query);
    // A search looks through every job, closed ones too.
    return (list ?? []).filter((r) => q
      ? [r.number, r.customer_name, r.customer_phone, r.device, r.imei, r.bill_number].some((x) => x?.toLowerCase().includes(q))
      : view === "closed" ? !isOpenRepair(r.status) : view === "ready" ? r.status === "ready" : isOpenRepair(r.status));
  }, [list, view, query]);
  const count = (f: (r: RepairDto) => boolean) => (list ?? []).filter(f).length;
  const act = async (run: () => Promise<{ ok: boolean }>, done?: string) => {
    try { const r = await run(); if (!r.ok) toast.error(failure(r)); else if (done) toast.success(done); } catch (e) { toast.error(message(e, "That didn't work")); }
    void load();
  };
  const print = (r: RepairDto) => void printReceipt("order", buildDocHtml(jobCardDoc(r, shop.currency, shop.receipt_footer), shop));
  const tell = (r: RepairDto) => {
    const url = r.customer_phone ? buildWaReminderUrl(r.customer_phone, readyMessage(r, shop.name, shop.currency)) : null;
    if (!url) return void toast.error("This customer has no usable phone number.");
    window.open(url, "_blank", "noopener");
  };
  const ask = async (title: string, description: string, confirmLabel: string, run: () => Promise<{ ok: boolean }>, done: string) => {
    if (await confirm({ title, description, confirmLabel })) await act(run, done);
  };
  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="me-auto"><h1 className="text-2xl font-bold tracking-tight">Repairs</h1><p className="text-sm text-muted-foreground">Take a device in, note what was used, and bill it when it goes back.</p></div>
        <Button variant="outline" onClick={() => setLookup(true)}><ShieldCheck className="size-4 me-1.5" /> Check warranty</Button>
        {can.create && <Button onClick={() => setEditing({ job: null })}><Plus className="size-4 me-1.5" /> New job</Button>}
      </div>
      <Card className="shadow-card overflow-hidden">
        <div className="p-3 border-b flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52"><Search className="size-4 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="ps-9" placeholder="Job, customer, phone, device or IMEI" aria-label="Search repairs" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          {([["open", `Open (${count((r) => isOpenRepair(r.status))})`], ["ready", `Ready (${count((r) => r.status === "ready")})`], ["closed", "Closed"]] as const).map(([v, l]) => <Button key={v} size="sm" variant={view === v && !query ? "default" : "outline"} onClick={() => { setView(v); setQuery(""); }}>{l}</Button>)}
        </div>
        {failed ? <p className="p-6 text-sm text-destructive">{failed}</p> : !list ? <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin" /></div>
          : !shown.length ? <p className="p-10 text-center text-sm text-muted-foreground">{query ? "Nothing matches." : "No jobs here."}</p> : (
          <ul className="divide-y">{shown.map((r) => {
            const open = isOpenRepair(r.status), late = open && r.status !== "ready" && r.promised_date !== null && r.promised_date < today();
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <div className="flex-1 min-w-56">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-semibold">{r.number}</span><span className="font-medium">{r.device}</span>{r.warranty && <Badge variant="secondary">Warranty</Badge>}{late && <Badge variant="destructive">Late</Badge>}{!open && <Badge variant="secondary" className={TONE[r.status]}>{REPAIR_STATUS_LABEL[r.status]}</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{r.customer_name}{r.customer_phone ? ` · ${r.customer_phone}` : ""} · {r.fault}{r.promised_date && open ? ` · by ${fmtDate(r.promised_date)}` : ""}{r.bill_number ? ` · bill ${r.bill_number}` : ""}</div>
                </div>
                <span className="font-semibold tabular-nums">{repairTotal(r) > 0 ? formatMoney(repairTotal(r), shop.currency) : r.estimate ? `~ ${formatMoney(r.estimate, shop.currency)}` : ""}</span>
                {open && (can.edit ? <Select value={r.status} onValueChange={(v) => void act(() => api.setStatus(r.id, v as RepairStatus))}><SelectTrigger className={`h-8 w-40 text-xs ${TONE[r.status]}`} aria-label={`Status of ${r.number}`}><SelectValue /></SelectTrigger><SelectContent>{REPAIR_STEPS.map((s) => <SelectItem key={s} value={s}>{REPAIR_STATUS_LABEL[s]}</SelectItem>)}</SelectContent></Select> : <Badge variant="secondary" className={TONE[r.status]}>{REPAIR_STATUS_LABEL[r.status]}</Badge>)}
                {r.status === "ready" && can.edit && <Button size="sm" onClick={() => setBilling(r)}><PackageCheck className="size-4 me-1.5" /> Give back</Button>}
                <RowActions actions={[
                  { label: "Print job card", icon: Printer, onClick: () => print(r) },
                  { label: "Tell them it's ready", icon: MessageCircle, onClick: () => tell(r), hidden: r.status !== "ready" },
                  { label: "Edit", icon: Pencil, onClick: () => setEditing({ job: r }), hidden: !open || !can.edit },
                  { label: "Take an advance", icon: HandCoins, onClick: () => setAdvance(r), hidden: !open || !can.edit },
                  { label: "Give back and bill", icon: PackageCheck, onClick: () => setBilling(r), hidden: !open || r.status === "ready" || !can.edit },
                  { label: "View bill", icon: Receipt, onClick: () => onOpenBill(r.sale_id!), hidden: !r.sale_id },
                  { label: "Cancel job", icon: Ban, onClick: () => void ask(`Cancel ${r.number}?`, "The device goes back unrepaired and nothing is billed. An advance stays on the customer's ledger until you pay it back.", "Cancel job", () => api.setStatus(r.id, "cancelled"), "Job cancelled"), hidden: !open || !can.edit },
                  { label: "Reopen", icon: RotateCcw, onClick: () => void act(() => api.setStatus(r.id, "received"), "Job reopened"), hidden: r.status !== "cancelled" || !can.edit },
                  { label: "Delete", icon: Trash2, onClick: () => void ask(`Delete ${r.number}?`, "This can't be undone.", "Delete", () => api.remove(r.id), "Job deleted"), destructive: true, hidden: !!r.sale_id || !can.remove },
                ]} />
              </li>
            );
          })}</ul>
        )}
      </Card>
      {editing && <JobDialog api={api} currency={shop.currency} job={editing.job} from={editing.from} onDone={(r) => { const fresh = !editing.job; setEditing(null); if (r) { void load(); if (fresh) print(r); } }} />}
      {billing && <BillDialog api={api} currency={shop.currency} job={billing} onDone={(saleId) => { setBilling(null); void load(); if (saleId) onOpenBill(saleId); }} />}
      {advance && <AdvanceDialog api={api} job={advance} onDone={() => { setAdvance(null); void load(); }} />}
      {lookup && <WarrantyDialog api={api} canStart={can.create} onOpenBill={onOpenBill} onClose={() => setLookup(false)} onStart={(h) => { setLookup(false); setEditing({ job: null, from: h }); }} />}
      {dialog}
    </div>
  );
}

function JobDialog({ api, currency, job, from, onDone }: { api: RepairsApi; currency: string; job: RepairDto | null; from?: WarrantyHit; onDone: (r: RepairDto | null) => void }) {
  const [form, setForm] = useState<Awaited<ReturnType<RepairsApi["form"]>>>({ customers: [], products: [], technicians: [] });
  const [v, setV] = useState({
    customer_id: job?.customer_id ?? from?.customer_id ?? "", customer_name: job && !job.customer_id ? job.customer_name : "", customer_phone: job && !job.customer_id ? job.customer_phone ?? "" : "",
    device: job?.device ?? from?.product_name ?? "", imei: job?.imei ?? from?.imei?.split(" / ")[0] ?? "", fault: job?.fault ?? "", accessories: job?.accessories ?? "", condition: job?.condition ?? "",
    estimate: job?.estimate != null ? String(job.estimate) : "", promised_date: job?.promised_date ?? "", technician: job?.technician ?? "", warranty: job?.warranty ?? !!from?.until,
    labour: job?.labour ? String(job.labour) : "", notes: job?.notes ?? "",
  });
  const [parts, setParts] = useState((job?.parts ?? []).map((p) => ({ ...p, quantity: String(p.quantity), unit_price: String(p.unit_price) })));
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.form().then(setForm).catch((e) => toast.error(message(e, "Could not load customers and parts"))); }, [api]);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const field = (key: "device" | "imei" | "accessories" | "condition", label: string, placeholder = "") => (
    <div className="space-y-1.5"><Label htmlFor={`rp-${key}`}>{label}</Label><Input id={`rp-${key}`} value={v[key]} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value })} /></div>
  );
  const save = async () => {
    const input: RepairInput = {
      ...v, customer_id: v.customer_id || null, estimate: v.estimate === "" ? null : num(v.estimate), promised_date: v.promised_date || null, labour: num(v.labour),
      warranty_item_id: from?.item_id ?? job?.warranty_item_id ?? null, warranty_bill: from?.bill_number ?? job?.warranty_bill ?? null,
      parts: parts.map((p) => ({ ...p, quantity: num(p.quantity), unit_price: num(p.unit_price) })),
    };
    setBusy(true);
    try {
      const r = await api.save(job?.id ?? null, input);
      if (!r.ok) return void toast.error(failure(r));
      toast.success(`${r.repair.number} saved`);
      onDone(r.repair);
    } catch (e) { toast.error(message(e, "Could not save the job")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(null); }}>
      <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{job ? `Job ${job.number}` : "New repair job"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label>Customer</Label>
            <PartySelect className="w-full" value={v.customer_id} onChange={(customer_id) => set({ customer_id })} options={form.customers} placeholder="Choose a customer" emptyLabel="Not on the list: type below" />
            {!v.customer_id && <div className="grid grid-cols-2 gap-2"><Input placeholder="Name" aria-label="Customer name" value={v.customer_name} onChange={(e) => set({ customer_name: e.target.value })} /><PhoneInput placeholder="Phone" aria-label="Customer phone" value={v.customer_phone} onChange={(e) => set({ customer_phone: e.target.value })} /></div>}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">{field("device", "Device", "Samsung A15, black")}{field("imei", "IMEI or serial (optional)")}</div>
          <div className="space-y-1.5"><Label htmlFor="rp-fault">What is wrong</Label><Textarea id="rp-fault" rows={2} value={v.fault} onChange={(e) => set({ fault: e.target.value })} /></div>
          <div className="grid sm:grid-cols-2 gap-3">{field("accessories", "Left with it", "Charger, SIM, cover")}{field("condition", "Condition", "Scratched back")}</div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label>Ready by</Label><DateInput value={v.promised_date} onChange={(e) => set({ promised_date: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="rp-estimate">Estimate</Label><Input id="rp-estimate" type="number" min="0" value={v.estimate} onChange={(e) => set({ estimate: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="rp-tech">Repaired by</Label><Input id="rp-tech" list="rp-techs" value={v.technician} onChange={(e) => set({ technician: e.target.value })} /><datalist id="rp-techs">{form.technicians.map((t) => <option key={t} value={t} />)}</datalist></div>
          </div>
          <label className="flex items-start gap-2 text-sm cursor-pointer"><Checkbox className="mt-0.5" checked={v.warranty} onCheckedChange={(x) => set({ warranty: !!x })} /><span>Under warranty{(from?.bill_number || job?.warranty_bill) && ` (bill ${from?.bill_number ?? job?.warranty_bill})`}<span className="block text-xs text-muted-foreground">Set the prices to 0 for what the customer doesn&apos;t pay. The parts still leave your stock.</span></span></label>
          <div className="space-y-2 border-t pt-3">
            <Label>Parts used</Label>
            <ProductPick products={form.products} label="Add a part…" detail={(p) => formatMoney(p.price, currency)} onPick={(p) => setParts([...parts, { product_id: p.product_id, variant_id: p.variant_id, product_name: p.name, unit: p.unit, quantity: "1", unit_price: v.warranty ? "0" : String(p.price) }])} />
            {parts.map((p, i) => (
              <div key={i} className="flex items-center gap-2 text-sm"><span className="flex-1 min-w-0">{p.product_name}</span>
                <Input className="w-20 text-end" type="number" min="0" step="any" aria-label={`Quantity of ${p.product_name}`} value={p.quantity} onChange={(e) => setParts(parts.map((x, n) => (n === i ? { ...x, quantity: e.target.value } : x)))} />
                <Input className="w-28 text-end" type="number" min="0" step="any" aria-label={`Price of ${p.product_name}`} value={p.unit_price} onChange={(e) => setParts(parts.map((x, n) => (n === i ? { ...x, unit_price: e.target.value } : x)))} />
                <Button size="icon" variant="ghost" className="size-8" aria-label={`Remove ${p.product_name}`} onClick={() => setParts(parts.filter((_, n) => n !== i))}><X className="size-4" /></Button></div>
            ))}
            <div className="flex items-center justify-between gap-3"><Label htmlFor="rp-labour">Labour</Label><Input id="rp-labour" className="w-32 text-end" type="number" min="0" value={v.labour} placeholder="0" onChange={(e) => set({ labour: e.target.value })} /></div>
            <div className="flex justify-between font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(repairTotal({ labour: num(v.labour), parts: parts.map((p) => ({ ...p, quantity: num(p.quantity), unit_price: num(p.unit_price) })) }), currency)}</span></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="rp-notes">Notes (printed)</Label><Input id="rp-notes" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}{job ? "Save" : "Save and print card"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BillDialog({ api, currency, job, onDone }: { api: RepairsApi; currency: string; job: RepairDto; onDone: (saleId: string | null) => void }) {
  const money = (n: number) => formatMoney(n, currency);
  const [q, setQ] = useState<Awaited<ReturnType<RepairsApi["quote"]>>>(null);
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.quote(job.id).then(setQ).catch((e) => toast.error(message(e, "Could not work out the bill"))); }, [api, job.id]);
  const off = Math.min(num(discount), q?.subtotal ?? 0);
  // The tax follows the discounted amount, as it does on any bill.
  const total = q ? Math.round((q.subtotal - off) * (q.subtotal > 0 ? q.total / q.subtotal : 1) * 100) / 100 : 0;
  const credit = Math.min(q?.credit ?? 0, total);
  const toPay = Math.round((total - credit) * 100) / 100;
  const paying = paid === null ? toPay : num(paid);
  const owed = Math.max(0, Math.round((toPay - paying) * 100) / 100);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.deliver(job.id, { paid: paying, account_id: account, discount: off });
      if (!r.ok) return void toast.error(failure(r));
      toast.success(`${job.number} given back`);
      onDone(r.sale_id);
    } catch (e) { toast.error(message(e, "Could not bill the job")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Give back {job.device}</DialogTitle></DialogHeader>
        {!q ? <div className="py-8 flex justify-center"><Loader2 className="size-5 animate-spin" /></div> : q.subtotal <= 0 && !job.parts.length ? <p className="text-sm">Nothing to pay. The job is closed without a bill.</p> : (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span>Parts and labour</span><span className="tabular-nums">{money(q.subtotal)}</span></div>
            <div className="flex justify-between items-center"><Label htmlFor="rb-off">Discount</Label><Input id="rb-off" className="w-32 text-end" type="number" min="0" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
            <div className="flex justify-between font-semibold text-base"><span>Total{q.tax > 0 ? " with tax" : ""}</span><span className="tabular-nums">{money(total)}</span></div>
            {credit > 0 && <div className="flex justify-between text-success"><span>From their advance</span><span className="tabular-nums">− {money(credit)}</span></div>}
            <div className="flex justify-between items-center"><Label htmlFor="rb-paid">Paying now</Label><Input id="rb-paid" className="w-32 text-end" type="number" min="0" value={paid ?? String(toPay)} onChange={(e) => setPaid(e.target.value)} /></div>
            {paying > 0 && <AccountPicker label="Paid into" value={account} onChange={setAccount} allowNone={false} />}
            {owed > 0 && <p className={job.customer_id ? "text-amber-700" : "text-destructive"}>{job.customer_id ? `${money(owed)} goes on their ledger.` : "Choose a saved customer on the job to leave anything unpaid."}</p>}
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy || !q || (owed > 0 && !job.customer_id)}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Give back</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdvanceDialog({ api, job, onDone }: { api: RepairsApi; job: RepairDto; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.advance(job.id, num(amount), account);
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Advance taken. It comes off the bill.");
      onDone();
    } catch (e) { toast.error(message(e, "Could not save the advance")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Advance for {job.number}</DialogTitle></DialogHeader>
        {!job.customer_id ? <p className="text-sm">Choose a saved customer on this job first. An advance is kept on their ledger until the bill.</p> : (
          <div className="space-y-3"><div className="space-y-1.5"><Label htmlFor="ra-amount">Amount from {job.customer_name}</Label><Input id="ra-amount" autoFocus type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <AccountPicker label="Received into" value={account} onChange={setAccount} allowNone={false} /></div>
        )}
        <DialogFooter><Button variant="outline" onClick={onDone} disabled={busy}>Close</Button>{job.customer_id && <Button onClick={() => void save()} disabled={busy || num(amount) <= 0}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Take advance</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WarrantyDialog({ api, canStart, onStart, onOpenBill, onClose }: { api: RepairsApi; canStart: boolean; onStart: (h: WarrantyHit) => void; onOpenBill: (saleId: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<WarrantyHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const find = async () => {
    setBusy(true);
    try { setHits(await api.warranty(query)); } catch (e) { toast.error(message(e, "Could not look it up")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Check a warranty</DialogTitle></DialogHeader>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void find(); }}>
          <Input autoFocus placeholder="IMEI, bill number, phone or customer" aria-label="IMEI, bill number, phone or customer" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button type="submit" disabled={busy || !query.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}<span className="sr-only">Look up</span></Button>
        </form>
        {hits && !hits.length && <p className="text-sm text-muted-foreground py-4 text-center">Nothing sold matches that. The IMEI has to have been written on the bill.</p>}
        {hits && hits.length > 0 && <ul className="border rounded-lg divide-y">{hits.map((h) => {
          const live = h.until !== null && h.until >= today();
          return (
            <li key={h.item_id} className="p-3 text-sm flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-48"><div className="font-medium">{h.product_name}</div><div className="text-xs text-muted-foreground">{h.imei ? `${h.imei} · ` : ""}bill {h.bill_number}, {fmtDate(h.sold_at)}{h.customer_name ? ` · ${h.customer_name}` : ""}</div>
                <div className={live ? "text-success font-medium" : "text-destructive font-medium"}>{h.until === null ? "Sold without a warranty" : live ? `Covered until ${fmtDate(h.until)}` : `Ended ${fmtDate(h.until)}`}{h.returned && <span className="text-amber-700"> · brought back on a return</span>}</div></div>
              <Button size="sm" variant="ghost" onClick={() => onOpenBill(h.sale_id)}>Bill</Button>
              {canStart && <Button size="sm" variant="outline" onClick={() => onStart(h)}>Start a job</Button>}
            </li>
          );
        })}</ul>}
      </DialogContent>
    </Dialog>
  );
}
