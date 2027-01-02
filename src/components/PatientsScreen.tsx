import { businessWords } from "@/lib/business-word";
import { useCallback, useEffect, useMemo, useState } from "react";
import { capitalName, capitalNamesOn } from "@/lib/capital-names";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { RowActions } from "@/components/RowActions";
import { ShareLoginDialog } from "@/components/ShareLoginDialog";
import type { PersonToShare } from "@/lib/people-login";
import { Plus, HeartPulse, Trash2, Search, Eye, Edit2, Stethoscope, MapPin, Hash, BookText, History, NotebookPen, KeyRound, Smartphone, Ticket } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/Pagination";
import { useRowSelection } from "@/hooks/useRowSelection";
import { BulkActionBar } from "@/components/BulkActionBar";
import { downloadCsv } from "@/lib/csv";

import type {
  PatientDto,
  PatientVisitDto,
  PatientsApi,
  RegisterEntryDto,
} from "@/lib/patients-register";
import type { ProcedureDto } from "@/lib/procedures";
import type { ScreenNav } from "@/lib/screen-nav";
import { DoctorsRegister } from "@/components/DoctorsRegister";
import { NameRegister } from "@/components/NameRegister";
import { PatientLoginDialog } from "@/components/tokens/PatientLoginDialog";
import { clinicFor, tokensOn } from "@/lib/clinic-settings";
import { isLabEnabled } from "@/lib/lab";
import { isHospital } from "@/lib/hospital";
import { servicesFor } from "@/lib/hospital-services";
import { buildOrderSlipHtml } from "@/lib/visit-print";
import { useAddNew } from "@/hooks/useAddNew";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

type Patient = PatientDto;

/** A picker that keeps showing the archived name a patient is already filed under. */
function RegisterSelect({
  value, onChange, options, placeholder,
}: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  options: RegisterEntryDto[];
  placeholder: string;
}) {
  const shown = options.filter((o) => !o.is_archived || o.id === value);
  return (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{placeholder}</SelectItem>
        {shown.map((o) => (
          <SelectItem key={o.id} value={o.id}>{o.name}{o.is_archived ? " (archived)" : ""}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The patient register. A lab shop keeps names, age and sex; a hospital keeps
 * the whole front-desk record — MR number, guardian, treating doctor, area and
 * the procedure they were booked for — and manages the doctor and area lists
 * on their own tabs, because those exist only to fill this form.
 */
export function PatientsScreen({ api, nav }: { api: PatientsApi; nav: ScreenNav }) {
  const { currentShop, hasPerm } = useShop();
  const params = useMemo(() => new URLSearchParams(nav.query), [nav.query]);
  const hospital = isHospital(currentShop);
  const [items, setItems] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Patient> | null>(null);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [details, setDetails] = useState<Patient | null>(null);
  const [visits, setVisits] = useState<PatientVisitDto[]>([]);
  const [loginFor, setLoginFor] = useState<string | null>(null);
  /** Whose phone-app login is being shared. */
  const [sharing, setSharing] = useState<PersonToShare | null>(null);
  const [doctors, setDoctors] = useState<RegisterEntryDto[]>([]);
  const [areas, setAreas] = useState<RegisterEntryDto[]>([]);
  const [procedures, setProcedures] = useState<ProcedureDto[]>([]);
  const [tab, setTab] = useState(params.get("tab") ?? "patients");
  const [sending, setSending] = useState<{ patient: Patient; doctor: string | null } | null>(null);
  const [starting, setStarting] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const sel = useRowSelection();

  // ⚠️ Matches the server: deletePatientAction is requirePerm("lab", "delete").
  // A manager no longer bypasses the role's ticks (only the owner does),
  // so a role test here would show a button the server refuses.
  const canDelete = hasPerm("lab", "delete");
  const canEditRegisters = canDelete;

  const setParams = (q: string) => {
    nav.setQuery(q ? `q=${encodeURIComponent(q)}` : "");
  };

  useEffect(() => {
    const q = params.get("q") ?? "";
    if (q !== search) setSearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.query]);

  const filtered = useMemo(() => {
    const q = searchText(search);
    if (!q) return items;
    return items.filter((p) =>
      p.name.toLowerCase().includes(q) ||
      (p.phone ?? "").toLowerCase().includes(q) ||
      (p.mr_no ?? "").toLowerCase().includes(q) ||
      (p.cath_id ?? "").toLowerCase().includes(q)
    );
  }, [items, search]);

  const { page, pageSize, setPage, setPageSize, visible, totalItems } = usePagination(
    filtered,
    { key: "patients", defaultSize: 20, resetDeps: [search, items.length] },
  );

  const load = useCallback(async () => {
    if (!currentShop) return;
    setLoading(true);
    try {
      setItems(await api.list());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load patients");
    }
    setLoading(false);
  }, [api, currentShop]);

  useEffect(() => { load(); }, [load]);

  // The lists the form picks from. Only a hospital has them.
  const loadRegisters = useCallback(async () => {
    if (!hospital) return;
    const [d, a, p] = await Promise.all([
      api.doctors.list().catch(() => []),
      api.areas.list().catch(() => []),
      api.procedures().catch(() => []),
    ]);
    setDoctors(d);
    setAreas(a);
    setProcedures(p);
  }, [api, hospital]);

  useEffect(() => { loadRegisters(); }, [loadRegisters]);

  // The visit history is what makes a patient record worth keeping.
  useEffect(() => {
    if (!details) { setVisits([]); return; }
    api.visits(details.id).then(setVisits).catch(() => setVisits([]));
  }, [api, details]);

  const save = async () => {
    if (!editing || !currentShop) return;
    const name = editing.name?.trim() || "";
    if (!name) return toast.error("Name is required");

    // Sent only when it was changed here: another desk may have issued one since
    // this list was loaded, and saving a phone number must not wipe it.
    const cathId = editing.cath_id?.trim() || null;
    const cathBefore = (editing.id && items.find((p) => p.id === editing.id)?.cath_id) || null;

    const payload = {
      name,
      phone: editing.phone || null,
      age: editing.age || null,
      gender: editing.gender || null,
      notes: editing.notes || null,
      // Sent only by a hospital, so a lab shop's record is written exactly as
      // it always was (the action leaves un-sent fields alone).
      ...(hospital
        ? {
            mr_no: editing.mr_no || null,
            ...(cathId !== cathBefore ? { cath_id: cathId } : {}),
            guardian_name: editing.guardian_name || null,
            doctor_id: editing.doctor_id || null,
            address_id: editing.address_id || null,
            procedure_id: editing.procedure_id || null,
          }
        : {}),
    };
    // Kept apart so the MR number the server issued can be read back: the two
    // actions answer differently, and only the create one carries the patient.
    let issuedMr: string | null = null;
    let added: string | null = null;
    let result: { ok: true } | { ok: false; error: string };
    if (editing.id) {
      result = await api.update(editing.id, payload);
    } else {
      const created = await api.create(payload);
      if (created.ok) { issuedMr = created.patient.mr_no; added = created.patient.id; }
      result = created.ok ? { ok: true } : created;
    }
    if (!result.ok) return toast.error(failure(result));
    toast.success(issuedMr ? `Registered — MR ${issuedMr}` : "Saved", added && payload.phone && sharesLogins ? {
      duration: 8000,
      action: { label: "Share app login", onClick: () => setSharing({ kind: "patient", id: added!, name }) },
    } : undefined);
    setEditing(null);
    load();
  };

  const issueCath = async (p: Patient) => {
    const res = await api.issueCathNumber(p.id);
    if (!res.ok) return toast.error(failure(res));
    toast.success(`Cath ID ${res.cath_id}`);
    load();
  };

  const consults = !!api.consult && !!servicesFor(currentShop)?.consultations;
  const seesHistory = consults && hasPerm("consultations", "view");
  const mayRegister = hasPerm("patients", "create") || hasPerm("patients", "edit");
  // With tokens on, the desk's way in is a token; only a doctor starts one straight away.
  const givesTokens = consults && !!api.giveToken && tokensOn(currentShop) && mayRegister;
  const givesLogins = !!api.patientLogin && clinicFor(currentShop).portal && !!currentShop?.portal_code && mayRegister;
  const sharesLogins = !!currentShop?.share_logins && !!api.personLogin && (hospital ? mayRegister : hasPerm("lab", "create") || hasPerm("lab", "edit"));
  const startsVisits = consults && (hasPerm("consultations", "create") || (hasPerm("patients", "create") && !givesTokens));
  /** The desk gives the patient a number; whoever may read the visit goes to it. */
  const startVisit = async (p: Patient, doctorId: string | null = p.doctor_id) => {
    if (starting) return;
    setStarting(true);
    try {
      // Whoever opens the visit has the patient with them; a desk's patient waits.
      const res = await api.consult!.start({ patient_id: p.id, doctor_id: doctorId, in_room: seesHistory && hasPerm("consultations", "create") });
      if (!res.ok) return void toast.error(failure(res));
      if (res.existing) toast.info(`Carrying on with today's order ${res.number}`);
      else toast.success(`Order ${res.number} for ${p.name}`);
      if (seesHistory) return api.consult!.open(`visit=${res.id}`);
      if (!currentShop) return;
      await api.consult!.printSlip(buildOrderSlipHtml({
        number: res.number, created_at: new Date().toISOString(), doctor_name: doctors.find((d) => d.id === doctorId)?.name ?? null, items: [],
        patient: { id: p.id, name: p.name, phone: p.phone, age: p.age, gender: p.gender, mr_no: p.mr_no, guardian_name: p.guardian_name, notes: null },
      }, { name: currentShop.name, phone: currentShop.phone }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the consultation.");
    } finally {
      setStarting(false);
    }
  };
  const working = doctors.filter((d) => !d.is_archived);
  /** With more than one doctor, the desk says whose waiting list. */
  const askDoctor = (p: Patient) => {
    if (seesHistory || working.length < 2) return void startVisit(p);
    setSending({ patient: p, doctor: working.some((d) => d.id === p.doctor_id) ? p.doctor_id : null });
  };

  const remove = async (id: string) => {
    const ok = await confirm({
      title: "Delete patient",
      description: "Past lab reports keep their patient details — only the register entry is removed.",
      variant: "destructive",
    });
    if (!ok) return;
    const result = await api.removeMany([id]);
    if (!result.ok) return toast.error(failure(result));
    load();
  };

  /** The newest patient's cath ID, shown under the box so the desk can carry on from it. */
  const latestCath = useMemo(
    () => items.reduce<Patient | null>((a, p) => (p.cath_id && (!a || p.created_at > a.created_at) ? p : a), null)?.cath_id ?? null,
    [items],
  );

  const visibleIds = visible.map((p) => p.id);

  const bulkDelete = async () => {
    if (sel.count === 0) return;
    const ok = await confirm({
      title: "Delete patients",
      description: `Delete ${sel.count} patient(s)? Past lab reports keep their details.`,
      variant: "destructive",
    });
    if (!ok) return;
    const result = await api.removeMany(sel.ids);
    if (!result.ok) return toast.error(failure(result));
    toast.success(`Deleted ${sel.count}`);
    sel.clear();
    load();
  };

  const bulkExport = () => {
    const rows = items.filter((p) => sel.has(p.id));
    if (rows.length === 0) return toast.error("Nothing to export");
    downloadCsv(`patients-${new Date().toISOString().slice(0, 10)}`, rows, [
      ...(hospital ? [{ header: "MR no", value: (r: Patient) => r.mr_no ?? "" }] : []),
      { header: "Name", value: (r: Patient) => r.name },
      { header: "Phone", value: (r: Patient) => r.phone ?? "" },
      { header: "Age", value: (r: Patient) => r.age ?? "" },
      { header: "Sex", value: (r: Patient) => r.gender ?? "" },
      ...(hospital
        ? [
            { header: "Guardian", value: (r: Patient) => r.guardian_name ?? "" },
            { header: "Doctor", value: (r: Patient) => r.doctor_name ?? "" },
            { header: "Area", value: (r: Patient) => r.address_name ?? "" },
            { header: "Procedure", value: (r: Patient) => r.procedure_name ?? "" },
            { header: "Cath ID", value: (r: Patient) => r.cath_id ?? "" },
          ]
        : []),
      { header: "Notes", value: (r: Patient) => r.notes ?? "" },
    ]);
    toast.success(`Exported ${rows.length}`);
  };

  // The form shows what will be stored: the server capitalises on save, so a
  // box that stayed mixed-case would promise something the register will not keep.
  const capsOn = capitalNamesOn(currentShop);
  useAddNew({ patient: (isLabEnabled(currentShop) || hospital) && (() => setEditing({ name: "" })) });

  if (!isLabEnabled(currentShop) && !hospital) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        Lab tests are turned off. Enable them in Settings → {businessWords().tab}.
      </div>
    );
  }

  const patientList = (
    <>
      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder={hospital ? "Search by name, MR number, Cath ID or phone" : "Search by name or phone"}
          aria-label="Search patients"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setParams(e.target.value); }}
          className="ps-9"
        />
      </div>

      <BulkActionBar
        selectedCount={sel.count}
        onClear={sel.clear}
        onExport={bulkExport}
        onDelete={canDelete ? bulkDelete : undefined}
        canDelete={canDelete}
      />

      <Card className="shadow-card overflow-hidden">
        {loading ? <div className="p-12 text-center text-muted-foreground">Loading…</div>
        : items.length === 0 ? (
          <div className="p-16 text-center">
            <HeartPulse className="size-12 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">
              {hospital
                ? "No patients yet — register the first one at the front desk."
                : "No patients yet — they are added at POS when a lab test is sold."}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-sm">No patient matches “{search}”.</div>
        ) : (
          <>
            <div className="px-4 py-2 border-b flex items-center gap-3 bg-muted/20">
              <Checkbox
                checked={sel.allChecked(visibleIds) ? true : sel.someChecked(visibleIds) ? "indeterminate" : false}
                onCheckedChange={(v) => sel.setAll(visibleIds, !!v)}
                aria-label="select all"
              />
              <span className="text-xs text-muted-foreground">Select</span>
            </div>
            <ul className="divide-y">
              {visible.map((p) => (
                <li key={p.id} className={`px-4 py-2.5 flex items-center justify-between gap-2 even:bg-muted/25 hover:bg-muted/50 ${sel.has(p.id) ? "!bg-primary/5" : ""}`}>
                  <Checkbox
                    checked={sel.has(p.id)}
                    onCheckedChange={(v) => sel.toggle(p.id, !!v)}
                    aria-label={`select ${p.name}`}
                  />
                  <button className="flex-1 text-start min-w-0" onClick={() => setDetails(p)}>
                    <div className="font-medium flex items-center gap-2">
                      {p.mr_no && <span className="font-mono text-xs text-muted-foreground shrink-0">{p.mr_no}</span>}
                      <span className="truncate">{p.name}</span>
                      {p.cath_id && <Badge variant="outline" className="shrink-0 font-mono">{p.cath_id}</Badge>}
                      {!!p.balance && (
                        <Badge variant={p.balance > 0 ? "destructive" : "secondary"} className="shrink-0">
                          {p.balance > 0 ? "Owes" : "Credit"} {formatMoney(Math.abs(p.balance), currentShop?.currency)}
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {[
                        p.phone,
                        [p.age, p.gender].filter(Boolean).join(" / "),
                        p.doctor_name,
                        p.address_name,
                      ].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </button>
                  <RowActions
                    actions={[
                      { label: "Details", icon: Eye, onClick: () => setDetails(p) },
                      { label: "Give token", icon: Ticket, onClick: () => api.giveToken?.(p.id, p.doctor_id), hidden: !givesTokens },
                      { label: "Start consultation", icon: NotebookPen, onClick: () => askDoctor(p), hidden: !startsVisits },
                      { label: "Visits and history", icon: History, onClick: () => api.consult?.open(`patient=${p.id}`), hidden: !seesHistory },
                      { label: "Patient page login", icon: KeyRound, onClick: () => setLoginFor(p.id), hidden: !givesLogins },
                      { label: "Share app login", icon: Smartphone, onClick: () => setSharing({ kind: "patient", id: p.id, name: p.name }), hidden: !sharesLogins },
                      { label: "Ledger account", icon: BookText, onClick: () => api.openLedger?.(p.party_id!, p.name), hidden: !p.party_id || !api.openLedger },
                      { label: "Edit", icon: Edit2, onClick: () => setEditing(p) },
                      {
                        label: "Issue cath ID",
                        icon: Hash,
                        onClick: () => issueCath(p),
                        hidden: !hospital || !!p.cath_id,
                      },
                      { label: "Delete", icon: Trash2, onClick: () => remove(p.id), destructive: true, hidden: !canDelete },
                    ]}
                  />
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </Card>
    </>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <HeartPulse className="size-7 text-primary" /> Patients
          </h1>
          <p className="text-muted-foreground mt-1">
            {hospital
              ? `${items.length} patient(s) — the hospital register, kept apart from customers.`
              : `${items.length} patient(s) — the lab register, kept apart from customers.`}
          </p>
        </div>
        <Button onClick={() => setEditing({ name: "" })} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">
          <Plus className="size-4 mr-2" /> Add patient
        </Button>
      </header>

      {hospital ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="patients"><HeartPulse className="size-4 me-2" /> Patients</TabsTrigger>
            <TabsTrigger value="doctors"><Stethoscope className="size-4 me-2" /> Doctors</TabsTrigger>
            <TabsTrigger value="areas"><MapPin className="size-4 me-2" /> Areas</TabsTrigger>
          </TabsList>
          <TabsContent value="patients" className="space-y-6 mt-4">{patientList}</TabsContent>
          <TabsContent value="doctors" className="mt-4">
            <DoctorsRegister api={api.doctors} canEdit={canEditRegisters} onChanged={loadRegisters} />
          </TabsContent>
          <TabsContent value="areas" className="mt-4">
            <NameRegister
              noun="area"
              plural="areas"
              placeholder="Town or area"
              canEdit={canEditRegisters}
              api={{
                list: api.areas.list,
                save: async (i) => { const r = await api.areas.save(i); if (r.ok) loadRegisters(); return r; },
                setArchived: async (id, a) => { const r = await api.areas.setArchived(id, a); if (r.ok) loadRegisters(); return r; },
                remove: async (id) => { const r = await api.areas.remove(id); if (r.ok) loadRegisters(); return r; },
              }}
            />
          </TabsContent>
        </Tabs>
      ) : patientList}

      {sharing && api.personLogin && <ShareLoginDialog api={api.personLogin} person={sharing} onClose={() => setSharing(null)} />}
      {loginFor && api.patientLogin && api.consult && (
        <PatientLoginDialog patientId={loginFor} create={api.patientLogin} printSlip={api.consult.printSlip} onClose={() => setLoginFor(null)} />
      )}
      <Dialog open={!!sending} onOpenChange={(o) => !o && setSending(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Which doctor is {sending?.patient.name} here to see?</DialogTitle></DialogHeader>
          <RegisterSelect value={sending?.doctor} options={working} placeholder="Any doctor"
            onChange={(id) => setSending((s) => (s ? { ...s, doctor: id } : s))} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSending(null)}>Cancel</Button>
            <Button disabled={starting} onClick={() => { const s = sending!; setSending(null); void startVisit(s.patient, s.doctor); }}>Give a number</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent data-add-new="patient" className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit patient" : "New patient"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              {hospital && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><Label>MR number</Label>
                    <Input
                      value={editing.mr_no ?? ""}
                      onChange={(e) => setEditing({ ...editing, mr_no: e.target.value })}
                      placeholder={editing.id ? "" : "Issued automatically on save"}
                      className="font-mono"
                    />
                    <p className="text-xs text-muted-foreground">
                      Leave it empty and the next number is issued. Type one to carry an existing register forward.
                    </p>
                  </div>
                  <div className="space-y-1.5"><Label>Cath ID</Label>
                    <Input
                      value={editing.cath_id ?? ""}
                      onChange={(e) => setEditing({ ...editing, cath_id: e.target.value })}
                      maxLength={40}
                      className="font-mono"
                    />
                    <p className="text-xs text-muted-foreground">
                      {latestCath && <>Latest on the register: <span className="font-mono text-foreground">{latestCath}</span>. </>}
                      Leave it empty if this patient doesn&apos;t need one.
                    </p>
                  </div>
                </div>
              )}
              <div className="space-y-1.5"><Label>Name *</Label>
                <Input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: capitalName(e.target.value, capsOn) })} className={capsOn ? "uppercase" : undefined} /></div>
              {hospital && (
                <div className="space-y-1.5"><Label>Guardian / next of kin</Label>
                  <Input value={editing.guardian_name ?? ""} onChange={(e) => setEditing({ ...editing, guardian_name: capitalName(e.target.value, capsOn) })} className={capsOn ? "uppercase" : undefined} placeholder="Father or husband's name" /></div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Age</Label>
                  <Input value={editing.age ?? ""} onChange={(e) => setEditing({ ...editing, age: e.target.value })} placeholder="e.g. 32" /></div>
                <div className="space-y-1.5"><Label>Sex</Label>
                  <Select value={editing.gender || ""} onValueChange={(v) => setEditing({ ...editing, gender: v })}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5"><Label>Phone</Label>
                <PhoneInput value={editing.phone ?? ""} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></div>
              {hospital && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5"><Label>Treating doctor</Label>
                      <RegisterSelect
                        value={editing.doctor_id}
                        onChange={(id) => setEditing({ ...editing, doctor_id: id })}
                        options={doctors}
                        placeholder="No doctor"
                      /></div>
                    <div className="space-y-1.5"><Label>Area</Label>
                      <RegisterSelect
                        value={editing.address_id}
                        onChange={(id) => setEditing({ ...editing, address_id: id })}
                        options={areas}
                        placeholder="No area"
                      /></div>
                  </div>
                  <div className="space-y-1.5"><Label>Booked for</Label>
                    <Select
                      value={editing.procedure_id || "none"}
                      onValueChange={(v) => setEditing({ ...editing, procedure_id: v === "none" ? null : v })}
                    >
                      <SelectTrigger><SelectValue placeholder="No procedure" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No procedure</SelectItem>
                        {procedures
                          .filter((p) => !p.is_archived || p.id === editing.procedure_id)
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">What they came in for. The procedure actually billed is set on the discharge.</p>
                  </div>
                </>
              )}
              <div className="space-y-1.5"><Label>Notes</Label>
                <Input value={editing.notes ?? ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!details} onOpenChange={(o) => !o && setDetails(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {details?.mr_no && <span className="font-mono text-sm text-muted-foreground">{details.mr_no}</span>}
              {details?.name}
            </DialogTitle>
          </DialogHeader>
          {details && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                <div><span className="text-muted-foreground">Age / Sex:</span> {[details.age, details.gender].filter(Boolean).join(" / ") || "—"}</div>
                <div><span className="text-muted-foreground">Phone:</span> {details.phone || "—"}</div>
                {hospital && (
                  <>
                    <div><span className="text-muted-foreground">Guardian:</span> {details.guardian_name || "—"}</div>
                    <div><span className="text-muted-foreground">Cath ID:</span> {details.cath_id || "—"}</div>
                    <div><span className="text-muted-foreground">Doctor:</span> {details.doctor_name || "—"}</div>
                    <div><span className="text-muted-foreground">Area:</span> {details.address_name || "—"}</div>
                    <div className="col-span-2"><span className="text-muted-foreground">Booked for:</span> {details.procedure_name || "—"}</div>
                  </>
                )}
                <div className="col-span-2"><span className="text-muted-foreground">Notes:</span> {details.notes || "—"}</div>
              </div>
              <div>
                <div className="text-sm font-semibold mb-2">Lab history</div>
                {visits.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No tests yet.</div>
                ) : (
                  <ul className="divide-y border rounded-lg">
                    {visits.map((v) => (
                      <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span className="font-mono">{v.token_number}</span>
                        <span className="flex-1 truncate">{v.test_name}</span>
                        <span className="text-xs text-muted-foreground">{fmtDate(v.created_at)}</span>
                        <Badge variant={v.status === "completed" ? "default" : "secondary"}>{v.status}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditing(details); setDetails(null); }}>Edit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
