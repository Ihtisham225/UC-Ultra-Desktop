import { useCallback, useEffect, useMemo, useState } from "react";
import { NotebookPen, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useAddNew } from "@/hooks/useAddNew";
import { usePagination } from "@/hooks/usePagination";
import { DateRangeFilter, quickRange } from "@/components/DateRangeFilter";
import { Pagination } from "@/components/Pagination";
import { PatientPicker, type PatientLite } from "@/components/PatientPicker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { startRange } from "@/lib/default-range";
import { fmtDate, fmtTime } from "@/lib/date-format";
import { servicesFor } from "@/lib/hospital-services";
import type { ScreenNav } from "@/lib/screen-nav";
import { lastDoctor, ORDER_STATE_LABEL, type OrderState, type VisitRowDto, type VisitsApi } from "@/lib/visits";
import { WaitingList } from "./WaitingList";
import { OrderStateBadge } from "./OrderStateBadge";
import { VisitPage } from "./VisitPage";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const STATES: OrderState[] = ["not_billed", "part", "billed"];

/**
 * Consultations: the day's visits, and through `?visit=` / `?patient=` the
 * doctor's own page for one of them. ⚠️ COPIED verbatim to the desktop.
 */
export function VisitsScreen({ api, nav }: { api: VisitsApi; nav: ScreenNav }) {
  const { currentShop } = useShop();
  const params = useMemo(() => new URLSearchParams(nav.query), [nav.query]);
  const visitId = params.get("visit"), patientId = params.get("patient");

  if (!servicesFor(currentShop)?.consultations) {
    return <div className="p-12 text-center text-muted-foreground">Consultations are off. The owner can turn them on in Settings → Hospital.</div>;
  }
  if (visitId || patientId) {
    return (
      <VisitPage
        // A fresh page for each, so nothing written for one patient can carry over to another.
        key={visitId ?? patientId}
        api={api} visitId={visitId} patientId={patientId}
        onOpen={(id) => nav.setQuery(`visit=${id}`)}
        onBack={() => nav.setQuery("")}
      />
    );
  }
  return <VisitList api={api} nav={nav} />;
}

function VisitList({ api, nav }: { api: VisitsApi; nav: ScreenNav }) {
  const { currentShop, hasPerm } = useShop();
  const [range, setRange] = useState(() => startRange(quickRange("today")));
  const [q, setQ] = useState("");
  const [state, setState] = useState<OrderState | null>(null);
  const [rows, setRows] = useState<VisitRowDto[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [busy, setBusy] = useState(false);
  const canStart = hasPerm("consultations", "create");

  const load = useCallback(async () => {
    try {
      setRows(await api.list({
        from: range.from ? new Date(`${range.from}T00:00:00`).toISOString() : null,
        to: range.to ? new Date(`${range.to}T23:59:59.999`).toISOString() : null,
        q: q.trim(),
      }));
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not load the consultations.");
    }
  }, [api, range, q]);
  useEffect(() => {
    if (!currentShop) return;
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q, currentShop]);

  useAddNew({ visit: canStart && (() => setStarting(true)) });

  const shown = (rows ?? []).filter((r) => !state || r.state === state);
  const pager = usePagination(shown, { key: "visits", resetDeps: [range, q, state] });

  const start = async () => {
    if (!patient || busy) return;
    setBusy(true);
    try {
      const res = await api.start({ patient_id: patient.id, doctor_id: lastDoctor(), in_room: true });
      if (!res.ok) return void toast.error(failure(res));
      if (res.existing) toast.info(`Carrying on with today's order ${res.number}`);
      nav.setQuery(`visit=${res.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the consultation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold"><NotebookPen className="size-7 text-primary" /> Consultations</h1>
          <p className="mt-1 text-muted-foreground">Each visit has an order number. The patient shows it at your lab and pharmacy.</p>
        </div>
        <Button onClick={() => setStarting(true)} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
          <Plus className="me-2 size-4" /> {canStart ? "New consultation" : "Open a patient"}
        </Button>
      </header>

      <WaitingList api={api} onOpen={(id) => nav.setQuery(`visit=${id}`)} />

      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search consultations"
            placeholder="Order number, patient name, phone or MR number" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {q.trim()
            ? <p className="text-sm text-muted-foreground">Searching every date.</p>
            : <DateRangeFilter from={range.from} to={range.to} onChange={setRange} />}
          <div className="flex flex-wrap gap-1">
            {STATES.map((s) => (
              <Button key={s} type="button" size="sm" className="h-8" aria-pressed={state === s} variant={state === s ? "default" : "outline"} onClick={() => setState(state === s ? null : s)}>
                {ORDER_STATE_LABEL[s]}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <Card className="overflow-hidden shadow-card">
        {problem ? (
          <div className="space-y-3 p-10 text-center"><p className="text-muted-foreground">{problem}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></div>
        ) : rows === null ? <div className="p-12 text-center text-muted-foreground">Loading…</div>
        : shown.length === 0 ? (
          <div className="p-14 text-center text-muted-foreground">
            {q.trim() ? "No consultation matches that." : state ? "None in these dates." : "No consultations in these dates."}
          </div>
        ) : (
          <>
            <ul className="divide-y">
              {pager.visible.map((v) => (
                <li key={v.id}>
                  <button type="button" className="flex w-full items-center gap-4 px-4 py-3 text-start hover:bg-muted/50" onClick={() => nav.setQuery(`visit=${v.id}`)}>
                    <span className="w-20 shrink-0 text-lg font-bold tabular-nums">{v.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{v.patient_name}
                        <span className="ms-2 text-xs font-normal text-muted-foreground">
                          {[v.patient_mr_no, [v.patient_age, v.patient_gender].filter(Boolean).join(" / "), v.patient_phone].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {[v.doctor_name, v.diagnosis, [
                          v.medicines && `${v.medicines} medicine${v.medicines === 1 ? "" : "s"}`,
                          v.tests && `${v.tests} test${v.tests === 1 ? "" : "s"}`,
                          v.procedures && `${v.procedures} procedure${v.procedures === 1 ? "" : "s"}`,
                        ].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Nothing written yet"}
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <OrderStateBadge state={v.state} />
                      <span className="mt-1 block text-xs text-muted-foreground">{fmtDate(v.created_at)} {fmtTime(v.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
          </>
        )}
      </Card>

      <Dialog open={starting} onOpenChange={(o) => { setStarting(o); if (!o) setPatient(null); }}>
        <DialogContent data-add-new="visit" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Who is the patient?</DialogTitle>
            <DialogDescription>Find them by name or phone, or add a new one.</DialogDescription>
          </DialogHeader>
          <PatientPicker value={patient} onChange={setPatient} />
          <DialogFooter>
            <Button variant="outline" disabled={!patient} onClick={() => patient && nav.setQuery(`patient=${patient.id}`)}>See history only</Button>
            {canStart && <Button disabled={!patient || busy} onClick={() => void start()}>{busy ? "Starting…" : "Start consultation"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
