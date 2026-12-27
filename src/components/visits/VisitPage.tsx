import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Ban, BedDouble, CheckCircle2, FlaskConical, Hourglass, MoreHorizontal, Plus, Printer, RotateCcw, ScanBarcode, Ticket, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { DateInput } from "@/components/DateInput";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDateTime } from "@/lib/date-format";
import { hospitalHasTill, servicesFor } from "@/lib/hospital-services";
import { printNotesOf } from "@/lib/print-notes";
import { buildOrderSlipHtml, buildPrescriptionHtml } from "@/lib/visit-print";
import {
  lastDoctor, queueState, QUEUE_HOURS, rememberDoctor, VISIT_KIND_LABEL, VITAL_FIELDS, waitingFor,
  type PatientRecordDto, type SaveVisitInput, type VisitDto, type VisitFormData, type VisitItemDto, type VisitItemKind,
  type VisitsApi, type VisitStatus, type Vitals,
} from "@/lib/visits";
import { PatientPackages, usePatientPackages } from "@/components/packages/PatientPackages";
import { PhotoStrip, usePhotoAccess } from "@/components/packages/PhotoStrip";
import { TodaysResults } from "./TodaysResults";
import { OrderLines, type DraftLine } from "./OrderLines";
import { OrderStateBadge } from "./OrderStateBadge";
import { PatientHistory } from "./PatientHistory";

/** The error of a failed result. Read loosely: the desktop compiles with strict off. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

interface Draft {
  doctor_id: string | null;
  complaint: string;
  vitals: Vitals;
  diagnosis: string;
  notes: string;
  advice: string;
  follow_up: string;
  lines: DraftLine[];
}

let seq = 0;
const newKey = () => `l${++seq}`;

const lineOf = (i: VisitItemDto): DraftLine => ({
  key: i.id, id: i.id, kind: i.kind, product_id: i.product_id, variant_id: i.variant_id, name: i.name, unit: i.unit,
  dose: i.dose ?? "", days: i.days ? String(i.days) : "", instructions: i.instructions ?? "",
  quantity: String(i.quantity), own_quantity: true, given: i.given,
});
const draftOf = (v: VisitDto): Draft => ({
  doctor_id: v.doctor_id, complaint: v.complaint ?? "", vitals: v.vitals ?? {}, diagnosis: v.diagnosis ?? "",
  notes: v.notes ?? "", advice: v.advice ?? "", follow_up: v.follow_up ?? "", lines: v.items.map(lineOf),
});

/**
 * One patient in front of the doctor: what is written today on the left, and
 * their history beside it. Opened on a visit, or on a patient with none yet.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function VisitPage({ api, visitId, patientId, onOpen, onBack }: {
  api: VisitsApi;
  visitId: string | null;
  patientId: string | null;
  onOpen: (visitId: string) => void;
  onBack: () => void;
}) {
  const { currentShop, hasPerm } = useShop();
  const { confirm, dialog } = useConfirm();
  const [visit, setVisit] = useState<VisitDto | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [record, setRecord] = useState<PatientRecordDto | null>(null);
  const [form, setForm] = useState<VisitFormData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const currency = currentShop?.currency ?? "PKR";
  const services = servicesFor(currentShop);
  const mayWrite = hasPerm("consultations", "create") || hasPerm("consultations", "edit");
  const readOnly = !mayWrite || visit?.status === "cancelled";
  const loadRun = useRef(0);
  const [loadedAt, setLoadedAt] = useState(0);
  const packages = usePatientPackages(services?.procedures ? api.sessions : undefined, record?.patient.id);
  const photoAccess = usePhotoAccess();

  const show = (v: VisitDto) => {
    setVisit(v);
    const d = draftOf(v);
    // A room usually has one doctor: a new visit starts on whoever wrote the last.
    const usual = d.doctor_id ? null : lastDoctor();
    setDraft(usual ? { ...d, doctor_id: usual } : d);
    setDirty(false);
  };

  const load = useCallback(async () => {
    const run = ++loadRun.current;
    try {
      const v = await (visitId ? api.get(visitId) : Promise.resolve(null));
      if (run !== loadRun.current) return;
      setProblem(null);
      setLoadedAt(Date.now());
      if (visitId && !v) return setProblem("This consultation was not found.");
      const who = v?.patient.id ?? patientId;
      if (v) show(v); else { setVisit(null); setDraft(null); }
      const [r, f] = await Promise.all([who ? api.record(who) : null, api.formData()]);
      if (run !== loadRun.current) return;
      setRecord(r);
      setForm(f);
      // A doctor's own login writes as that doctor, whoever used the computer last.
      if (f.me && v && !v.doctor_id) setDraft((d) => (d ? { ...d, doctor_id: f.me! } : d));
      if (!r) setProblem("This patient was not found.");
    } catch (e) {
      if (run === loadRun.current) setProblem(e instanceof Error ? e.message : "Could not open the consultation.");
    }
  }, [api, visitId, patientId]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (patch: Partial<Draft>) => { setDraft((d) => (d ? { ...d, ...patch } : d)); setDirty(true); };
  const setLines = (fn: (l: DraftLine[]) => DraftLine[]) => {
    setDraft((d) => (d ? { ...d, lines: fn(d.lines) } : d));
    setDirty(true);
  };
  const addLine = (kind: VisitItemKind, c: { product_id: string | null; variant_id: string | null; name: string; unit: string | null }) => {
    // The same item twice is nearly always a slip of the hand.
    if (draft?.lines.some((l) => l.kind === kind && l.name === c.name && l.product_id === c.product_id && l.variant_id === c.variant_id)) {
      toast.info(`${c.name} is already on the order.`);
      return;
    }
    setLines((l) => [...l, {
      key: newKey(), id: null, kind, product_id: c.product_id, variant_id: c.variant_id, name: c.name, unit: c.unit,
      dose: "", days: "", instructions: "", quantity: "1", own_quantity: false, given: 0,
    }]);
  };
  const reuse = (items: VisitItemDto[]) => {
    if (!draft) return;
    const fresh = items.filter((i) => !draft.lines.some((l) => l.name === i.name));
    setLines((l) => [...l, ...fresh.map((i): DraftLine => {
      // Sold here then may not be sold here now.
      const c = form?.medicine.find((x) => x.product_id === i.product_id && x.variant_id === i.variant_id);
      return { ...lineOf(i), key: newKey(), id: null, given: 0, product_id: c?.product_id ?? null, variant_id: c?.variant_id ?? null };
    })]);
    toast.success(fresh.length ? `Added ${fresh.length} medicine${fresh.length === 1 ? "" : "s"}. Check the doses.` : "Those are already on the order.");
  };

  /** True once what is on screen is on the server. */
  const save = async (quiet = false): Promise<VisitDto | null> => {
    if (!visit || !draft || busy) return null;
    const bad = draft.lines.find((l) => !(Number(l.quantity) > 0));
    if (bad) { toast.error(`Enter a quantity for ${bad.name}`); return null; }
    setBusy(true);
    try {
      const input: SaveVisitInput = {
        id: visit.id, updated_at: visit.updated_at, doctor_id: draft.doctor_id,
        complaint: draft.complaint || null, vitals: draft.vitals, diagnosis: draft.diagnosis || null,
        notes: draft.notes || null, advice: draft.advice || null, follow_up: draft.follow_up || null,
        items: draft.lines.map((l) => ({
          id: l.id, kind: l.kind, product_id: l.product_id, variant_id: l.variant_id, name: l.name, dose: l.dose || null,
          days: Number(l.days) || null, instructions: l.instructions || null, quantity: Number(l.quantity), unit: l.unit,
        })),
      };
      const res = await api.save(input);
      if (!res.ok) { toast.error(failure(res), { duration: 8000 }); return null; }
      rememberDoctor(draft.doctor_id);
      show(res.visit);
      if (!quiet) toast.success("Saved");
      return res.visit;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const print = async (what: "prescription" | "slip", saved?: VisitDto) => {
    const v = saved ?? (dirty && !readOnly ? await save(true) : visit);
    if (!v || !currentShop) return;
    const shop = {
      name: currentShop.name, address: currentShop.address, phone: currentShop.phone,
      print_note: printNotesOf(currentShop.print_notes).patient,
    };
    try {
      if (what === "slip") await api.printSlip(buildOrderSlipHtml(v, shop));
      else await api.printA4(buildPrescriptionHtml(v, shop), `prescription-${v.number}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the print view.");
    }
  };

  const bill = async () => {
    const v = dirty && !readOnly ? await save(true) : visit;
    if (v) api.openTill?.(v.number);
  };

  const leave = async (go: () => void) => {
    if (dirty && !(await confirm({
      title: "Leave without saving?", description: "What you changed on this visit will be lost.", confirmLabel: "Leave", variant: "destructive",
    }))) return;
    go();
  };

  /** The next one waiting comes in. */
  const callNext = async (nobody: string) => {
    const q = await api.queue();
    // Another doctor may take someone first; then it is the one after.
    // Someone called and not found waits for the desk, or for a press on the list.
    for (const v of waitingFor(q.rows, q.me?.id ?? null).filter((r) => !r.skipped).slice(0, 5)) {
      if (v.id !== visit?.id && (await api.call(v.id)).ok) {
        toast.success(`${v.patient_name}, ${v.token_number ? `token ${v.token_number}` : `order ${v.number}`}`);
        return onOpen(v.id);
      }
    }
    toast.success(nobody);
    onBack();
  };
  const next = async () => {
    if (!visit || (dirty && !readOnly && !(await save(true)))) return;
    setBusy(true);
    try {
      const done = await api.finish(visit.id, true);
      if (!done.ok) return void toast.error(failure(done));
      await callNext("Done. Nobody else is waiting.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not finish the visit.");
    } finally {
      setBusy(false);
    }
  };
  /** Out to the lab, and the next one in. They are called again once the results are back. */
  const sendOut = async () => {
    if (!visit || !api.sendForTests) return;
    const v = dirty && !readOnly ? await save(true) : visit;
    if (!v) return;
    // With no token slip in their hand, the patient needs the order number for the lab.
    if (!v.token_number) await print("slip", v);
    setBusy(true);
    try {
      const res = await api.sendForTests(v.id);
      if (!res.ok) return void toast.error(failure(res));
      await callNext(`${v.patient.name} is out for tests. Nobody else is waiting.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the patient for tests.");
    } finally {
      setBusy(false);
    }
  };
  /** Opened from the list without being called: they are with the doctor now. */
  const callIn = async () => {
    if (!visit || (dirty && !readOnly && !(await save(true)))) return;
    try {
      const res = await api.call(visit.id);
      if (!res.ok) return void toast.error(failure(res));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not call the patient.");
    }
  };
  const wait = async () => {
    if (!visit) return;
    const res = await api.finish(visit.id, false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(`${visit.patient.name} is back on the waiting list`);
    onBack();
  };

  const setStatus = async (status: VisitStatus) => {
    if (!visit) return;
    if (status !== "open" && !(await confirm({
      title: status === "closed" ? `Close order ${visit.number}?` : `Cancel order ${visit.number}?`,
      description: status === "closed"
        ? "What is still to be given comes off the lab and pharmacy lists. Bills already made stay."
        : "The number stays used and is marked Cancelled.",
      confirmLabel: status === "closed" ? "Close order" : "Cancel order",
      variant: "destructive",
    }))) return;
    if (dirty && visit.status !== "cancelled" && !(await save(true))) return;
    const res = await api.setStatus(visit.id, status);
    if (!res.ok) return toast.error(failure(res));
    toast.success(status === "open" ? "Order reopened" : status === "closed" ? "Order closed" : "Order cancelled");
    void load();
  };

  const start = async (force: boolean) => {
    const who = record?.patient.id;
    if (!who || busy) return;
    setBusy(true);
    try {
      const res = await api.start({ patient_id: who, doctor_id: form?.me ?? lastDoctor(), force_new: force, in_room: true });
      if (!res.ok) return void toast.error(failure(res));
      if (res.existing) toast.info(`Carrying on with today's order ${res.number}`);
      onOpen(res.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the consultation.");
    } finally {
      setBusy(false);
    }
  };

  if (problem) {
    return (
      <div className="mx-auto max-w-lg space-y-4 p-12 text-center">
        <p className="text-muted-foreground">{problem}</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={onBack}>Back to the list</Button>
          <Button onClick={() => void load()}>Try again</Button>
        </div>
      </div>
    );
  }
  const patient = visit?.patient ?? record?.patient;
  if (!patient) return <div className="p-12 text-center text-muted-foreground">Loading…</div>;

  const results = visit && record ? record.tests.filter((t) => t.sale_id && visit.bills.some((b) => b.id === t.sale_id)) : [];
  // Something to go out for: a test not billed yet, or one the lab still has.
  const testsLeft = !!draft?.lines.some((l) => l.kind === "test" && Number(l.quantity) > l.given) || results.some((t) => t.status !== "completed");
  const onQueue = mayWrite && visit?.status === "open" && (loadedAt - new Date(visit.created_at).getTime()) < QUEUE_HOURS * 3_600_000;
  const doctors = form?.doctors ?? [];
  // A doctor since archived still shows on the visits they saw.
  const doctorGone = visit?.doctor_id && !doctors.some((d) => d.id === visit.doctor_id) ? { id: visit.doctor_id, name: visit.doctor_name ?? "Doctor" } : null;
  const kinds: VisitItemKind[] = ["medicine", "test"];
  if (services?.procedures || draft?.lines.some((l) => l.kind === "procedure")) kinds.push("procedure");

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <header className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="icon" onClick={() => void leave(onBack)} aria-label="Back to the list"><ArrowLeft className="size-5 rtl:rotate-180" /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 text-2xl font-bold">
            {patient.name}
            {visit && <OrderStateBadge state={visit.state} />}
          </h1>
          <p className="text-sm text-muted-foreground">
            {[patient.mr_no, [patient.age, patient.gender].filter(Boolean).join(" / "), patient.phone, patient.guardian_name && `Guardian ${patient.guardian_name}`].filter(Boolean).join(" · ")}
          </p>
          {patient.notes && <p className="mt-1 text-sm font-medium text-warning">Note: {patient.notes}</p>}
        </div>
        {visit && (
          <div className="text-end">
            <div className="text-xs text-muted-foreground">{visit.token_number ? "Token" : "Order no."}</div>
            <div className="text-2xl font-bold leading-none tabular-nums">{visit.token_number ?? visit.number}</div>
            {visit.token_number && <div className="mt-1 text-xs text-muted-foreground">Order {visit.number}</div>}
            <div className="mt-1 text-xs text-muted-foreground">{fmtDateTime(visit.created_at)}</div>
          </div>
        )}
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {visit && draft ? (
          <div className="min-w-0 space-y-4">
          <TodaysResults tests={results} />
          <Card className="space-y-5 p-4 shadow-card">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Doctor</Label>
                <Select value={draft.doctor_id ?? "none"} disabled={readOnly} onValueChange={(v) => set({ doctor_id: v === "none" ? null : v })}>
                  <SelectTrigger aria-label="Doctor"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No doctor named</SelectItem>
                    {[...doctors, ...(doctorGone ? [doctorGone] : [])].map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="visit-complaint">Complaint</Label>
                <Input id="visit-complaint" value={draft.complaint} disabled={readOnly} placeholder="Fever for three days" onChange={(e) => set({ complaint: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {VITAL_FIELDS.map((f) => (
                <div key={f.key} className="space-y-1.5">
                  <Label htmlFor={`vital-${f.key}`}>{f.label}</Label>
                  <Input id={`vital-${f.key}`} value={draft.vitals[f.key] ?? ""} disabled={readOnly} placeholder={f.placeholder}
                    onChange={(e) => set({ vitals: { ...draft.vitals, [f.key]: e.target.value } })} />
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="visit-diagnosis">Diagnosis</Label>
                <Textarea id="visit-diagnosis" rows={2} value={draft.diagnosis} disabled={readOnly} onChange={(e) => set({ diagnosis: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="visit-notes">Your notes (never printed)</Label>
                <Textarea id="visit-notes" rows={2} value={draft.notes} disabled={readOnly} onChange={(e) => set({ notes: e.target.value })} />
              </div>
            </div>

            {kinds.map((k) => (
              <section key={k} className="space-y-2">
                <h2 className="font-semibold">{VISIT_KIND_LABEL[k]}</h2>
                <OrderLines
                  kind={k} readOnly={readOnly} currency={currency}
                  lines={draft.lines.filter((l) => l.kind === k)}
                  choices={form?.[k] ?? []} written={form?.written[k] ?? []}
                  onAdd={(c) => addLine(k, c)}
                  onChange={(key, patch) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)))}
                  onRemove={(key) => setLines((all) => all.filter((l) => l.key !== key))}
                />
              </section>
            ))}

            <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
              <div className="space-y-1.5">
                <Label htmlFor="visit-advice">Advice for the patient</Label>
                <Textarea id="visit-advice" rows={2} value={draft.advice} disabled={readOnly} placeholder="Rest, plenty of water" onChange={(e) => set({ advice: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="visit-follow">Come back on</Label>
                <DateInput id="visit-follow" value={draft.follow_up} disabled={readOnly} onChange={(e) => set({ follow_up: e.target.value })} />
              </div>
            </div>

            {api.sessions && services?.procedures && photoAccess.see && (
              <section className="space-y-2">
                <h2 className="font-semibold">Photos</h2>
                <PhotoStrip api={api.sessions.photos} on="visit" recordId={visit.id} photos={packages.photos} onChanged={() => void packages.reload()} />
              </section>
            )}

            <div className="sticky bottom-20 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 rounded-b-lg border-t bg-card p-3 lg:bottom-0">
              {!readOnly && (
                <Button onClick={() => void save()} disabled={busy || !dirty} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
                  {busy ? "Saving…" : dirty ? "Save" : "Saved"}
                </Button>
              )}
              <Button variant="outline" onClick={() => void print("prescription")} disabled={busy}><Printer className="me-2 size-4" /> Prescription</Button>
              <Button variant="outline" onClick={() => void print("slip")} disabled={busy} title="A small slip with the order number, for the lab and pharmacy"><Ticket className="me-2 size-4" /> Order slip</Button>
              {onQueue && (queueState(visit) === "waiting" || queueState(visit) === "tests") && (
                <Button variant="outline" onClick={() => void callIn()} disabled={busy}><UserRoundCheck className="me-2 size-4" /> With me now</Button>
              )}
              {onQueue && api.sendForTests && queueState(visit) !== "seen" && queueState(visit) !== "tests" && testsLeft && (
                <Button variant="outline" onClick={() => void sendOut()} disabled={busy}><FlaskConical className="me-2 size-4" /> Send for tests, next patient</Button>
              )}
              {onQueue && queueState(visit) !== "seen" && (
                <Button variant="outline" onClick={() => void next()} disabled={busy}><UserRoundCheck className="me-2 size-4" /> Done, next patient</Button>
              )}
              {api.openTill && hospitalHasTill(currentShop) && hasPerm("pos", "view") && (visit.state === "not_billed" || visit.state === "part" || draft.lines.some((l) => !l.id && l.product_id)) && (
                <Button variant="outline" onClick={() => void bill()} disabled={busy}><ScanBarcode className="me-2 size-4" /> Bill at the till</Button>
              )}
              {mayWrite && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="ms-auto" aria-label="More"><MoreHorizontal className="size-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {api.admit && services?.admission_records && hasPerm("discharge", "create") && visit.status !== "cancelled" && (
                      <DropdownMenuItem onClick={() => void leave(() => api.admit!(visit.patient.id, visit.id))}><BedDouble className="me-2 size-4" /> Admit this patient</DropdownMenuItem>
                    )}
                    {onQueue && queueState(visit) !== "waiting" && <DropdownMenuItem onClick={() => void leave(() => void wait())}><Hourglass className="me-2 size-4" /> Back to the waiting list</DropdownMenuItem>}
                    {visit.status === "open" && <DropdownMenuItem onClick={() => void setStatus("closed")}><CheckCircle2 className="me-2 size-4" /> Close, nothing more to give</DropdownMenuItem>}
                    {visit.status === "open" && visit.bills.length === 0 && <DropdownMenuItem onClick={() => void setStatus("cancelled")}><Ban className="me-2 size-4" /> Cancel this order</DropdownMenuItem>}
                    {visit.status !== "open" && <DropdownMenuItem onClick={() => void setStatus("open")}><RotateCcw className="me-2 size-4" /> Reopen</DropdownMenuItem>}
                    <DropdownMenuItem onClick={() => void leave(() => void start(true))}><Plus className="me-2 size-4" /> New visit with a new number</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </Card>
          </div>
        ) : (
          <Card className="space-y-3 p-8 text-center shadow-card">
            <p className="text-muted-foreground">This is the patient&apos;s history. Start a consultation to write today&apos;s visit.</p>
            {mayWrite && <Button onClick={() => void start(false)} disabled={busy}><Plus className="me-2 size-4" /> Start consultation</Button>}
          </Card>
        )}

        <div className="space-y-4 xl:sticky xl:top-4 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto">
        {api.sessions && packages.packs.length > 0 && (
          <Card className="overflow-hidden shadow-card">
            <h2 className="border-b px-3 py-2 font-semibold">Session packages</h2>
            <PatientPackages api={api.sessions} packs={packages.packs} photos={packages.photos}
              visitId={visit && visit.status !== "cancelled" ? visit.id : null}
              onChanged={() => { void packages.reload(); if (!dirty) void load(); }} />
          </Card>
        )}
        <Card className="overflow-hidden shadow-card">
          {record ? (
            <PatientHistory record={record} currentVisitId={visit?.id} currency={currency}
              onReuse={visit && !readOnly ? reuse : undefined}
              onOpen={(id) => void leave(() => onOpen(id))} />
          ) : <div className="p-8 text-center text-sm text-muted-foreground">Loading history…</div>}
        </Card>
        </div>
      </div>
      {dialog}
    </div>
  );
}
