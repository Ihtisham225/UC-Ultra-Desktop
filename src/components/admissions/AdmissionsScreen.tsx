import { useCallback, useEffect, useMemo, useState } from "react";
import { BedDouble, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useAddNew } from "@/hooks/useAddNew";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/Pagination";
import { PatientPicker, type PatientLite } from "@/components/PatientPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtDate } from "@/lib/date-format";
import { servicesFor } from "@/lib/hospital-services";
import { placeText, STAY_LABEL, stayDay, type AdmissionsApi, type StayPatch, type StayRowDto } from "@/lib/admissions";
import type { ScreenNav } from "@/lib/screen-nav";
import { StayFields } from "./StayFields";
import { StayPage } from "./StayPage";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const EMPTY: StayPatch = { doctor_id: null, ward: null, bed: null, reason: null };

/**
 * Who is in the hospital now, and everyone who was. `?stay=` opens one,
 * `?admit=<patient>&visit=<consultation>` starts admitting that patient.
 * ⚠️ COPIED verbatim to the desktop.
 */
export function AdmissionsScreen({ api, nav }: { api: AdmissionsApi; nav: ScreenNav }) {
  const { currentShop } = useShop();
  const stay = useMemo(() => new URLSearchParams(nav.query).get("stay"), [nav.query]);
  if (!servicesFor(currentShop)?.admission_records) {
    return <div className="p-12 text-center text-muted-foreground">Ward records are off. The owner can turn them on in Settings → Hospital.</div>;
  }
  return stay
    ? <StayPage key={stay} api={api} id={stay} onBack={() => nav.setQuery("")} />
    : <StayList api={api} nav={nav} />;
}

function StayList({ api, nav }: { api: AdmissionsApi; nav: ScreenNav }) {
  const { hasPerm } = useShop();
  const params = useMemo(() => new URLSearchParams(nav.query), [nav.query]);
  const asked = params.get("admit"), fromVisit = params.get("visit");
  const [view, setView] = useState<"in" | "past">("in");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<StayRowDto[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const canAdmit = hasPerm("discharge", "create");
  const admitting = canAdmit && (opened || !!asked);

  const load = useCallback(async () => {
    try { setRows(await api.list({ view, q: q.trim() })); setProblem(null); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Could not load the admissions."); }
  }, [api, view, q]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useAddNew({ admission: canAdmit && (() => setOpened(true)) });
  const pager = usePagination(rows ?? [], { key: "admissions", resetDeps: [view, q] });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold"><BedDouble className="size-7 text-primary" /> Admissions</h1>
          <p className="mt-1 text-muted-foreground">Patients in the hospital, from the day they came in to the day they leave.</p>
        </div>
        {canAdmit && <Button onClick={() => setOpened(true)} className="bg-gradient-primary text-primary-foreground hover:opacity-90"><Plus className="me-2 size-4" /> Admit a patient</Button>}
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search admissions" placeholder="Patient, MR number, ward, bed or doctor" />
        </div>
        <div className="flex gap-1">
          {(["in", "past"] as const).map((v) => (
            <Button key={v} size="sm" className="h-9" variant={view === v ? "default" : "outline"} aria-pressed={view === v} onClick={() => { setView(v); setRows(null); }}>{v === "in" ? "In now" : "Past"}</Button>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden shadow-card">
        {problem ? <div className="space-y-3 p-10 text-center"><p className="text-muted-foreground">{problem}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></div>
        : rows === null ? <div className="p-12 text-center text-muted-foreground">Loading…</div>
        : rows.length === 0 ? <div className="p-14 text-center text-muted-foreground">{q.trim() ? "Nobody matches that." : view === "in" ? "Nobody is admitted." : "No past admissions."}</div>
        : (
          <>
            <ul className="divide-y">
              {pager.visible.map((s) => (
                <li key={s.id}>
                  <button type="button" className="flex w-full items-center gap-4 px-4 py-3 text-start hover:bg-muted/50" onClick={() => nav.setQuery(`stay=${s.id}`)}>
                    <span className="w-28 shrink-0 text-sm font-semibold [overflow-wrap:anywhere]">{placeText(s) || <span className="font-normal text-muted-foreground">No bed</span>}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.patient.name}
                        <span className="ms-2 text-xs font-normal text-muted-foreground">{[s.patient.mr_no, [s.patient.age, s.patient.gender].filter(Boolean).join(" / "), s.patient.phone].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">{[s.doctor_name, s.reason].filter(Boolean).join(" · ") || `Admission ${s.number}`}</span>
                    </span>
                    <span className="shrink-0 text-end text-sm">
                      {s.status === "admitted" ? <span className="font-medium">Day {stayDay(s.admitted_at)}</span> : <Badge variant={s.status === "cancelled" ? "outline" : "secondary"}>{STAY_LABEL[s.status]}</Badge>}
                      <span className="block text-xs text-muted-foreground">{fmtDate(s.admitted_at)}{s.discharged_at && s.status === "discharged" ? ` to ${fmtDate(s.discharged_at)}` : ""}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
          </>
        )}
      </Card>
      {admitting && (
        <AdmitDialog api={api} patientId={asked} visitId={fromVisit}
          onClose={() => { setOpened(false); if (asked) nav.setQuery(""); }}
          onDone={(id) => { setOpened(false); nav.setQuery(`stay=${id}`); }} />
      )}
    </div>
  );
}

function AdmitDialog({ api, patientId, visitId, onClose, onDone }: {
  api: AdmissionsApi; patientId: string | null; visitId: string | null; onClose: () => void; onDone: (id: string) => void;
}) {
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [draft, setDraft] = useState<StayPatch>(EMPTY);
  const [form, setForm] = useState<Awaited<ReturnType<AdmissionsApi["formData"]>> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stale = false;
    api.formData(patientId).then((f) => { if (stale) return; setForm(f); if (f.patient) setPatient(f.patient); })
      .catch((e) => { if (!stale) toast.error(e instanceof Error ? e.message : "Could not load the form."); });
    return () => { stale = true; };
  }, [api, patientId]);

  const save = async () => {
    if (busy) return;
    if (!patient) return toast.error("Choose the patient first");
    setBusy(true);
    try {
      const res = await api.admit({ patient_id: patient.id, ...draft, visit_id: patient.id === patientId ? visitId : null });
      if (!res.ok) return void toast.error(failure(res));
      toast.success(`${patient.name} is admitted, no. ${res.number}`);
      onDone(res.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not admit the patient."); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-add-new="admission" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Admit a patient</DialogTitle>
          <DialogDescription>Everything until they leave goes on this one record.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Patient</Label><PatientPicker value={patient} onChange={setPatient} /></div>
          <StayFields form={form} value={draft} onChange={setDraft} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={busy || !patient}>{busy ? "Saving…" : "Admit"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
