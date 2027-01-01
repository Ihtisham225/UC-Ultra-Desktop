import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, MoreHorizontal, Pencil, Plus, Printer, Stethoscope, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DateInput } from "@/components/DateInput";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/Pagination";
import { formatMoney, formatQty } from "@/lib/format";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { dateFormatOf } from "@/lib/date-format";
import { additionalLines, billedItemsTotal, includedLines, testLineTotal } from "@/lib/discharge";
import { buildCaseSheetHtml, caseSheetMoney } from "@/lib/discharge-sheet";
import { printNotesOf } from "@/lib/print-notes";
import type {
  DischargeDto,
  DischargeFormData,
  DischargesApi,
  SaveDischargeInput,
} from "@/lib/discharges";
import { DischargeFormDialog } from "@/components/DischargeFormDialog";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/**
 * The hospital's case sheets.
 *
 * ⚠️ A discharge bills nobody — the figure on every row is what the hospital
 * KEPT on the case, and it can be negative. See `src/lib/discharge.ts`.
 *
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `api`.
 */
export function DischargesScreen({ api }: { api: DischargesApi }) {
  const { currentShop } = useShop();
  const currency = currentShop?.currency ?? "PKR";
  const dateFormat = dateFormatOf(currentShop?.date_format);

  const [rows, setRows] = useState<DischargeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [data, setData] = useState<DischargeFormData | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DischargeDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<DischargeDto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DischargeDto | null>(null);

  const run = useRef(0);
  const load = useCallback(async () => {
    const mine = ++run.current;
    setLoading(true);
    try {
      const res = await api.list(1, 200, { q: q || null, from: from || null, to: to || null });
      // A slower, older search must not replace a newer one.
      if (mine !== run.current) return;
      setRows(res.rows);
    } catch (e) {
      if (mine !== run.current) return;
      toast.error(e instanceof Error ? e.message : "Could not load the discharges");
    }
    setLoading(false);
  }, [q, from, to]);

  // Waits for a pause in the typing before asking the server.
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);

  /** The form's lists, fetched once and refreshed after each save (stock moves). */
  const loadFormData = useCallback(async (dischargeId?: string) => {
    try {
      setData(await api.formData(dischargeId ? { discharge_id: dischargeId } : undefined));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the form");
    }
  }, []);

  const openNew = async () => {
    setEditing(null);
    await loadFormData();
    setFormOpen(true);
  };
  const openEdit = async (d: DischargeDto) => {
    setEditing(d);
    await loadFormData(d.id);
    setFormOpen(true);
  };

  const save = async (input: SaveDischargeInput) => {
    setBusy(true);
    const res = await api.save(input);
    setBusy(false);
    if (!res.ok) {
      toast.error(failure(res));
      return false;
    }
    toast.success(input.id ? "Discharge updated" : `Discharge ${res.number ?? ""} recorded`.trim());
    await load();
    // The lots moved, so the form's stock figures are stale.
    await loadFormData();
    return true;
  };

  const remove = async () => {
    if (!confirmDelete) return;
    const res = await api.remove(confirmDelete.id);
    setConfirmDelete(null);
    if (!res.ok) return toast.error(failure(res));
    toast.success("Discharge deleted and its stock put back");
    await load();
  };

  const print = async (d: DischargeDto) => {
    if (!currentShop) return;
    const html = buildCaseSheetHtml({
      shop: {
        name: currentShop.name,
        phone: currentShop.phone,
        address: currentShop.address,
        print_note: printNotesOf(currentShop.print_notes).discharge,
      },
      currency,
      dateFormat,
      sheet: {
        number: d.number,
        discharged_at: d.discharged_at,
        notes: d.notes,
        payment_method: d.payment_method,
        patient: { name: d.patient_name, mr_no: d.patient_mr_no },
        procedures: d.procedures,
        items: d.items,
        diagnoses: d.diagnoses,
        staff: d.staff,
        doctor_charges: d.doctor_charges,
        hospital_charges: d.hospital_charges,
        staff_charges: d.staff_charges,
        other_charges: d.other_charges,
      },
    });
    try {
      await api.print(html, `case-sheet-${d.number || d.id.slice(0, 8)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the print view.");
    }
  };

  const totals = useMemo(
    () => ({
      cases: rows.length,
      earned: rows.reduce((s, r) => s + r.procedure_cost, 0),
      net: rows.reduce((s, r) => s + r.net_profit, 0),
    }),
    [rows],
  );
  const pager = usePagination(rows, { key: "discharges", resetDeps: [q, from, to] });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Stethoscope className="size-7 text-primary" /> Discharges
          </h1>
          <p className="text-muted-foreground mt-1">
            One case sheet per patient discharged: what the procedure earned, and everything paid out of it.
          </p>
        </div>
        <Button onClick={openNew}><Plus className="size-4 me-1" /> New discharge</Button>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4 shadow-card">
          <div className="text-xs text-muted-foreground">Cases listed</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{totals.cases}</div>
        </Card>
        <Card className="p-4 shadow-card">
          <div className="text-xs text-muted-foreground">Procedures earned</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{formatMoney(totals.earned, currency)}</div>
        </Card>
        <Card className="p-4 shadow-card">
          <div className="text-xs text-muted-foreground">Net kept</div>
          <div className={`text-2xl font-bold tabular-nums mt-1 ${totals.net < 0 ? "text-destructive" : ""}`}>
            {formatMoney(totals.net, currency)}
          </div>
        </Card>
      </div>

      <Card className="p-4 shadow-card">
        <div className="grid sm:grid-cols-[1fr_auto_auto] gap-3 items-end">
          <div className="space-y-1.5">
            <Label>Search</Label>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Case number, patient, MR number…" />
          </div>
          <div className="space-y-1.5">
            <Label>From</Label>
            <DateInput value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>To</Label>
            <DateInput value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="p-12 text-center text-muted-foreground">Loading…</div>
      ) : rows.length === 0 ? (
        <Card className="p-12 text-center shadow-card">
          <Stethoscope className="size-10 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">No discharges yet</p>
          <p className="text-sm text-muted-foreground mt-1">
            Record one when a patient leaves — it carries the procedure, what was used and what was paid out.
          </p>
        </Card>
      ) : (
        <>
          <div className="border rounded-lg overflow-auto">
            <Table cards={false} className="min-w-[760px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Case</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Procedure</TableHead>
                  <TableHead className="text-end">Earned</TableHead>
                  <TableHead className="text-end">Paid out</TableHead>
                  <TableHead className="text-end">Net kept</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pager.visible.map((d) => {
                  const money = caseSheetMoney({
                    number: d.number, discharged_at: d.discharged_at, notes: d.notes,
                    payment_method: d.payment_method, patient: { name: d.patient_name },
                    procedures: d.procedures, items: d.items, diagnoses: d.diagnoses, staff: d.staff,
                    doctor_charges: d.doctor_charges, hospital_charges: d.hospital_charges,
                    staff_charges: d.staff_charges, other_charges: d.other_charges,
                  });
                  return (
                    <TableRow key={d.id}>
                      <TableCell>
                        <button className="font-medium hover:underline text-start" onClick={() => setDetails(d)}>
                          {d.number ?? "—"}
                        </button>
                        <div className="text-xs text-muted-foreground">{fmtDate(d.discharged_at, dateFormat)}</div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{d.patient_name}</div>
                        {d.patient_mr_no && <div className="text-xs text-muted-foreground">{d.patient_mr_no}</div>}
                      </TableCell>
                      <TableCell className="text-sm">
                        {d.procedures.length === 0
                          ? <span className="text-muted-foreground">—</span>
                          : d.procedures.map((p) => p.procedure_name).join(", ")}
                        {d.diagnoses.length > 0 && (
                          <div className="text-xs text-muted-foreground">{d.diagnoses.length} test{d.diagnoses.length === 1 ? "" : "s"}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{formatMoney(money.procedures, currency)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">
                        − {formatMoney(money.deductions, currency)}
                      </TableCell>
                      <TableCell className={`text-end tabular-nums font-semibold ${money.isLoss ? "text-destructive" : ""}`}>
                        {formatMoney(money.total, currency)}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button aria-label="Actions" variant="ghost" size="icon"><MoreHorizontal className="size-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setDetails(d)}>
                              <FileText className="size-4 me-2" /> Details
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => print(d)}>
                              <Printer className="size-4 me-2" /> Print case sheet
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void openEdit(d)}>
                              <Pencil className="size-4 me-2" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem className="text-destructive" onClick={() => setConfirmDelete(d)}>
                              <Trash2 className="size-4 me-2" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={pager.page}
            pageSize={pager.pageSize}
            totalItems={pager.totalItems}
            onPageChange={pager.setPage}
            onPageSizeChange={pager.setPageSize}
          />
        </>
      )}

      <DischargeFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        data={data}
        editing={editing}
        currency={currency}
        dateFormat={dateFormat}
        onSave={save}
        busy={busy}
      />

      <Dialog open={!!details} onOpenChange={(v) => !v && setDetails(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Case {details?.number ?? ""}</DialogTitle>
          </DialogHeader>
          {details && <CaseDetails d={details} currency={currency} dateFormat={dateFormat} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => details && print(details)}>
              <Printer className="size-4 me-1" /> Print
            </Button>
            <Button onClick={() => setDetails(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete case {confirmDelete?.number ?? ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything on it goes — the procedures, the tests and the charges — and every product it used is put
              back into the batch it came out of. This cannot be undone.
              {confirmDelete?.admission_id && " It closed a stay, so the patient goes back to Admissions with what was used there."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CaseDetails({
  d, currency, dateFormat,
}: { d: DischargeDto; currency: string; dateFormat?: ReturnType<typeof dateFormatOf> }) {
  const money = caseSheetMoney({
    number: d.number, discharged_at: d.discharged_at, notes: d.notes, payment_method: d.payment_method,
    patient: { name: d.patient_name }, procedures: d.procedures, items: d.items,
    diagnoses: d.diagnoses, staff: d.staff, doctor_charges: d.doctor_charges,
    hospital_charges: d.hospital_charges, staff_charges: d.staff_charges, other_charges: d.other_charges,
  });
  const included = includedLines(d.items);
  const added = additionalLines(d.items);
  const line = (label: string, value: string, muted = false) => (
    <div className={`flex justify-between gap-4 ${muted ? "text-muted-foreground" : ""}`}>
      <span>{label}</span><span className="tabular-nums">{value}</span>
    </div>
  );

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field label="Patient" value={d.patient_name} />
        <Field label="MR number" value={d.patient_mr_no} />
        <Field label="Discharged" value={fmtDateTime(d.discharged_at, dateFormat)} />
        <Field label="Marked as" value={d.payment_method} />
      </div>

      {d.procedures.length > 0 && (
        <Section title="Procedures">
          {d.procedures.map((p) => (
            <div key={p.id} className="flex justify-between gap-4">
              <span>{p.procedure_name}</span>
              <span className="tabular-nums">{formatMoney(p.cost, currency)}</span>
            </div>
          ))}
        </Section>
      )}

      {added.length > 0 && (
        <Section title="Products added on top">
          {added.map((i) => (
            <div key={i.id} className="flex justify-between gap-4">
              <span>
                {i.product_name} × {formatQty(i.quantity)}
                {i.batch_no && <span className="text-muted-foreground"> · {i.batch_no}</span>}
              </span>
              <span className="tabular-nums">
                cost {formatMoney(i.unit_cost * i.quantity, currency)}
                <span className="text-muted-foreground"> · billed {formatMoney(i.line_total, currency)}</span>
              </span>
            </div>
          ))}
          <div className="text-xs text-muted-foreground pt-1">
            Billed value {formatMoney(billedItemsTotal(d.items), currency)} — only the cost comes off the total.
          </div>
        </Section>
      )}

      {included.length > 0 && (
        <Section title="Included with the procedure">
          {included.map((i) => (
            <div key={i.id} className="flex justify-between gap-4">
              <span>
                {i.product_name} × {formatQty(i.quantity)}
                {i.batch_no && <span className="text-muted-foreground"> · {i.batch_no}</span>}
              </span>
              <span className="tabular-nums">{formatMoney(i.unit_cost * i.quantity, currency)}</span>
            </div>
          ))}
        </Section>
      )}

      {d.diagnoses.length > 0 && (
        <Section title="Tests">
          {d.diagnoses.map((t) => (
            <div key={t.id} className="flex justify-between gap-4">
              <span>
                {t.test_name}
                {t.contrast_applied && <Badge variant="secondary" className="ms-2">contrast</Badge>}
              </span>
              <span className="tabular-nums">{formatMoney(testLineTotal(t), currency)}</span>
            </div>
          ))}
        </Section>
      )}

      {d.staff.length > 0 && (
        <Section title="Staff paid">
          {d.staff.map((s) => (
            <div key={s.id} className="flex justify-between gap-4">
              <span>{s.staff_name}</span>
              <span className="tabular-nums">{formatMoney(s.charges, currency)}</span>
            </div>
          ))}
        </Section>
      )}

      <Section title="The money">
        {line("Procedures earned", formatMoney(money.procedures, currency))}
        {money.includedProductsCost > 0 && line("Included products", `− ${formatMoney(money.includedProductsCost, currency)}`, true)}
        {money.additionalProductsCost > 0 && line("Additional products", `− ${formatMoney(money.additionalProductsCost, currency)}`, true)}
        {money.tests > 0 && line("Tests", `− ${formatMoney(money.tests, currency)}`, true)}
        {money.doctorCharges > 0 && line("Doctor charges", `− ${formatMoney(money.doctorCharges, currency)}`, true)}
        {money.hospitalCharges > 0 && line("Hospital charges", `− ${formatMoney(money.hospitalCharges, currency)}`, true)}
        {money.staffCharges > 0 && line("Staff charges", `− ${formatMoney(money.staffCharges, currency)}`, true)}
        {money.otherCharges > 0 && line("Other charges", `− ${formatMoney(money.otherCharges, currency)}`, true)}
        <div className={`flex justify-between gap-4 border-t pt-2 mt-1 font-bold ${money.isLoss ? "text-destructive" : ""}`}>
          <span>{money.isLoss ? "Net loss" : "Net kept"}</span>
          <span className="tabular-nums">{formatMoney(money.total, currency)}</span>
        </div>
      </Section>

      {d.notes && (
        <Section title="Notes">
          <p className="whitespace-pre-wrap">{d.notes}</p>
        </Section>
      )}
    </div>
  );
}

const Field = ({ label, value }: { label: string; value?: string | null }) => (
  <div>
    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">{label}</div>
    <div className="font-medium">{value || "—"}</div>
  </div>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="border-t pt-3">
    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">{title}</div>
    <div className="space-y-1">{children}</div>
  </div>
);
