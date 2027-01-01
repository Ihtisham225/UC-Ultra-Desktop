import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchSelect } from "@/components/SearchSelect";
import { DateInput } from "@/components/DateInput";
import { formatMoney, formatQty } from "@/lib/format";
import { fmtDate, type DateFormatId } from "@/lib/date-format";
import { dischargeMoney, testLineTotal } from "@/lib/discharge";
import type { StayDto } from "@/lib/admissions";
import type { DischargeDto, DischargeFormData, SaveDischargeInput } from "@/lib/discharges";

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const todayISO = () => new Date().toISOString().slice(0, 10);
const num = (v: string) => (v === "" ? 0 : Number.parseFloat(v) || 0);

/**
 * A money box. ⚠️ Declared OUT HERE, not inside the dialog: a component
 * created during render is a new type every render, so React throws the input
 * away and puts a fresh one in its place — and the cursor leaves the field
 * halfway through typing a number.
 */
function MoneyInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      step="0.01"
      className="h-9 tabular-nums"
      value={value === 0 ? "" : value}
      placeholder="0.00"
      onChange={(e) => onChange(num(e.target.value))}
    />
  );
}

interface ProcRow {
  uid: string;
  procedure_id: string;
  cost: number;
  /** The products this procedure brings with it — consumed, never billed. */
  products: { uid: string; product_id: string; purchase_item_id: string; quantity: number; variant_id?: string | null; unit_cost?: number }[];
}
interface ItemRow {
  uid: string;
  product_id: string;
  purchase_item_id: string;
  quantity: number;
  unit_price: number;
  /** From a recorded stay: known even when no batch is behind it. */
  variant_id?: string | null;
  unit_cost?: number;
}
interface TestRow {
  uid: string;
  product_id: string;
  basic_fee: number;
  doctor_fee: number;
  contrast_applied: boolean;
  contrast_fee: number;
  result_fee: number;
  notes: string;
}
interface StaffRow {
  uid: string;
  staff_id: string;
  charges: number;
}

/**
 * The case sheet's entry form.
 *
 * ⚠️ Nothing here is a bill. The procedure fee is what the case earns and every
 * other figure on this form comes OUT of it, which is why the panel at the
 * bottom reads "net kept" and can go negative. See `src/lib/discharge.ts`.
 */
export function DischargeFormDialog({
  open,
  onOpenChange,
  data,
  editing,
  stay = null,
  currency,
  dateFormat,
  onSave,
  busy,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  data: DischargeFormData | null;
  editing: DischargeDto | null;
  /** The stay being closed: a new case sheet starts from its patient and what it used. */
  stay?: StayDto | null;
  currency: string;
  dateFormat?: DateFormatId;
  onSave: (input: SaveDischargeInput) => Promise<boolean>;
  busy: boolean;
}) {
  const [patientId, setPatientId] = useState("");
  const [dischargedAt, setDischargedAt] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState("Paid");
  const [notes, setNotes] = useState("");
  const [procs, setProcs] = useState<ProcRow[]>([]);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [staffLines, setStaffLines] = useState<StaffRow[]>([]);
  const [doctorCharges, setDoctorCharges] = useState(0);
  const [hospitalCharges, setHospitalCharges] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);

  // Memoised so the maps below don't rebuild on every keystroke.
  const lots = useMemo(() => data?.lots ?? [], [data]);
  const products = useMemo(() => data?.products ?? [], [data]);
  const procedures = data?.procedures ?? [];
  const lotById = useMemo(() => new Map(lots.map((l) => [l.id, l])), [lots]);
  const productName = useMemo(() => new Map([
    ...(stay?.items ?? editing?.items ?? []).map((i) => [i.product_id, i.product_name] as [string, string]),
    ...products.map((p) => [p.id, p.name] as [string, string]),
  ]), [products, stay, editing]);
  // A stay can use stock from before batches were kept; any other line names its batch.
  const mayBeLoose = !!stay || !!editing?.admission_id;

  /**
   * What a lot can still give this case. When editing, the quantities this very
   * discharge already holds are added back — otherwise its own lines would read
   * as somebody else's stock and the form would refuse an edit that changes
   * nothing.
   */
  const heldByThisCase = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of editing?.items ?? stay?.items ?? []) {
      if (!i.purchase_item_id) continue;
      m.set(i.purchase_item_id, (m.get(i.purchase_item_id) ?? 0) + i.quantity);
    }
    return m;
  }, [editing, stay]);
  const availableOf = (lotId: string) =>
    (lotById.get(lotId)?.remaining_qty ?? 0) + (heldByThisCase.get(lotId) ?? 0);

  const lotsFor = (productId: string) =>
    lots.filter((l) => l.product_id === productId && availableOf(l.id) > 0);
  const firstLotFor = (productId: string) => lotsFor(productId)[0]?.id ?? "";

  // Fill the form from the case being edited, or empty it for a new one.
  useEffect(() => {
    if (!open) return;
    if (!editing) {
      setPatientId(stay?.patient.id ?? "");
      setDischargedAt(todayISO());
      setPaymentMethod("Paid");
      setNotes("");
      setProcs([]);
      setItems((stay?.items ?? []).map((i) => ({
        uid: uid(), product_id: i.product_id, purchase_item_id: i.purchase_item_id ?? "", quantity: i.quantity,
        unit_price: i.unit_price, variant_id: i.variant_id, unit_cost: i.unit_cost,
      })));
      setTests([]);
      setStaffLines([]);
      setDoctorCharges(0);
      setHospitalCharges(0);
      setOtherCharges(0);
      return;
    }
    setPatientId(editing.patient_id);
    setDischargedAt(editing.discharged_at.slice(0, 10));
    setPaymentMethod(editing.payment_method || "Paid");
    setNotes(editing.notes ?? "");
    setDoctorCharges(editing.doctor_charges);
    setHospitalCharges(editing.hospital_charges);
    setOtherCharges(editing.other_charges);
    setStaffLines(editing.staff.map((s) => ({ uid: uid(), staff_id: s.staff_id ?? "", charges: s.charges })));
    setTests(
      editing.diagnoses.map((t) => ({
        uid: uid(),
        product_id: t.product_id,
        basic_fee: t.basic_fee,
        doctor_fee: t.doctor_fee,
        contrast_applied: t.contrast_applied,
        contrast_fee: t.contrast_fee,
        result_fee: t.result_fee,
        notes: t.notes ?? "",
      })),
    );
    // Procedures first, then hand each one back the lines that were bundled
    // with it; anything left over is an added product.
    const procRows: ProcRow[] = editing.procedures.map((p) => ({
      uid: uid(),
      procedure_id: p.procedure_id ?? "",
      cost: p.cost,
      products: [],
    }));
    const extras: ItemRow[] = [];
    for (const i of editing.items) {
      const line = {
        uid: uid(),
        product_id: i.product_id,
        purchase_item_id: i.purchase_item_id ?? "",
        quantity: i.quantity,
        unit_price: i.unit_price,
        variant_id: i.variant_id,
        unit_cost: i.unit_cost,
      };
      const owner = i.source_procedure_id
        ? procRows.find((pr) => pr.procedure_id === i.source_procedure_id)
        : null;
      if (owner) owner.products.push(line);
      else extras.push(line);
    }
    setProcs(procRows);
    setItems(extras);
  }, [open, editing, stay]);

  // ---- procedures -------------------------------------------------------
  const addProcedure = (procedureId: string | null) => {
    if (!procedureId) return;
    const proc = procedures.find((p) => p.id === procedureId);
    if (!proc) return;
    setProcs((prev) => [
      ...prev,
      {
        uid: uid(),
        procedure_id: procedureId,
        cost: proc.cost,
        // The products the procedure brings, each on its soonest-expiring lot.
        products: proc.products.map((pp) => ({
          uid: uid(),
          product_id: pp.product_id,
          purchase_item_id: firstLotFor(pp.product_id),
          quantity: pp.quantity || 1,
        })),
      },
    ]);
  };
  const patchProc = (key: string, patch: Partial<ProcRow>) =>
    setProcs((prev) => prev.map((p) => (p.uid === key ? { ...p, ...patch } : p)));
  const patchProcProduct = (procKey: string, lineKey: string, patch: Partial<ProcRow["products"][number]>) =>
    setProcs((prev) =>
      prev.map((p) =>
        p.uid === procKey
          ? { ...p, products: p.products.map((l) => (l.uid === lineKey ? { ...l, ...patch } : l)) }
          : p,
      ),
    );

  // ---- added products ---------------------------------------------------
  const addItem = () =>
    setItems((prev) => [...prev, { uid: uid(), product_id: "", purchase_item_id: "", quantity: 1, unit_price: 0 }]);
  const patchItem = (key: string, patch: Partial<ItemRow>) =>
    setItems((prev) => prev.map((i) => (i.uid === key ? { ...i, ...patch } : i)));
  const pickProduct = (key: string, productId: string | null) => {
    if (!productId) return patchItem(key, { product_id: "", purchase_item_id: "", variant_id: null, unit_cost: 0 });
    const lotId = firstLotFor(productId);
    const lot = lotId ? lotById.get(lotId) : null;
    patchItem(key, {
      product_id: productId,
      purchase_item_id: lotId,
      variant_id: null,
      unit_cost: 0,
      unit_price: lot?.selling_price ?? products.find((p) => p.id === productId)?.price ?? 0,
    });
  };
  const pickLot = (key: string, lotId: string) => {
    const lot = lotById.get(lotId);
    patchItem(key, { purchase_item_id: lotId, ...(lot?.selling_price != null ? { unit_price: lot.selling_price } : {}) });
  };

  // ---- tests ------------------------------------------------------------
  const addTest = (productId: string | null) => {
    if (!productId) return;
    const t = data?.tests.find((x) => x.id === productId);
    if (!t) return;
    setTests((prev) => [
      ...prev,
      {
        uid: uid(),
        product_id: productId,
        basic_fee: t.basic_fee,
        doctor_fee: t.doctor_fee,
        contrast_applied: false,
        contrast_fee: t.contrast_fee,
        result_fee: t.result_fee,
        notes: "",
      },
    ]);
  };
  const patchTest = (key: string, patch: Partial<TestRow>) =>
    setTests((prev) => prev.map((t) => (t.uid === key ? { ...t, ...patch } : t)));

  // ---- the money, the same calculation the server will redo --------------
  const allLines = useMemo(
    () => [
      ...procs.flatMap((p) =>
        p.products.map((l) => ({
          quantity: l.quantity,
          unit_price: 0,
          unit_cost: lotById.get(l.purchase_item_id)?.unit_cost ?? l.unit_cost ?? 0,
          source_procedure_id: p.procedure_id || p.uid,
        })),
      ),
      ...items.map((i) => ({
        quantity: i.quantity,
        unit_price: i.unit_price,
        unit_cost: lotById.get(i.purchase_item_id)?.unit_cost ?? i.unit_cost ?? 0,
        source_procedure_id: null,
      })),
    ],
    [procs, items, lotById],
  );
  const staffCharges = staffLines.reduce((s, l) => s + l.charges, 0);
  const money = dischargeMoney({
    procedures: procs.reduce((s, p) => s + p.cost, 0),
    tests: tests.reduce((s, t) => s + testLineTotal(t), 0),
    includedProductsCost: allLines
      .filter((l) => l.source_procedure_id)
      .reduce((s, l) => s + l.unit_cost * l.quantity, 0),
    additionalProductsCost: allLines
      .filter((l) => !l.source_procedure_id)
      .reduce((s, l) => s + l.unit_cost * l.quantity, 0),
    doctorCharges,
    hospitalCharges,
    staffCharges,
    otherCharges,
  });

  const save = async () => {
    if (!patientId) return toast.error("Pick the patient this case belongs to.");
    const lines = [
      ...procs.flatMap((p) =>
        p.products
          .filter((l) => l.product_id && l.quantity > 0)
          .map((l) => ({
            product_id: l.product_id,
            purchase_item_id: l.purchase_item_id || null,
            variant_id: l.variant_id ?? null,
            quantity: l.quantity,
            unit_price: 0,
            source_procedure_id: p.procedure_id || null,
          })),
      ),
      ...items
        .filter((i) => i.product_id && i.quantity > 0)
        .map((i) => ({
          product_id: i.product_id,
          purchase_item_id: i.purchase_item_id || null,
          variant_id: i.variant_id ?? null,
          quantity: i.quantity,
          unit_price: i.unit_price,
          source_procedure_id: null,
        })),
    ];
    for (const l of lines) {
      if (!l.purchase_item_id && !mayBeLoose) {
        return toast.error(`${productName.get(l.product_id) ?? "A product"} has no batch with stock left.`);
      }
    }
    const ok = await onSave({
      id: editing?.id ?? null,
      admission_id: editing ? null : stay?.id ?? null,
      patient_id: patientId,
      notes: notes.trim() || null,
      payment_method: paymentMethod,
      discharged_at: `${dischargedAt}T00:00:00.000Z`,
      doctor_charges: doctorCharges,
      hospital_charges: hospitalCharges,
      other_charges: otherCharges,
      items: lines,
      procedures: procs.map((p) => ({ procedure_id: p.procedure_id || null, cost: p.cost })),
      staff: staffLines
        .filter((s) => s.staff_id || s.charges > 0)
        .map((s) => ({
          staff_id: s.staff_id || null,
          staff_name: data?.staff.find((x) => x.id === s.staff_id)?.name ?? "Staff",
          charges: s.charges,
        })),
      diagnoses: tests.map((t) => ({
        product_id: t.product_id,
        basic_fee: t.basic_fee,
        doctor_fee: t.doctor_fee,
        contrast_applied: t.contrast_applied,
        contrast_fee: t.contrast_fee,
        result_fee: t.result_fee,
        notes: t.notes.trim() || null,
      })),
    });
    if (ok) onOpenChange(false);
  };

  const lotLabel = (lotId: string) => {
    const l = lotById.get(lotId);
    if (!l) return "Batch";
    const bits = [l.batch_no || "no batch"];
    if (l.expiry_date) bits.push(`exp ${fmtDate(l.expiry_date, dateFormat)}`);
    bits.push(`${formatQty(availableOf(l.id))} left`);
    return bits.join(" · ");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit case ${editing.number ?? ""}`.trim() : stay ? `Discharge ${stay.patient.name}` : "New discharge"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* ---- who and when ---- */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Patient</Label>
              <SearchSelect
                value={patientId || null}
                disabled={mayBeLoose}
                onChange={(v) => setPatientId(v ?? "")}
                options={[
                  // The list holds the newest patients; the one being discharged may be older.
                  ...(stay && !data?.patients.some((p) => p.id === stay.patient.id) ? [{ id: stay.patient.id, label: stay.patient.name }] : []),
                  ...(data?.patients ?? []).map((p) => ({ id: p.id, label: p.mr_no ? `${p.name} · ${p.mr_no}` : p.name })),
                ]}
                noneLabel="Pick a patient"
                searchPlaceholder="Name, MR number…"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Discharged on</Label>
              <DateInput value={dischargedAt} onChange={(e) => setDischargedAt(e.target.value)} />
            </div>
          </div>

          {/* ---- procedures ---- */}
          <Card className="p-4 space-y-3 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">Procedures</h3>
                <p className="text-xs text-muted-foreground">What the case earned. Everything below comes out of it.</p>
              </div>
              <div className="w-64">
                <SearchSelect
                  value={null}
                  onChange={addProcedure}
                  options={procedures.map((p) => ({ id: p.id, label: p.name }))}
                  noneLabel="Add a procedure…"
                  searchPlaceholder="Procedure"
                />
              </div>
            </div>
            {procs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No procedure on this case yet.</p>
            ) : (
              procs.map((p) => (
                <div key={p.uid} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium flex-1 min-w-0 truncate">
                      {procedures.find((x) => x.id === p.procedure_id)?.name ?? "Procedure"}
                    </span>
                    <div className="w-36">
                      <MoneyInput value={p.cost} onChange={(n) => patchProc(p.uid, { cost: n })} />
                    </div>
                    <Button aria-label="Remove procedure" variant="ghost" size="icon" onClick={() => setProcs((prev) => prev.filter((x) => x.uid !== p.uid))}>
                      <X className="size-4" />
                    </Button>
                  </div>
                  {p.products.length > 0 && (
                    <div className="space-y-2 pt-1 border-t">
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                        Included — consumed, never billed
                      </p>
                      {p.products.map((l) => (
                        <div key={l.uid} className="grid grid-cols-[1fr_1fr_6rem_2.25rem] gap-2 items-center">
                          <span className="text-sm truncate">{productName.get(l.product_id) ?? "Item"}</span>
                          <Select value={l.purchase_item_id} onValueChange={(v) => patchProcProduct(p.uid, l.uid, { purchase_item_id: v })}>
                            <SelectTrigger className="h-9"><SelectValue placeholder={mayBeLoose ? "No batch" : "Batch"} /></SelectTrigger>
                            <SelectContent>
                              {lotsFor(l.product_id).map((lot) => (
                                <SelectItem key={lot.id} value={lot.id}>{lotLabel(lot.id)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Input
                            type="number" inputMode="decimal" step="any" className="h-9 tabular-nums"
                            value={l.quantity}
                            onChange={(e) => patchProcProduct(p.uid, l.uid, { quantity: num(e.target.value) })}
                          />
                          <Button aria-label="Remove item"
                            variant="ghost" size="icon"
                            onClick={() => patchProc(p.uid, { products: p.products.filter((x) => x.uid !== l.uid) })}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </Card>

          {/* ---- products added on top ---- */}
          <Card className="p-4 space-y-3 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">Products added on top</h3>
                <p className="text-xs text-muted-foreground">Their cost comes off the total; the billed value is for the record.</p>
              </div>
              <Button variant="outline" size="sm" onClick={addItem}><Plus className="size-4 me-1" /> Add</Button>
            </div>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing added.</p>
            ) : (
              items.map((i) => (
                <div key={i.uid} className="grid sm:grid-cols-[1.4fr_1.4fr_5rem_6rem_2.25rem] gap-2 items-center">
                  <SearchSelect
                    value={i.product_id || null}
                    onChange={(v) => pickProduct(i.uid, v)}
                    options={[
                      ...(i.product_id && !products.some((p) => p.id === i.product_id) ? [{ id: i.product_id, label: productName.get(i.product_id) ?? "Item" }] : []),
                      ...products.map((p) => ({ id: p.id, label: p.name })),
                    ]}
                    noneLabel="Pick a product"
                    searchPlaceholder="Product"
                  />
                  <Select value={i.purchase_item_id} onValueChange={(v) => pickLot(i.uid, v)} disabled={!i.product_id}>
                    <SelectTrigger className="h-9"><SelectValue placeholder={mayBeLoose ? "No batch" : "Batch"} /></SelectTrigger>
                    <SelectContent>
                      {lotsFor(i.product_id).map((lot) => (
                        <SelectItem key={lot.id} value={lot.id}>{lotLabel(lot.id)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number" inputMode="decimal" step="any" className="h-9 tabular-nums"
                    value={i.quantity} onChange={(e) => patchItem(i.uid, { quantity: num(e.target.value) })}
                  />
                  <MoneyInput value={i.unit_price} onChange={(n) => patchItem(i.uid, { unit_price: n })} />
                  <Button aria-label="Remove item" variant="ghost" size="icon" onClick={() => setItems((prev) => prev.filter((x) => x.uid !== i.uid))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </Card>

          {/* ---- tests ---- */}
          <Card className="p-4 space-y-3 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">Tests</h3>
                <p className="text-xs text-muted-foreground">Each test&apos;s fees, as set on the product.</p>
              </div>
              <div className="w-64">
                <SearchSelect
                  value={null}
                  onChange={addTest}
                  options={(data?.tests ?? []).map((t) => ({
                    id: t.id,
                    label: t.category_name ? `${t.name} · ${t.category_name}` : t.name,
                  }))}
                  noneLabel="Add a test…"
                  searchPlaceholder="Test"
                />
              </div>
            </div>
            {tests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tests on this case.</p>
            ) : (
              tests.map((t) => (
                <div key={t.uid} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium flex-1 min-w-0 truncate">
                      {data?.tests.find((x) => x.id === t.product_id)?.name ?? "Test"}
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{formatMoney(testLineTotal(t), currency)}</span>
                    <Button aria-label="Remove test" variant="ghost" size="icon" onClick={() => setTests((prev) => prev.filter((x) => x.uid !== t.uid))}>
                      <X className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Basic</Label>
                      <MoneyInput value={t.basic_fee} onChange={(n) => patchTest(t.uid, { basic_fee: n })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Doctor</Label>
                      <MoneyInput value={t.doctor_fee} onChange={(n) => patchTest(t.uid, { doctor_fee: n })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Result</Label>
                      <MoneyInput value={t.result_fee} onChange={(n) => patchTest(t.uid, { result_fee: n })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Contrast</Label>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={t.contrast_applied}
                          onCheckedChange={(v) => patchTest(t.uid, { contrast_applied: v })}
                        />
                        <MoneyInput value={t.contrast_fee} onChange={(n) => patchTest(t.uid, { contrast_fee: n })} />
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </Card>

          {/* ---- charges ---- */}
          <Card className="p-4 space-y-3 shadow-card">
            <div>
              <h3 className="font-semibold">Charges paid out</h3>
              <p className="text-xs text-muted-foreground">What the hospital paid from this case&apos;s fee.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Doctor</Label>
                <MoneyInput value={doctorCharges} onChange={setDoctorCharges} />
              </div>
              <div className="space-y-1.5">
                <Label>Hospital</Label>
                <MoneyInput value={hospitalCharges} onChange={setHospitalCharges} />
              </div>
              <div className="space-y-1.5">
                <Label>Other</Label>
                <MoneyInput value={otherCharges} onChange={setOtherCharges} />
              </div>
            </div>
            <div className="space-y-2 pt-2 border-t">
              <div className="flex items-center justify-between">
                <Label>Staff</Label>
                <Button
                  variant="outline" size="sm"
                  onClick={() => setStaffLines((prev) => [...prev, { uid: uid(), staff_id: "", charges: 0 }])}
                >
                  <Plus className="size-4 me-1" /> Add staff
                </Button>
              </div>
              {staffLines.map((s) => (
                <div key={s.uid} className="grid grid-cols-[1fr_8rem_2.25rem] gap-2 items-center">
                  <SearchSelect
                    value={s.staff_id || null}
                    onChange={(v) => setStaffLines((prev) => prev.map((x) => (x.uid === s.uid ? { ...x, staff_id: v ?? "" } : x)))}
                    options={(data?.staff ?? []).map((m) => ({ id: m.id, label: m.name }))}
                    noneLabel="Pick a staff member"
                    searchPlaceholder="Staff"
                  />
                  <MoneyInput
                    value={s.charges}
                    onChange={(n) => setStaffLines((prev) => prev.map((x) => (x.uid === s.uid ? { ...x, charges: n } : x)))}
                  />
                  <Button aria-label="Remove staff charge" variant="ghost" size="icon" onClick={() => setStaffLines((prev) => prev.filter((x) => x.uid !== s.uid))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          {/* ---- notes + marker ---- */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Marked as</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Credit">Credit</SelectItem>
                  <SelectItem value="Free">Free</SelectItem>
                  <SelectItem value="Panel">Panel</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
            </div>
          </div>

          {/* ---- the money ---- */}
          <Card className="p-4 shadow-card bg-muted/30">
            <div className="max-w-sm ms-auto space-y-1 text-sm tabular-nums">
              <div className="flex justify-between font-semibold">
                <span>Procedures earned</span><span>{formatMoney(money.procedures, currency)}</span>
              </div>
              {money.includedProductsCost > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Included products</span><span>− {formatMoney(money.includedProductsCost, currency)}</span>
                </div>
              )}
              {money.additionalProductsCost > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Additional products</span><span>− {formatMoney(money.additionalProductsCost, currency)}</span>
                </div>
              )}
              {money.tests > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Tests</span><span>− {formatMoney(money.tests, currency)}</span>
                </div>
              )}
              {money.charges > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Charges</span><span>− {formatMoney(money.charges, currency)}</span>
                </div>
              )}
              <div className={`flex justify-between border-t pt-2 mt-1 text-base font-bold ${money.isLoss ? "text-destructive" : ""}`}>
                <span>{money.isLoss ? "Net loss" : "Net kept"}</span>
                <span>{formatMoney(money.total, currency)}</span>
              </div>
            </div>
          </Card>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Record discharge"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
