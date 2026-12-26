import { useState } from "react";
import { Repeat } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { vitalsText, type PatientRecordDto, type VisitItemDto } from "@/lib/visits";

type Tab = "visits" | "tests" | "bills" | "stays" | "discharges";

/** One line of a past prescription, as it was written. */
const itemText = (i: VisitItemDto) =>
  [i.name, i.dose, i.days ? `${i.days} days` : null, i.instructions, i.product_id ? null : "outside"].filter(Boolean).join(" · ");

/**
 * A patient's past: visits with what was found and given, lab results, bills
 * and discharges. ⚠️ COPIED verbatim to the desktop.
 */
export function PatientHistory({ record, currentVisitId, currency, onReuse, onOpen }: {
  record: PatientRecordDto;
  currentVisitId?: string | null;
  currency: string;
  /** Copy a past visit's medicines onto the one being written. */
  onReuse?: (items: VisitItemDto[]) => void;
  onOpen: (visitId: string) => void;
}) {
  const visits = record.visits.filter((v) => v.id !== currentVisitId);
  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "visits", label: "Visits", count: visits.length },
    { key: "tests", label: "Lab results", count: record.tests.length },
    { key: "bills", label: "Bills", count: record.bills.length },
    ...(record.stays?.length ? [{ key: "stays" as const, label: "Stays", count: record.stays.length }] : []),
    ...(record.discharges.length ? [{ key: "discharges" as const, label: "Discharges", count: record.discharges.length }] : []),
  ];
  const [tab, setTab] = useState<Tab>("visits");
  const empty = (text: string) => <p className="p-6 text-center text-sm text-muted-foreground">{text}</p>;

  return (
    <div>
      <div className="flex flex-wrap gap-1 border-b p-2" role="tablist" aria-label="Patient history">
        {tabs.map((t) => (
          <Button key={t.key} type="button" role="tab" aria-selected={tab === t.key} size="sm"
            variant={tab === t.key ? "secondary" : "ghost"} onClick={() => setTab(t.key)}>
            {t.label} <span className="ms-1 text-xs text-muted-foreground tabular-nums">{t.count}</span>
          </Button>
        ))}
      </div>

      {tab === "visits" && (visits.length === 0 ? empty("No earlier visits here.") : (
        <ul className="divide-y">
          {visits.map((v) => {
            const medicines = v.items.filter((i) => i.kind === "medicine");
            const others = v.items.filter((i) => i.kind !== "medicine");
            return (
              <li key={v.id} className="space-y-1.5 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-2">
                  <button type="button" className="font-semibold hover:underline" onClick={() => onOpen(v.id)}>{fmtDate(v.created_at)}</button>
                  <span className="text-xs text-muted-foreground">Order {v.number}{v.doctor_name ? ` · ${v.doctor_name}` : ""}</span>
                </div>
                {v.diagnosis && <div className="font-medium">{v.diagnosis}</div>}
                {v.complaint && <div className="text-muted-foreground">{v.complaint}</div>}
                {v.vitals && <div className="text-xs text-muted-foreground">{vitalsText(v.vitals)}</div>}
                {v.notes && <div className="whitespace-pre-wrap">{v.notes}</div>}
                {medicines.length > 0 && <ul className="list-disc ps-5">{medicines.map((i) => <li key={i.id}>{itemText(i)}</li>)}</ul>}
                {others.length > 0 && <div className="text-xs">Ordered: {others.map((i) => i.name).join(", ")}</div>}
                {onReuse && medicines.length > 0 && (
                  <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => onReuse(medicines)}>
                    <Repeat className="me-1 size-3.5" /> Give these again
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ))}

      {tab === "tests" && (record.tests.length === 0 ? empty("No lab tests here yet.") : (
        <ul className="divide-y">
          {record.tests.map((t) => (
            <li key={t.id} className="space-y-1 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{t.test_name}</span>
                <span className="text-xs text-muted-foreground">{fmtDate(t.created_at)}</span>
              </div>
              {t.status !== "completed" ? <Badge variant="secondary">Waiting for results</Badge> : (
                <>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3">
                    {t.results.map((r, n) => (
                      <div key={n} className="contents">
                        <dt className="text-muted-foreground">{r.name}</dt>
                        <dd className="text-end">
                          <span className="font-medium tabular-nums">{r.value || "—"}</span> {r.unit}
                          {r.normal_range && <span className="ms-1 text-xs text-muted-foreground">({r.normal_range})</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {t.notes && <div className="whitespace-pre-wrap">{t.notes}</div>}
                </>
              )}
            </li>
          ))}
        </ul>
      ))}

      {tab === "bills" && (record.bills.length === 0 ? empty("No bills yet.") : (
        <ul className="divide-y">
          {record.bills.map((b) => (
            <li key={b.id} className="p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{b.receipt_number ? `Bill ${b.receipt_number}` : "Bill"}
                  <span className="ms-2 text-xs font-normal text-muted-foreground">{fmtDate(b.created_at)}</span></span>
                <span className="tabular-nums">{formatMoney(b.total, currency)}</span>
              </div>
              <div className="text-xs text-muted-foreground">{b.lines.join(", ")}</div>
            </li>
          ))}
        </ul>
      ))}

      {tab === "stays" && (
        <ul className="divide-y">
          {(record.stays ?? []).map((s) => (
            <li key={s.id} className="space-y-1 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                {fmtDate(s.admitted_at)} to {s.discharged_at ? fmtDate(s.discharged_at) : "now"}
                {s.status === "admitted" && <Badge>In now</Badge>}
                <span className="text-xs font-normal text-muted-foreground">{[`No. ${s.number}`, s.ward, s.bed && `Bed ${s.bed}`].filter(Boolean).join(" · ")}</span>
              </div>
              {s.reason && <div className="text-muted-foreground">{s.reason}</div>}
              {s.notes.map((n, i) => <div key={i} className="whitespace-pre-wrap"><span className="text-xs text-muted-foreground">{fmtDate(n.created_at)}</span> {n.text}</div>)}
            </li>
          ))}
        </ul>
      )}

      {tab === "discharges" && (
        <ul className="divide-y">
          {record.discharges.map((d) => (
            <li key={d.id} className="p-3 text-sm">
              <div className="font-medium">{d.procedures.join(", ") || "Discharge"}
                <span className="ms-2 text-xs font-normal text-muted-foreground">{fmtDate(d.discharged_at)}{d.number ? ` · ${d.number}` : ""}</span></div>
              {d.notes && <div className="whitespace-pre-wrap text-muted-foreground">{d.notes}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
