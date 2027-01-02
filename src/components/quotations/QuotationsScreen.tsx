
/**
 * Quotations: write a price for a customer, print or WhatsApp it, and turn it
 * into a bill at the till. Each app passes its own `api` and `onConvert`.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Ban, Loader2, MessageCircle, Pencil, Plus, Printer, Receipt, RotateCcw, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartySelect } from "@/components/PartySelect";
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
import { specialPriceFor, type CustomerPricing } from "@/lib/price-levels";
import {
  QUOTE_STATUS_LABEL, quotationDoc, quotationMessage, quoteState,
  type QuotationDto, type QuotationForm, type QuotationProduct, type QuotationsApi,
} from "@/lib/quotations";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const TONE: Record<string, string> = { open: "bg-primary/10 text-primary", billed: "bg-success/10 text-success", expired: "bg-amber-500/10 text-amber-700", cancelled: "bg-muted text-muted-foreground" };
const VIEWS = [["open", "Open"], ["billed", "Billed"], ["cancelled", "Cancelled"], ["all", "All"]] as const;

interface Line { key: string; product_id: string; variant_id: string | null; product_name: string; unit: string | null; factor: number; quantity: string; unit_price: string; /** Typed by hand: another customer doesn't change it. */ typed: boolean }

export function QuotationsScreen({ api, shop, can, onConvert, onOpenBill }: {
  api: QuotationsApi;
  shop: DocShop & { currency: string; receipt_footer?: string | null };
  can: { create: boolean; edit: boolean; remove: boolean; bill: boolean };
  onConvert: (q: QuotationDto) => void;
  onOpenBill: (saleId: string) => void;
}) {
  const cur = shop.currency;
  const [list, setList] = useState<QuotationDto[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("open");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<QuotationDto | "new" | null>(null);
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async () => {
    try { setList(await api.list()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the quotations")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  useAddNew({ quotation: can.create && (() => setEditing("new")) });
  const shown = useMemo(() => {
    const q = searchText(query);
    return (list ?? []).filter((x) => (view === "all" || x.status === view) &&
      (!q || [x.number, x.customer_name, x.customer_phone, x.bill_number, ...x.items.map((i) => i.product_name)].some((v) => v?.toLowerCase().includes(q))));
  }, [list, view, query]);
  const print = (q: QuotationDto) => void printReceipt("order", buildDocHtml(quotationDoc(q, cur, shop.receipt_footer), shop), "a4");
  const send = (q: QuotationDto) => {
    const url = q.customer_phone ? buildWaReminderUrl(q.customer_phone, quotationMessage(q, shop.name, cur)) : null;
    if (!url) return void toast.error("This customer has no usable phone number.");
    window.open(url, "_blank", "noopener");
  };
  const act = async (run: () => Promise<{ ok: boolean }>, done: string) => {
    try { const r = await run(); if (r.ok) toast.success(done); else toast.error(failure(r)); } catch (e) { toast.error(message(e, "That didn't work")); }
    void load();
  };
  const remove = async (q: QuotationDto) => {
    if (await confirm({ title: `Delete ${q.number}?`, description: q.sale_id ? "Its bill stays as it is." : "This can't be undone.", confirmLabel: "Delete" })) await act(() => api.remove(q.id), `${q.number} deleted`);
  };
  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="me-auto"><h1 className="text-2xl font-bold tracking-tight">Quotations</h1><p className="text-sm text-muted-foreground">Offer a price, print it or send it, and turn it into a bill when they say yes.</p></div>
        {can.create && <Button onClick={() => setEditing("new")}><Plus className="size-4 me-1.5" /> New quotation</Button>}
      </div>
      <Card className="shadow-card overflow-hidden">
        <div className="p-3 border-b flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52"><Search className="size-4 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="ps-9" placeholder="Number, customer or product" aria-label="Search quotations" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <div className="flex gap-1">{VIEWS.map(([v, l]) => <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => setView(v)}>{l}</Button>)}</div>
        </div>
        {failed ? <p className="p-6 text-sm text-destructive">{failed}</p> : !list ? <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin" /></div>
          : shown.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{query ? "Nothing matches." : "No quotations here yet."}</p> : (
          <ul className="divide-y">{shown.map((q) => {
            const s = quoteState(q, today());
            return (
              <li key={q.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                <div className="flex-1 min-w-52">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-semibold">{q.number}</span><Badge variant="secondary" className={TONE[s]}>{QUOTE_STATUS_LABEL[s]}</Badge><span className="font-medium">{q.customer_name}</span></div>
                  <div className="text-xs text-muted-foreground">{fmtDate(q.created_at)} · {q.items.length} item{q.items.length === 1 ? "" : "s"}{q.valid_until ? ` · valid until ${fmtDate(q.valid_until)}` : ""}{q.bill_number ? ` · bill ${q.bill_number}` : ""}</div>
                </div>
                <div className="font-semibold tabular-nums">{formatMoney(q.total, cur)}</div>
                {q.status === "open" && can.bill && <Button size="sm" variant="outline" onClick={() => onConvert(q)}><ArrowRightLeft className="size-3.5 me-1.5" /> Make the bill</Button>}
                <RowActions actions={[
                  { label: "Print", icon: Printer, onClick: () => print(q) },
                  { label: "Send on WhatsApp", icon: MessageCircle, onClick: () => send(q) },
                  { label: "View bill", icon: Receipt, onClick: () => onOpenBill(q.sale_id!), hidden: !q.sale_id },
                  { label: "Edit", icon: Pencil, onClick: () => setEditing(q), hidden: q.status !== "open" || !can.edit },
                  { label: "Cancel quotation", icon: Ban, onClick: () => void act(() => api.setStatus(q.id, "cancelled"), `${q.number} cancelled`), hidden: q.status !== "open" || !can.edit },
                  { label: "Reopen", icon: RotateCcw, onClick: () => void act(() => api.setStatus(q.id, "open"), `${q.number} reopened`), hidden: q.status !== "cancelled" || !can.edit },
                  { label: "Delete", icon: Trash2, onClick: () => void remove(q), destructive: true, hidden: !can.remove },
                ]} />
              </li>
            );
          })}</ul>
        )}
      </Card>
      {editing && <QuoteDialog api={api} currency={cur} quote={editing === "new" ? null : editing} onDone={(q) => { setEditing(null); if (q) void load(); }} />}
      {dialog}
    </div>
  );
}

function QuoteDialog({ api, currency, quote, onDone }: { api: QuotationsApi; currency: string; quote: QuotationDto | null; onDone: (q: QuotationDto | null) => void }) {
  const money = (n: number) => formatMoney(n, currency);
  const [form, setForm] = useState<QuotationForm>({ customers: [], products: [] });
  const [customerId, setCustomerId] = useState(quote?.customer_id ?? "");
  const [name, setName] = useState(quote && !quote.customer_id ? quote.customer_name : "");
  const [phone, setPhone] = useState(quote && !quote.customer_id ? quote.customer_phone ?? "" : "");
  const [valid, setValid] = useState(quote?.valid_until ?? "");
  const [discount, setDiscount] = useState(quote?.discount ? String(quote.discount) : "");
  const [notes, setNotes] = useState(quote?.notes ?? "");
  const [pricing, setPricing] = useState<CustomerPricing | null>(null);
  const [lines, setLines] = useState<Line[]>((quote?.items ?? []).map((i, n) => ({
    key: String(n), product_id: i.product_id, variant_id: i.variant_id, product_name: i.product_name, unit: i.unit, factor: i.unit_factor ?? 1,
    quantity: String(i.quantity), unit_price: String(i.unit_price), typed: true,
  })));
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.form().then(setForm).catch((e) => toast.error(message(e, "Could not load products"))); }, [api]);
  const productOf = (l: Pick<Line, "product_id" | "variant_id">) => form.products.find((p) => p.product_id === l.product_id && p.variant_id === l.variant_id);
  const priceOf = (p: QuotationProduct, c: CustomerPricing | null) =>
    specialPriceFor(c, { product_id: p.product_id, variant_id: p.variant_id, ordinary: p.price, wholesale: p.wholesale })?.price ?? p.price;
  useEffect(() => {
    let live = true;
    const apply = (c: CustomerPricing | null) => {
      if (!live) return;
      setPricing(c);
      setLines((ls) => ls.map((l) => { const p = productOf(l); return l.typed || !p ? l : { ...l, unit_price: String(r2(priceOf(p, c) * l.factor)) }; }));
    };
    if (customerId) api.pricing(customerId).then(apply).catch(() => apply(null)); else apply(null);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the customer changes
  }, [customerId]);
  const patch = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const add = (p: QuotationProduct) => setLines((ls) => {
    const had = ls.find((l) => l.product_id === p.product_id && l.variant_id === p.variant_id);
    if (had) return ls.map((l) => (l === had ? { ...l, quantity: String(num(l.quantity) + 1) } : l));
    return [...ls, { key: `${p.key}:${Date.now()}`, product_id: p.product_id, variant_id: p.variant_id, product_name: p.name, unit: p.unit, factor: 1, quantity: "1", unit_price: String(priceOf(p, pricing)), typed: false }];
  });
  const subtotal = r2(lines.reduce((s, l) => s + r2(num(l.quantity) * num(l.unit_price)), 0));
  const save = async () => {
    if (!customerId && !name.trim()) return void toast.error("Choose a customer, or type their name.");
    if (!lines.length) return void toast.error("Add at least one product.");
    if (lines.some((l) => num(l.quantity) <= 0)) return void toast.error("Every line needs a quantity.");
    setBusy(true);
    try {
      const r = await api.save(quote?.id ?? null, {
        customer_id: customerId || null, customer_name: name, customer_phone: phone, valid_until: valid || null, discount: num(discount), notes,
        items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, product_name: l.product_name, unit: l.unit, unit_factor: l.factor === 1 ? null : l.factor, quantity: num(l.quantity), unit_price: num(l.unit_price) })),
      });
      if (!r.ok) return void toast.error(failure(r));
      toast.success(`${r.quotation.number} saved`);
      onDone(r.quotation);
    } catch (e) { toast.error(message(e, "Could not save the quotation")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(null); }}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{quote ? `Edit ${quote.number}` : "New quotation"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <div className="space-y-1.5"><Label>Customer</Label>
              <PartySelect className="w-full" value={customerId} onChange={setCustomerId} options={form.customers} placeholder="Choose a customer" emptyLabel="Not on the list: type below" />
              {!customerId && <div className="grid grid-cols-2 gap-2"><Input placeholder="Name" aria-label="Customer name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} /><PhoneInput placeholder="Phone" aria-label="Customer phone" value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} /></div>}
            </div>
            <div className="space-y-1.5"><Label>Valid until (optional)</Label><DateInput value={valid} onChange={(e) => setValid(e.target.value)} /></div>
          </div>
          <div className="space-y-2">
            <Label>Products</Label>
            <ProductPick products={form.products} onPick={add} detail={(p) => `${money(priceOf(p, pricing))}${p.unit ? ` / ${p.unit}` : ""}`} />
            {lines.length > 0 && <div className="rounded-lg border divide-y">{lines.map((l) => {
              const p = productOf(l);
              const units = [{ name: p?.unit ?? (l.factor === 1 ? l.unit : null), factor: 1 }, ...(p?.units ?? [])];
              const at = units.findIndex((u) => u.factor === l.factor && (u.name ?? "") === (l.unit ?? ""));
              return (
                <div key={l.key} className="grid grid-cols-[1fr_1fr_1fr_2rem] sm:grid-cols-[minmax(0,1fr)_80px_110px_110px_100px_2rem] gap-2 p-2 items-center text-sm">
                  <span className="col-span-4 sm:col-span-1 font-medium break-words">{l.product_name}</span>
                  <Input className="h-8 text-end" type="number" min="0" step="any" aria-label={`Quantity of ${l.product_name}`} value={l.quantity} onChange={(e) => patch(l.key, { quantity: e.target.value })} />
                  {units.length > 1 && at >= 0 ? (
                    <Select value={String(at)} onValueChange={(v) => { const u = units[Number(v)]; patch(l.key, { unit: u.name, factor: u.factor, unit_price: String(r2((num(l.unit_price) / l.factor) * u.factor)) }); }}>
                      <SelectTrigger className="h-8" aria-label="Unit"><SelectValue /></SelectTrigger><SelectContent>{units.map((u, i) => <SelectItem key={i} value={String(i)}>{u.name || "Unit"}</SelectItem>)}</SelectContent>
                    </Select>
                  ) : <span className="text-muted-foreground">{l.unit ?? "—"}</span>}
                  <Input className="h-8 text-end" type="number" min="0" step="any" aria-label={`Rate of ${l.product_name}`} value={l.unit_price} onChange={(e) => patch(l.key, { unit_price: e.target.value, typed: true })} />
                  <span className="hidden sm:block text-end tabular-nums">{money(r2(num(l.quantity) * num(l.unit_price)))}</span>
                  <Button size="icon" variant="ghost" className="size-8" aria-label={`Remove ${l.product_name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}><X className="size-4" /></Button>
                </div>
              );
            })}</div>}
          </div>
          <div className="ms-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{money(subtotal)}</span></div>
            <div className="flex justify-between items-center gap-3"><Label htmlFor="qt-discount">Discount</Label><Input id="qt-discount" className="h-8 w-32 text-end" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></div>
            <div className="flex justify-between font-semibold text-base"><span>Total</span><span className="tabular-nums">{money(r2(subtotal - num(discount)))}</span></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="qt-notes">Terms or notes (printed)</Label><Textarea id="qt-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save quotation</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
