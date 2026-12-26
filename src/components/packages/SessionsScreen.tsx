import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Search } from "lucide-react";
import { useShop } from "@/contexts/ShopContext";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/Pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { servicesFor } from "@/lib/hospital-services";
import { localDay, type PackageFilter, type PatientPackageDto, type SessionsApi } from "@/lib/packages";
import { PackageCard } from "./PackageCard";

const FILTERS: { value: PackageFilter; label: string }[] = [
  { value: "due", label: "Due now" }, { value: "open", label: "Sessions left" }, { value: "all", label: "All" },
];

/** Every patient's package: who is due, and who has sessions left. ⚠️ COPIED verbatim to the desktop. */
export function SessionsScreen({ api, openPatient }: { api: SessionsApi; openPatient?: (patientId: string) => void }) {
  const { currentShop, hasPerm } = useShop();
  const [filter, setFilter] = useState<PackageFilter>("open");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PatientPackageDto[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const services = servicesFor(currentShop);

  const load = useCallback(async () => {
    try { setRows(await api.list({ filter, q: q.trim(), today: localDay() })); setProblem(null); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Could not load the sessions."); }
  }, [api, filter, q]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const pager = usePagination(rows ?? [], { key: "sessions", resetDeps: [filter, q] });

  if (!services?.walk_in_procedures) {
    return <div className="p-12 text-center text-muted-foreground">Session packages are sold at the till. The owner can turn on Bill procedures at the till in Settings → Hospital.</div>;
  }
  const sees = !!services.consultations && hasPerm("consultations", "view") && openPatient;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-3xl font-bold"><CalendarClock className="size-7 text-primary" /> Sessions</h1>
        <p className="mt-1 text-muted-foreground">Packages patients have paid for, and the sessions still to do.</p>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sessions" placeholder="Patient, phone, MR number, package or bill" />
        </div>
        <div className="flex gap-1">
          {FILTERS.map((f) => (
            <Button key={f.value} size="sm" className="h-9" variant={filter === f.value && !q.trim() ? "default" : "outline"} aria-pressed={filter === f.value} disabled={!!q.trim()} onClick={() => setFilter(f.value)}>{f.label}</Button>
          ))}
        </div>
      </div>
      <Card className="overflow-hidden shadow-card">
        {problem ? <div className="space-y-3 p-10 text-center"><p className="text-muted-foreground">{problem}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></div>
        : rows === null ? <div className="p-12 text-center text-muted-foreground">Loading…</div>
        : rows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">
            {q.trim() ? "Nothing matches that." : filter === "due" ? "Nobody is due today or earlier." : "No packages yet. Add one under Procedures, then sell it at the till."}
          </div>
        ) : (
          <>
            <div className="divide-y">
              {pager.visible.map((p) => <PackageCard key={p.id} api={api} pack={p} showPatient onOpenPatient={sees ? () => openPatient!(p.patient_id) : undefined} onChanged={() => void load()} />)}
            </div>
            <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} />
          </>
        )}
      </Card>
    </div>
  );
}
