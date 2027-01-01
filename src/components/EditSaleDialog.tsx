import { billTaxRate, salesTax, taxRateOf } from "@/lib/sales-tax";
import { amountSetsQuantity, lineTotalOf, priceForAmount, qtyForAmount } from "@/lib/sell-by-amount";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { sentToThem } from "@/components/SharedKhata";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Search } from "lucide-react";
import { toast } from "sonner";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { useShop } from "@/contexts/ShopContext";
import { soldAs, formatUnitQty } from "@/lib/sale-units";
import { PieceFields } from "@/components/pos/PieceFields";
import { blankWholesale, clothKindFor, clothSettingsOf, draftOf, isCloth, metersOf, newClothLine, pieceColumns, soldByLength, type WholesaleDraft } from "@/lib/cloth";
import { commissionTerms, type CommissionTerms } from "@/lib/commission";
import { SalesmanPicker } from "@/components/SalesmanPicker";
import { CustomerPicker, type CustomerLite } from "@/components/CustomerPicker";
import { loadAccountOptions } from "@/components/AccountPicker";
import { VehicleFields, blankVehicle, vehicleDraftToInput, type VehicleDraft } from "@/components/VehicleFields";
import { isOil } from "@/lib/oil";
import { orderTypeLabel, tillOrderTypes } from "@/lib/order-types";
import { rpc } from "@/lib/apiClient";
import { DateInput } from "@/components/DateInput";

export interface EditableProduct {
  id: string;
  name: string;
  price: number;
  unit: string | null;
  units: { id: string; name: string; factor: number }[];
  is_service?: boolean;
  /** Cloth shops (lib/cloth). */
  suit_price?: number | null;
  suit_meters?: number | null;
  suit_pricing?: string | null;
  suit_percent?: number | null;
  category_id?: string | null;
  variants?: { id: string; name: string; price_override: number | null }[];
}

/**
 * One line as the counter reads it: quantity and price in whatever unit it was
 * billed in, not the base units the row is stored as. Held as strings while
 * they're being typed — a half-typed "1." is a normal state in a form.
 */
interface Line {
  key: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  quantity: string;
  unit_price: string;
  /** The unit billed in; null means the product's own. */
  unit_label: string | null;
  /** Base units per billed unit; 1 when it IS the base unit. */
  unit_factor: number;
  /** Normal base-unit price when it was sold at a discounted price (lib/discount) — carried through. */
  list_price?: number | null;
  imei1?: string | null;
  imei2?: string | null;
  /**
   * The line's stored total, carried so a bill sold by amount ("Rs 100 of
   * it") keeps its Rs 100 — lineTotalOf drops it once quantity or price is
   * changed enough that it no longer fits. See lib/sell-by-amount.
   */
  amount?: number;
  /**
   * Handed back inside the open bill before it was closed, in BASE units
   * (lib/bill-returns). Carried through untouched so a correction doesn't wipe
   * the Returned section off the slip; Qty above is the net figure.
   */
  returned_quantity?: number | null;
  /** Cloth sold by the metre: its taan and detail (lib/cloth). */
  piece?: WholesaleDraft;
}

export interface EditableSale {
  id: string;
  receipt_number: string | null;
  discount: number;
  /** The bill as it stands — its sales tax % is worked back out of these (lib/sales-tax). */
  subtotal: number;
  total: number;
  amount_paid: number;
  payment_method: string;
  customer_id: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  /** Set when the bill is made out to a patient (lab, clinic): they stay on it. */
  patient_name?: string | null;
  account_id?: string | null;
  /** The tenders as they stand, so a split bill opens showing its split. */
  payments?: Array<{ account_id: string | null; amount: number }>;
  notes?: string | null;
  /** When the bill was rung up (ISO). Lets a bill dated wrongly be moved to its real day. */
  created_at?: string | null;
  /** How it was served (lib/order-types). Undefined = the caller doesn't know, so it isn't offered. */
  order_type?: string | null;
  /** The salesman credited (a payroll employee). Undefined = the caller doesn't know, so it isn't offered. */
  salesman_id?: string | null;
  salesman_name?: string | null;
  /** The commission on the bill. Undefined = not known, so it isn't shown. */
  commission_type?: string | null;
  commission_rate?: number | null;
  items: Array<{
    product_id: string | null;
    variant_id: string | null;
    product_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    unit_label?: string | null;
    unit_factor?: number | null;
    list_price?: number | null;
    imei1?: string | null;
    imei2?: string | null;
    returned_quantity?: number | null;
    pieces?: number | null;
    detail?: string | null;
  }>;
}

interface Props {
  sale: EditableSale | null;
  products: EditableProduct[];
  onClose: () => void;
  onSaved: () => void;
  /** `owed`: what the customer would owe on it. Null = they changed their mind. */
  submit: (saleId: string, input: unknown, owed: number) => Promise<{ ok: boolean; error?: string; waiting?: boolean } | null>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** The Select can't hold null: "no order type" travels as this. */
const NO_TYPE = "__none";

const pad = (n: number) => String(n).padStart(2, "0");
/** The bill's day on this computer, as the date box holds it. */
const dayOf = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/**
 * Move a bill to another day but keep its time of day, so bills moved onto
 * the same day still read in the order they were rung up.
 */
const moveToDay = (iso: string, day: string) => {
  const d = new Date(iso);
  const [y, m, dd] = day.split("-").map(Number);
  d.setFullYear(y, m - 1, dd);
  return d.toISOString();
};

export function EditSaleDialog({ sale, products, onClose, onSaved, submit }: Props) {
  const { currentShop } = useShop();
  const formatMoney = useFormatMoney();
  const cur = currentShop?.currency ?? "USD";
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const shopTaxRate = Number(currentShop?.tax_rate ?? 0);
  // The account picker already says how the money moved, so the sale edit no
  // longer asks for a method as well — the sale's stored value rides along
  // unchanged rather than being reset to a guess.
  const [method, setMethod] = useState("cash");
  // Who the bill is for and where the money went — both editable, because a
  // mistyped order usually means the wrong one of these too.
  const [customer, setCustomer] = useState<CustomerLite | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  /**
   * The tenders, so a corrected bill can be settled across several accounts —
   * some cash, some wallet, the rest on the khata — the same as the till
   * allows. Seeded from what the sale already carries.
   */
  const [tenders, setTenders] = useState<{ key: string; account_id: string; amount: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; name: string; type: string }[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [day, setDay] = useState("");
  // The free oil change is why the car came in, so correcting the bill has to
  // be able to correct the visit recorded beside it.
  const oilShop = isOil(currentShop);
  // The shop's till order types, plus the bill's own if it has since been switched off.
  const typeChoices = [
    ...tillOrderTypes(currentShop),
    ...(sale?.order_type && !tillOrderTypes(currentShop).some((t) => t.key === sale.order_type)
      ? [{ key: sale.order_type, label: orderTypeLabel(currentShop, sale.order_type), enabled: false }]
      : []),
  ];
  const [orderType, setOrderType] = useState<string>(NO_TYPE);
  // Cloth shops: taan and detail on a wholesale line, suits on a retail bill.
  const clothShop = isCloth(currentShop);
  const clothSettings = clothSettingsOf(currentShop?.cloth_settings);
  const [salesmanId, setSalesmanId] = useState<string | null>(null);
  const [commissionOverride, setCommissionOverride] = useState<CommissionTerms | undefined>(undefined);
  const [oil, setOil] = useState<VehicleDraft>(blankVehicle);
  const [oilId, setOilId] = useState<string | null>(null);
  const [oilLoaded, setOilLoaded] = useState(false);

  useEffect(() => {
    if (!sale) return;
    setLines(
      sale.items.map((it, i) => {
        // Show what was rung up — 2 bottles, not the 8 litres it's stored as.
        const s = soldAs(it);
        return {
          key: `${i}`,
          product_id: it.product_id ?? "",
          variant_id: it.variant_id,
          product_name: it.product_name,
          quantity: formatUnitQty(s.quantity),
          unit_price: String(round2(s.unitPrice)),
          unit_label: it.unit_label ?? null,
          unit_factor: s.converted ? Number(it.unit_factor) : 1,
          list_price: it.list_price ?? null,
          imei1: it.imei1,
          imei2: it.imei2,
          amount: Number(it.line_total),
          returned_quantity: it.returned_quantity == null ? null : Number(it.returned_quantity),
          ...(it.pieces || it.detail || (clothShop && !s.converted && soldByLength(it.unit_label)) ? { piece: draftOf(it) } : {}),
        };
      }),
    );
    setDiscount(String(sale.discount ?? 0));
    setTaxRate(String(billTaxRate(sale, shopTaxRate)));
    setDay(dayOf(sale.created_at));
    setOrderType(sale.order_type ?? NO_TYPE);
    setSalesmanId(sale.salesman_id ?? null);
    setCommissionOverride(undefined);
    setMethod(sale.payment_method || "cash");
    setCustomer(
      sale.customer_id
        ? { id: sale.customer_id, name: sale.customer_name ?? "Customer", phone: sale.customer_phone ?? null }
        : null,
    );
    setAccountId(sale.account_id ?? null);
    setTenders(
      (sale.payments ?? []).length > 0
        ? (sale.payments ?? []).map((pmt, i) => ({
            key: `t${i}`,
            account_id: pmt.account_id ?? "",
            amount: String(pmt.amount ?? 0),
          }))
        : [{ key: "t0", account_id: sale.account_id ?? "", amount: String(sale.amount_paid ?? 0) }],
    );
    void loadAccountOptions().then(setAccounts);
    setSearch("");

    setOil(blankVehicle);
    setOilId(null);
    setOilLoaded(false);
    if (!oilShop) return;
    let live = true;
    void rpc<{
      id: string; vehicle_number: string; make: string | null; model_number: string | null;
      current_km: number | null; next_km: number | null; oil_changer: string | null;
      visitor_name: string | null; phone: string | null; notes: string | null;
    } | null>("oilChangeForSaleAction", sale.id)
      .then((rec) => {
        if (!live) return;
        if (rec) {
          setOilId(rec.id);
          setOil({
            vehicle_number: rec.vehicle_number ?? "",
            make: rec.make ?? "",
            model_number: rec.model_number ?? "",
            current_km: rec.current_km == null ? "" : String(rec.current_km),
            next_km: rec.next_km == null ? "" : String(rec.next_km),
            oil_changer: rec.oil_changer ?? "",
            visitor_name: rec.visitor_name ?? "",
            phone: rec.phone ?? "",
            notes: rec.notes ?? "",
          });
        }
        setOilLoaded(true);
      })
      .catch(() => { if (live) setOilLoaded(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rate is read once, when the bill opens
  }, [sale, oilShop]);

  const num = (s: string) => {
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  };

  const subtotal = useMemo(
    () => round2(lines.reduce((a, l) => a + lineTotalOf(num(l.unit_price), num(l.quantity), l.amount), 0)),
    [lines],
  );
  const discountValue = Math.min(round2(num(discount)), subtotal);
  const tax = salesTax(round2(subtotal - discountValue), taxRateOf(taxRate));
  const total = round2(subtotal - discountValue + tax);
  const showTax = shopTaxRate > 0 || (!!sale && billTaxRate(sale, shopTaxRate) > 0);
  // What was actually handed over, across however many accounts it took.
  const tendered = round2(tenders.reduce((a, t) => a + num(t.amount), 0));
  const owed = round2(Math.max(0, total - Math.min(tendered, total)));

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [products, search]);

  const addProduct = (p: EditableProduct) => {
    const kind = clothKindFor(currentShop, orderType, p);
    const cloth = kind ? newClothLine(kind, p, null, clothSettings) : null;
    setLines((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${prev.length}`,
        product_id: p.id,
        variant_id: null,
        product_name: p.name,
        quantity: "1",
        unit_price: String(p.price),
        unit_label: p.unit ?? null,
        unit_factor: 1,
        ...(cloth ? {
          quantity: cloth.quantity > 0 ? String(cloth.quantity) : "",
          unit_price: String(cloth.unit_price),
          unit_label: cloth.unit_label ?? p.unit ?? null,
          unit_factor: cloth.unit_factor,
          ...(kind === "wholesale" ? { piece: { ...blankWholesale } } : {}),
        } : {}),
      },
    ]);
    setSearch("");
  };

  const patch = (key: string, p: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...p } : l)));

  /**
   * The Amount box's in-flight text per line, so "10" on the way to "1000"
   * isn't rewritten as the rate it works out to. Dropped when the box is left.
   */
  const [amountDraft, setAmountDraft] = useState<Record<string, string>>({});

  /**
   * Typing the amount, as at the till: weighed or measured goods get their
   * quantity from it at the rate; counted goods keep the quantity and the
   * rate is worked out (lib/sell-by-amount).
   */
  const setLineAmount = (key: string, raw: string) => {
    setAmountDraft((d) => ({ ...d, [key]: raw }));
    const amount = parseFloat(raw);
    setLines((prev) => prev.map((l) => {
      if (l.key !== key) return l;
      const unit = l.unit_label || products.find((x) => x.id === l.product_id)?.unit;
      if (amountSetsQuantity(unit)) {
        const qty = qtyForAmount(amount, num(l.unit_price));
        return qty === null ? l : { ...l, quantity: String(qty), amount };
      }
      const price = priceForAmount(amount, num(l.quantity));
      return price === null ? l : { ...l, unit_price: String(price), amount };
    }));
  };

  /** Re-price a line when its unit changes, exactly as the till does. */
  const setLineUnit = (key: string, unitId: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const p = products.find((x) => x.id === l.product_id);
        const u = unitId === "__base" ? null : p?.units.find((x) => x.id === unitId);
        const factor = u ? u.factor : 1;
        const basePrice = num(l.unit_price) / l.unit_factor;
        return {
          ...l,
          unit_label: u ? u.name : (p?.unit ?? null),
          unit_factor: factor,
          unit_price: String(round2(basePrice * factor)),
        };
      }),
    );
  };

  const save = async () => {
    if (!sale) return;
    const usable = lines.filter((l) => l.product_id && (num(l.quantity) > 0 || (l.returned_quantity ?? 0) > 0));
    if (usable.length === 0) return toast.error("A bill needs at least one line.");
    const noMeters = lines.find((l) => l.piece && l.product_id && !usable.includes(l));
    if (noMeters) return toast.error(`Enter the metres of ${noMeters.product_name}, or remove it`);
    setBusy(true);
    try {
      const result = await submit(sale.id, {
        // Back to base units on the way out — the server, the stock ledger and
        // every report only ever deal in those.
        items: usable.map((l) => ({
          product_id: l.product_id,
          variant_id: l.variant_id,
          product_name: l.product_name,
          quantity: num(l.quantity) * l.unit_factor,
          unit_price: num(l.unit_price) / l.unit_factor,
          unit_label: l.unit_label,
          unit_factor: l.unit_factor > 1 ? l.unit_factor : null,
          // The server keeps it only while the line is still below it.
          ...(l.list_price != null ? { list_price: l.list_price } : {}),
          imei1: l.imei1 ?? null,
          imei2: l.imei2 ?? null,
          ...(l.returned_quantity ? { returned_quantity: l.returned_quantity } : {}),
          ...(l.amount != null ? { line_total: l.amount } : {}),
          ...pieceColumns({ cloth: l.piece ? "wholesale" : undefined, piece: l.piece }),
        })),
        discount: discountValue,
        tax_rate: taxRateOf(taxRate),
        amount_paid: Math.min(tendered, total),
        // The tenders win over account_id; the server writes one money row
        // per account so the books show where each part actually landed.
        payments: tenders
          .filter((t) => t.account_id && num(t.amount) > 0)
          .map((t) => ({ account_id: t.account_id, amount: round2(num(t.amount)) })),
        payment_method: method,
        customer_id: customer?.id ?? null,
        account_id: accountId,
        notes: sale.notes ?? null,
        // Sent only when the day was changed, so an edit never shifts a bill's time.
        ...(sale.created_at && day && day !== dayOf(sale.created_at)
          ? { created_at: moveToDay(sale.created_at, day) }
          : {}),
        // Sent only when changed — and never by a caller that didn't say what it was.
        ...(sale.order_type !== undefined && orderType !== (sale.order_type ?? NO_TYPE)
          ? { order_type: orderType === NO_TYPE ? null : orderType }
          : {}),
        ...(sale.salesman_id !== undefined && salesmanId !== (sale.salesman_id ?? null) ? { salesman_id: salesmanId } : {}),
        ...(salesmanId && commissionOverride ? { commission_override: commissionOverride } : {}),
      }, owed);
      if (!result) return;
      if (sentToThem(result)) { onSaved(); onClose(); return; }
      if (!result.ok) return toast.error(result.error ?? "Could not update this bill");

      // The visit is saved after the bill, so a rejected bill never leaves a
      // corrected oil change behind it. A failure here is reported but does
      // not undo the bill — the counter is told which half needs another go.
      if (oilShop && oil.vehicle_number.trim()) {
        const res = await rpc<{ ok: boolean; error?: string }>("saveOilChangeAction", {
          ...vehicleDraftToInput(oil),
          ...(oilId ? { id: oilId } : {}),
          sale_id: sale.id,
        });
        if (!res.ok) {
          toast.error(`Bill saved, but the oil change was not: ${res.error ?? "please try again"}`);
          onSaved();
          onClose();
          return;
        }
      }

      toast.success("Bill updated");
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit bill {sale?.receipt_number ?? ""}</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground">
          Stock, any investor holding and the customer&apos;s balance are all corrected to match
          the new lines. The receipt number stays; change the bill date below if it was wrong.
        </p>

        <div className="space-y-2">
          {lines.map((l) => {
            const p = products.find((x) => x.id === l.product_id);
            const alternates = p?.units ?? [];
            return (
              <div key={l.key} className="rounded-lg border p-2.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium">{l.product_name}</span>
                  <Button
                    size="icon" variant="ghost" className="size-7 shrink-0"
                    aria-label="Remove line"
                    onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Qty</Label>
                    <Input
                      type="number" step="0.01" min="0" inputMode="decimal" className="h-8"
                      value={l.quantity}
                      onChange={(e) => patch(l.key, { quantity: e.target.value, amount: undefined, ...(l.piece ? { piece: { ...l.piece, meters: e.target.value, meters_auto: false } } : {}) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Unit</Label>
                    {alternates.length > 0 ? (
                      <Select
                        value={
                          l.unit_factor > 1
                            ? (alternates.find((u) => u.name === l.unit_label)?.id ?? "__base")
                            : "__base"
                        }
                        onValueChange={(v) => setLineUnit(l.key, v)}
                      >
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__base">{p?.unit || "pcs"}</SelectItem>
                          {alternates.map((u) => (
                            <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="h-8 flex items-center text-xs text-muted-foreground">
                        {l.unit_label || p?.unit || "—"}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Rate</Label>
                    <Input
                      type="number" step="0.01" min="0" inputMode="decimal" className="h-8"
                      value={l.unit_price}
                      onChange={(e) => patch(l.key, { unit_price: e.target.value, amount: undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Amount</Label>
                    <Input
                      type="number" step="0.01" min="0" inputMode="decimal"
                      className="h-8 text-end font-semibold tabular-nums"
                      title="Type what the customer paid for this quantity — the rate is worked out"
                      aria-label={`Amount for ${l.product_name}`}
                      value={amountDraft[l.key] ?? String(lineTotalOf(num(l.unit_price), num(l.quantity), l.amount))}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setLineAmount(l.key, e.target.value)}
                      onBlur={() => setAmountDraft((d) => { const n = { ...d }; delete n[l.key]; return n; })}
                    />
                  </div>
                </div>
                {l.piece && (
                  <PieceFields value={l.piece} settings={clothSettings} name={l.product_name}
                    onChange={(piece) => patch(l.key, { piece, ...(piece.meters !== l.piece!.meters ? { quantity: metersOf(piece) > 0 ? String(metersOf(piece)) : "", amount: undefined } : {}) })} />
                )}
                {l.unit_factor > 1 && (
                  <p className="text-[11px] text-muted-foreground">
                    = {formatUnitQty(num(l.quantity) * l.unit_factor)} {p?.unit || "pcs"} off stock
                  </p>
                )}
                {(l.returned_quantity ?? 0) > 0 && (
                  <p className="text-[11px] text-amber-700">
                    {formatUnitQty((l.returned_quantity ?? 0) / l.unit_factor)} returned in this bill — Qty is what was kept.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Add a line</Label>
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              className="ps-9 h-9"
              placeholder="Search products…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {matches.length > 0 && (
            <div className="rounded-lg border divide-y max-h-48 overflow-y-auto">
              {matches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduct(p)}
                  className="w-full text-start px-3 py-2 hover:bg-muted/50 flex items-center justify-between gap-2"
                >
                  <span className="text-sm">{p.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1">
                    {formatMoney(p.price, cur)} <Plus className="size-3" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <div className="space-y-1">
            <Label className="text-xs">Discount</Label>
            <Input
              type="number" step="0.01" min="0" inputMode="decimal" className="h-9"
              value={discount} onChange={(e) => setDiscount(e.target.value)}
            />
          </div>
          {showTax && (
            <div className="space-y-1">
              <Label className="text-xs">Sales tax (%)</Label>
              <Input
                type="number" step="0.01" min="0" max="100" inputMode="decimal" className="h-9"
                value={taxRate} onChange={(e) => setTaxRate(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">{sale?.patient_name ? "Patient" : "Customer"}</Label>
            {sale?.patient_name
              ? <p className="flex h-9 items-center text-sm font-medium">{sale.patient_name}</p>
              : <CustomerPicker value={customer} onChange={setCustomer} />}
          </div>
          {sale?.created_at && (
            <div className="space-y-1">
              <Label className="text-xs">Bill date</Label>
              <DateInput className="h-9" value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
          )}
          {sale && sale.order_type !== undefined && typeChoices.length > 0 && (
            <div className="space-y-1">
              <Label className="text-xs">{clothShop ? "Till" : "Order type"}</Label>
              <Select value={orderType} onValueChange={setOrderType}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_TYPE}>None — a counter sale</SelectItem>
                  {typeChoices.map((t) => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {sale && sale.salesman_id !== undefined && currentShop?.salesmen_enabled && (
            <SalesmanPicker
              value={salesmanId}
              onChange={(id) => { setSalesmanId(id); setCommissionOverride(undefined); }}
              commission={sale.commission_type === undefined ? undefined : {
                base: round2(subtotal - discountValue),
                currency: cur,
                value: commissionOverride,
                onChange: setCommissionOverride,
                // The salesman already on the bill keeps the bill's terms, not today's.
                saved: salesmanId === (sale.salesman_id ?? null) ? commissionTerms(sale.commission_type, sale.commission_rate) : null,
              }}
              current={sale.salesman_id ? { id: sale.salesman_id, name: sale.salesman_name ?? "Salesman" } : null}
              triggerClassName="h-9"
              labelClassName="text-xs"
            />
          )}
        </div>

        {/* Settled the same way the till settles a sale: as many accounts as
            it took, and whatever is left over stays on the customer's khata.
            Without this the only way to record a split was to void the bill
            and ring it again, which loses its order number. */}
        <div className="space-y-2">
          <Label className="text-xs">Paid into</Label>
          {tenders.map((t, idx) => (
            <div key={t.key} className="flex items-center gap-2">
              <Select
                value={t.account_id}
                onValueChange={(v) =>
                  setTenders((prev) => prev.map((x) => (x.key === t.key ? { ...x, account_id: v } : x)))
                }
              >
                <SelectTrigger className="flex-1 h-9"><SelectValue placeholder="Account" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.type === "cash" ? "💵" : a.type === "wallet" ? "📱" : "🏦"} {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number" step="0.01" min="0" inputMode="decimal"
                className="w-28 h-9 tabular-nums"
                value={t.amount}
                onChange={(e) =>
                  setTenders((prev) => prev.map((x) => (x.key === t.key ? { ...x, amount: e.target.value } : x)))
                }
                // ⚠️ Capped on BLUR, never while typing: clamping each
                // keystroke means a figure whose first digit is over the cap
                // can never be typed at all. A correction has no change to
                // give, so nothing may exceed what is still owed on the bill.
                onBlur={() => {
                  const others = round2(
                    tenders.filter((x) => x.key !== t.key).reduce((a, x) => a + num(x.amount), 0),
                  );
                  const room = round2(Math.max(0, total - others));
                  if (num(t.amount) > room) {
                    setTenders((prev) =>
                      prev.map((x) => (x.key === t.key ? { ...x, amount: String(room) } : x)),
                    );
                    toast.info(`Capped at ${formatMoney(room, cur)} — the bill comes to ${formatMoney(total, cur)}.`);
                  }
                }}
              />
              {tenders.length > 1 ? (
                <Button aria-label="Remove payment"
                  size="icon" variant="ghost" className="size-8 shrink-0"
                  onClick={() => setTenders((prev) => prev.filter((x) => x.key !== t.key))}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              ) : (
                idx === 0 && <span className="w-8 shrink-0" />
              )}
            </div>
          ))}
          {accounts.length > 1 && (
            <Button
              variant="outline" size="sm" className="w-full"
              onClick={() =>
                setTenders((prev) => [
                  ...prev,
                  { key: `t${Date.now()}`, account_id: "", amount: "" },
                ])
              }
            >
              <Plus className="size-3.5 me-1" /> Split across another account
            </Button>
          )}
        </div>


        {oilShop && oilLoaded && (
          <div className="rounded-lg border p-3 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-xs font-semibold">Oil change</Label>
              {!oilId && (
                <span className="text-[11px] text-muted-foreground">
                  No visit recorded against this bill — fill the plate in to add one.
                </span>
              )}
            </div>
            <VehicleFields value={oil} onChange={setOil} compact />
          </div>
        )}

        <div className="rounded-lg border p-3 space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="tabular-nums">{formatMoney(subtotal, cur)}</span></div>
          {discountValue > 0 && (
            <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="tabular-nums">−{formatMoney(discountValue, cur)}</span></div>
          )}
          {tax > 0 && (
            <div className="flex justify-between"><span className="text-muted-foreground">Tax ({taxRateOf(taxRate)}%)</span><span className="tabular-nums">{formatMoney(tax, cur)}</span></div>
          )}
          <div className="flex justify-between font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(total, cur)}</span></div>
          {owed > 0 && (
            <div className="flex justify-between text-warning">
              <span>Balance owed</span><span className="tabular-nums">{formatMoney(owed, cur)}</span>
            </div>
          )}
        </div>

        {owed > 0 && !sale?.customer_id && !sale?.patient_name && (
          <p className="text-xs text-destructive">
            This bill would be left part-unpaid, so it needs a customer to record the balance
            against. Set one on the sale first, or mark it fully paid.
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || lines.length === 0}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
