/**
 * Delivery orders — write one for a customer, print it for the truck or send
 * it on WhatsApp, and "Convert to bill" when it is time to charge. Nothing
 * here moves stock or money; the bill made from an order does. Truck passes
 * printed from a bill on the Sales page are listed here too.
 *
 * Shared by both apps. Each passes its own `api` (server actions on the web,
 * RPC on the terminal), `onConvert` (opens that app's till) and `onOpenBill`.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RowActions } from "@/components/RowActions";
import { ArrowRightLeft, Ban, ClipboardCheck, Loader2, Pencil, Plus, Printer, Receipt, RotateCcw, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartySelect } from "@/components/PartySelect";
import { SalesmanPicker } from "@/components/SalesmanPicker";
import { DateInput } from "@/components/DateInput";
import { OrderSlipDialog } from "@/components/OrderSlipDialog";
import { CatalogFilterBar, useCatalogFilter } from "@/components/reports/CatalogFilterBar";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAddNew } from "@/hooks/useAddNew";
import { formatMoney } from "@/lib/format";
import { fmtDate } from "@/lib/date-format";
import type { OrderSlipDto, OrderSlipShop } from "@/lib/order-slip";
import {
  DO_STATUS_LABEL,
  type DeliveryOrderFormData,
  type DeliveryOrderRowDto,
  type DeliveryOrdersApi,
  type DeliveryOrderStatus,
  type DoProductOption,
} from "@/lib/delivery-orders";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

interface DraftLine {
  key: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  unit: string;
  unit_factor: number;
  quantity: string;
  unit_price: string;
}

interface Draft {
  id: string | null;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  salesman_id: string | null;
  delivery_date: string;
  vehicle_number: string;
  driver_name: string;
  driver_phone: string;
  deliver_to: string;
  notes: string;
  lines: DraftLine[];
}

const EMPTY: Draft = {
  id: null, customer_id: "", customer_name: "", customer_phone: "", salesman_id: null, delivery_date: "",
  vehicle_number: "", driver_name: "", driver_phone: "", deliver_to: "", notes: "", lines: [],
};
const NO_FORM: DeliveryOrderFormData = { customers: [], products: [], salesmen: [], categories: [], brands: [] };

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const COLS = "sm:grid-cols-[minmax(0,1fr)_90px_120px_110px_100px_36px]";

export function DeliveryOrdersScreen({
  api, shop, salesmenEnabled, can, onConvert, onOpenBill,
}: {
  api: DeliveryOrdersApi;
  shop: OrderSlipShop;
  salesmenEnabled: boolean;
  can: { create: boolean; edit: boolean; remove: boolean; bill: boolean };
  /** Open this app's till filled from the order. */
  onConvert: (order: DeliveryOrderRowDto) => void;
  onOpenBill: (saleId: string) => void;
}) {
  const cur = shop.currency;
  const [filter, setFilter] = useState<DeliveryOrderStatus | "all">("open");
  const [orders, setOrders] = useState<DeliveryOrderRowDto[] | null>(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<DeliveryOrderFormData>(NO_FORM);
  // Category / Brand narrow the "Add a product" list; a parent category takes its sub-categories.
  const catalogFilter = useCatalogFilter(form.products, form.categories, form.brands);
  const pickable = useMemo(() => form.products.filter((p) => catalogFilter.match(p)), [form.products, catalogFilter.match]);
  const showCatalogFilter = catalogFilter.options.categories.length > 0 || catalogFilter.options.brands.length > 0;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [slip, setSlip] = useState<OrderSlipDto | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();

  // Switching tabs quickly: only the last request may fill the list.
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const rows = await api.list(filter);
      if (mine === request.current) setOrders(rows);
    } catch (e) {
      if (mine !== request.current) return;
      setOrders([]);
      toast.error(message(e, "Could not load delivery orders"));
    }
  }, [api, filter]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const q = searchText(query);
    if (!q || !orders) return orders;
    return orders.filter((o) =>
      [o.number, o.bill_number, o.customer_name, o.customer_phone, o.vehicle_number, o.driver_name, ...o.items.map((i) => i.product_name)]
        .some((v) => v?.toLowerCase().includes(q)));
  }, [orders, query]);

  const loadForm = useCallback(async () => {
    try {
      setForm(await api.formData());
    } catch (e) {
      toast.error(message(e, "Could not load customers and products"));
    }
  }, [api]);

  const openNew = () => { setDraft({ ...EMPTY }); void loadForm(); };
  useAddNew({ "delivery-order": can.create && openNew });

  const openEdit = (o: DeliveryOrderRowDto) => {
    setDraft({
      id: o.id,
      customer_id: o.customer_id ?? "",
      customer_name: o.customer_id ? "" : o.customer_name ?? "",
      customer_phone: o.customer_id ? "" : o.customer_phone ?? "",
      salesman_id: o.salesman_id,
      delivery_date: o.delivery_date ?? "",
      vehicle_number: o.vehicle_number ?? "",
      driver_name: o.driver_name ?? "",
      driver_phone: o.driver_phone ?? "",
      deliver_to: o.deliver_to ?? "",
      notes: o.notes ?? "",
      lines: o.items.map((i) => ({
        key: i.id,
        product_id: i.product_id,
        variant_id: i.variant_id,
        product_name: i.product_name,
        unit: i.unit ?? "",
        unit_factor: i.unit_factor ?? 1,
        quantity: String(i.quantity),
        unit_price: String(i.unit_price),
      })),
    });
    void loadForm();
  };

  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const patchLine = (key: string, p: Partial<DraftLine>) =>
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) } : d));

  const addProduct = (p: DoProductOption) => {
    setDraft((d) => {
      if (!d) return d;
      // The same product twice is one line with more on it.
      const existing = d.lines.find((l) => l.product_id === p.product_id && l.variant_id === p.variant_id);
      if (existing) return { ...d, lines: d.lines.map((l) => (l === existing ? { ...l, quantity: String(num(l.quantity) + 1) } : l)) };
      return {
        ...d,
        lines: [...d.lines, {
          key: `${p.key}:${Date.now()}`, product_id: p.product_id, variant_id: p.variant_id, product_name: p.name,
          unit: p.unit ?? "", unit_factor: 1, quantity: "1", unit_price: String(p.price),
        }],
      };
    });
    setPickerOpen(false);
    setSearch("");
  };

  /** The units a line can be written in: the stock unit, then the bigger ones it is sold in. */
  const unitsOf = (l: DraftLine) => {
    const p = form.products.find((x) => x.product_id === l.product_id && x.variant_id === l.variant_id);
    const list = p ? [{ name: p.unit ?? "", factor: 1 }, ...p.units] : [];
    return list.some((u) => u.name === l.unit && u.factor === l.unit_factor) ? list : [{ name: l.unit, factor: l.unit_factor }, ...list];
  };
  /** Another unit is the same goods at the same rate: the price follows. */
  const setUnit = (l: DraftLine, u: { name: string; factor: number }) =>
    patchLine(l.key, { unit: u.name, unit_factor: u.factor, unit_price: String(r2((num(l.unit_price) / l.unit_factor) * u.factor)) });

  const draftTotal = draft ? draft.lines.reduce((a, l) => a + r2(num(l.quantity) * num(l.unit_price)), 0) : 0;

  const save = async () => {
    if (!draft) return;
    if (!draft.customer_id && !draft.customer_name.trim()) return toast.error("Choose a customer, or type their name");
    if (draft.lines.length === 0) return toast.error("Add at least one product");
    if (draft.lines.some((l) => num(l.quantity) <= 0)) return toast.error("Every line needs a quantity");
    setSaving(true);
    try {
      const res = await api.save(draft.id, {
        customer_id: draft.customer_id || null,
        customer_name: draft.customer_id ? null : draft.customer_name.trim(),
        customer_phone: draft.customer_id ? null : draft.customer_phone.trim() || null,
        salesman_id: draft.salesman_id,
        delivery_date: draft.delivery_date || null,
        vehicle_number: draft.vehicle_number.trim() || null,
        driver_name: draft.driver_name.trim() || null,
        driver_phone: draft.driver_phone.trim() || null,
        deliver_to: draft.deliver_to.trim() || null,
        notes: draft.notes.trim() || null,
        items: draft.lines.map((l) => ({
          product_id: l.product_id,
          variant_id: l.variant_id,
          product_name: l.product_name,
          unit: l.unit || null,
          unit_factor: l.unit_factor === 1 ? null : l.unit_factor,
          quantity: num(l.quantity),
          unit_price: num(l.unit_price),
        })),
      });
      if (!res.ok) return toast.error(failure(res));
      toast.success(draft.id ? `${res.order.number} updated` : `${res.order.number} created`);
      setDraft(null);
      void load();
      // Straight to the slip: the point of making it is to hand it over.
      const s = await api.slip(res.order.id);
      if (s) setSlip(s);
    } catch (e) {
      toast.error(message(e, "Could not save the delivery order"));
    } finally {
      setSaving(false);
    }
  };

  const showSlip = async (o: DeliveryOrderRowDto) => {
    try {
      const s = await api.slip(o.id);
      if (s) setSlip(s);
      else toast.error("Could not open the delivery order");
    } catch (e) {
      toast.error(message(e, "Could not open the delivery order"));
    }
  };

  const act = async (run: () => Promise<{ ok: boolean }>, done: string) => {
    try {
      const res = await run();
      if (!res.ok) toast.error(failure(res));
      else toast.success(done);
    } catch (e) {
      toast.error(message(e, "Something went wrong"));
    }
    void load();
  };

  const cancel = async (o: DeliveryOrderRowDto) => {
    const ok = await confirm({ title: `Cancel ${o.number}?`, description: "It can be reopened later. Stock and money aren't affected.", confirmLabel: "Cancel order", variant: "destructive" });
    if (ok) await act(() => api.setStatus(o.id, "cancelled"), `${o.number} cancelled`);
  };

  const remove = async (o: DeliveryOrderRowDto) => {
    const ok = await confirm({
      title: `Delete ${o.number}?`,
      description: o.sale_id ? "Only the delivery order is deleted. Its bill stays as it is." : "This can't be undone.",
      confirmLabel: "Delete",
      variant: "destructive",
    });
    if (ok) await act(() => api.remove(o.id), `${o.number} deleted`);
  };

  const statusTone = (s: DeliveryOrderStatus) =>
    s === "open" ? "bg-primary/10 text-primary" : s === "billed" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground";
  const oldSalesman = draft?.salesman_id && !form.salesmen.some((s) => s.id === draft.salesman_id)
    ? { id: draft.salesman_id, name: "Current salesman" } : null;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardCheck className="size-6 text-primary" /> Delivery orders
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Write what is going out to a customer and print it for the truck, with or without prices. Convert it to a
            bill when you charge for it; stock and the ledger move then.
          </p>
        </div>
        {can.create && (
          <Button onClick={openNew} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
            <Plus className="size-4 mr-1.5" /> New delivery order
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit">
          {(["open", "billed", "cancelled", "all"] as const).map((k) => (
            <Button key={k} size="sm" variant={filter === k ? "default" : "ghost"} onClick={() => setFilter(k)} className="h-7 px-3 text-xs">
              {k === "all" ? "All" : DO_STATUS_LABEL[k]}
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="size-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input className="pl-8 h-9" placeholder="Number, customer, vehicle, product" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search delivery orders" />
        </div>
      </div>

      <Card className="shadow-card overflow-hidden">
        {shown === null ? (
          <div className="p-10 text-center text-muted-foreground"><Loader2 className="size-5 animate-spin inline" /></div>
        ) : shown.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {query.trim() ? "Nothing matches that search."
              : filter === "open" ? "No open delivery orders."
              : filter === "billed" ? "None yet. Orders turned into a bill, and passes printed from a bill, show here."
              : "Nothing here."}
          </div>
        ) : (
          <ul className="divide-y">
            {shown.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 even:bg-muted/25 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{o.number}</span>
                    <Badge variant="outline" className={`border-0 ${statusTone(o.status)}`}>{DO_STATUS_LABEL[o.status]}</Badge>
                    <span className="font-medium truncate">{o.customer_name ?? "Walk-in"}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {fmtDate(o.created_at)} · {o.items_count} item{o.items_count === 1 ? "" : "s"}
                    {o.delivery_date ? ` · deliver on ${fmtDate(o.delivery_date)}` : ""}
                    {o.vehicle_number ? ` · ${o.vehicle_number}` : ""}
                    {o.bill_number ? ` · ${o.source === "bill" ? "printed from" : "became"} bill ${o.bill_number}` : ""}
                  </div>
                </div>
                <div className="text-right tabular-nums font-semibold">{o.total ? formatMoney(o.total, cur) : "—"}</div>
                <div className="flex items-center gap-1">
                  {/* The one step that moves an order forward stays a labelled button. */}
                  {o.status === "open" && can.bill && (
                    <Button variant="outline" size="sm" title="Open the till filled from this order" onClick={() => onConvert(o)}>
                      <ArrowRightLeft className="size-3.5 mr-1.5" /> Convert to bill
                    </Button>
                  )}
                  <RowActions
                    actions={[
                      { label: "Print / WhatsApp", icon: Printer, onClick: () => void showSlip(o) },
                      { label: "View bill", icon: Receipt, onClick: () => onOpenBill(o.sale_id!), hidden: !o.sale_id },
                      { label: "Edit", icon: Pencil, onClick: () => openEdit(o), hidden: o.status !== "open" || !can.edit },
                      { label: "Cancel order", icon: Ban, onClick: () => void cancel(o), hidden: o.status !== "open" || !can.edit },
                      { label: "Reopen", icon: RotateCcw, onClick: () => void act(() => api.setStatus(o.id, "open"), `${o.number} reopened`), hidden: o.status !== "cancelled" || !can.edit },
                      { label: "Delete", icon: Trash2, onClick: () => void remove(o), destructive: true, hidden: !can.remove },
                    ]}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={!!draft} onOpenChange={(o) => { if (!o && !saving) setDraft(null); }}>
        <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{draft?.id ? "Edit delivery order" : "New delivery order"}</DialogTitle></DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className={`grid gap-3 ${salesmenEnabled ? "sm:grid-cols-[2fr_1fr_1fr]" : "sm:grid-cols-[2fr_1fr]"}`}>
                <div className="space-y-1.5">
                  <Label>Customer</Label>
                  <PartySelect
                    value={draft.customer_id}
                    onChange={(id) => patch({ customer_id: id })}
                    options={form.customers}
                    placeholder="Choose a customer"
                    emptyLabel="Not on the list — type below"
                    className="w-full"
                  />
                  {!draft.customer_id && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input placeholder="Customer name" value={draft.customer_name} onChange={(e) => patch({ customer_name: e.target.value })} />
                      <PhoneInput placeholder="Phone (for WhatsApp)" value={draft.customer_phone} onChange={(e) => patch({ customer_phone: e.target.value })} />
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Deliver on (optional)</Label>
                  <DateInput value={draft.delivery_date} onChange={(e) => patch({ delivery_date: e.target.value })} />
                </div>
                {salesmenEnabled && (
                  <SalesmanPicker value={draft.salesman_id} onChange={(id) => patch({ salesman_id: id })} options={form.salesmen} current={oldSalesman} />
                )}
              </div>

              <div className="space-y-2">
                <Label>Products</Label>
                {showCatalogFilter && (
                  <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
                    <span className="text-xs text-muted-foreground self-center me-1">Add products from</span>
                    <CatalogFilterBar state={catalogFilter} />
                    {catalogFilter.filtered && (
                      <span className="text-xs text-muted-foreground self-center">{pickable.length} to choose from</span>
                    )}
                  </div>
                )}
                <Popover open={pickerOpen} onOpenChange={setPickerOpen} modal>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="w-full justify-start text-muted-foreground font-normal">
                      <Search className="size-4 mr-2" /> Add a product…
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)]" align="start">
                    <Command>
                      <CommandInput placeholder="Search products" value={search} onValueChange={setSearch} autoFocus />
                      <CommandList>
                        <CommandEmpty>No products</CommandEmpty>
                        <CommandGroup>
                          {pickable.map((p) => (
                            <CommandItem key={p.key} value={`${p.name} ${p.key}`} onSelect={() => addProduct(p)}>
                              <span className="truncate">{p.name}</span>
                              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{formatMoney(p.price, cur)}{p.unit ? ` / ${p.unit}` : ""}</span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>

                {draft.lines.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No products yet.</div>
                ) : (
                  <div className="rounded-lg border divide-y">
                    <div className={`hidden sm:grid ${COLS} gap-2 px-3 py-2 text-xs text-muted-foreground`}>
                      <span>Product</span><span className="text-right">Qty</span><span>Unit</span><span className="text-right">Rate</span><span className="text-right">Amount</span><span />
                    </div>
                    {draft.lines.map((l) => {
                      const units = unitsOf(l);
                      return (
                        <div key={l.key} className={`grid grid-cols-2 ${COLS} gap-2 px-3 py-2 items-center`}>
                          <span className="col-span-2 sm:col-span-1 text-sm font-medium break-words">{l.product_name}</span>
                          <Input type="number" min="0" step="any" inputMode="decimal" className="h-8 text-right" value={l.quantity} onChange={(e) => patchLine(l.key, { quantity: e.target.value })} aria-label="Quantity" />
                          {units.length > 1 ? (
                            <Select value={String(units.findIndex((u) => u.name === l.unit && u.factor === l.unit_factor))} onValueChange={(i) => setUnit(l, units[Number(i)])}>
                              <SelectTrigger className="h-8" aria-label="Unit"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {units.map((u, i) => <SelectItem key={`${u.name}${i}`} value={String(i)}>{u.name || "Unit"}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-sm text-muted-foreground">{l.unit || "—"}</span>
                          )}
                          <Input type="number" min="0" step="any" inputMode="decimal" className="h-8 text-right" value={l.unit_price} onChange={(e) => patchLine(l.key, { unit_price: e.target.value })} aria-label="Rate" />
                          <span className="text-right text-sm tabular-nums">{formatMoney(r2(num(l.quantity) * num(l.unit_price)), cur)}</span>
                          <Button variant="ghost" size="icon" className="size-8" onClick={() => setDraft((d) => (d ? { ...d, lines: d.lines.filter((x) => x.key !== l.key) } : d))} aria-label="Remove">
                            <X className="size-4" />
                          </Button>
                        </div>
                      );
                    })}
                    <div className="flex justify-between px-3 py-2 text-sm font-semibold">
                      <span>{draft.lines.length} item{draft.lines.length === 1 ? "" : "s"}</span>
                      <span className="tabular-nums">{formatMoney(draftTotal, cur)}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="do-vehicle">Vehicle no. (optional)</Label>
                  <Input id="do-vehicle" maxLength={40} value={draft.vehicle_number} onChange={(e) => patch({ vehicle_number: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="do-driver">Driver (optional)</Label>
                  <Input id="do-driver" maxLength={120} value={draft.driver_name} onChange={(e) => patch({ driver_name: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="do-driver-phone">Driver phone (optional)</Label>
                  <PhoneInput id="do-driver-phone" maxLength={40} value={draft.driver_phone} onChange={(e) => patch({ driver_phone: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="do-to">Deliver to (optional)</Label>
                <Input id="do-to" maxLength={500} value={draft.deliver_to} onChange={(e) => patch({ deliver_to: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="do-notes">Note (optional, printed)</Label>
                <Textarea id="do-notes" rows={2} maxLength={1000} value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
            <Button onClick={() => void save()} disabled={saving} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
              {saving && <Loader2 className="size-4 mr-1.5 animate-spin" />} Save &amp; open
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OrderSlipDialog slip={slip} shop={shop} onClose={() => setSlip(null)} />
      {confirmDialog}
    </div>
  );
}
