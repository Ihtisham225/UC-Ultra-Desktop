"use client";

import { FlaskConical } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { PatientRecordDto } from "@/lib/visits";

/**
 * What came back from the tests ordered on this visit, above what the doctor is
 * writing. ⚠️ COPIED verbatim to the desktop.
 */
export function TodaysResults({ tests }: { tests: PatientRecordDto["tests"] }) {
  if (!tests.length) return null;
  const back = tests.filter((t) => t.status === "completed").length;
  return (
    <Card className="overflow-hidden shadow-card">
      <h2 className="flex items-center gap-2 border-b px-4 py-2.5 font-semibold">
        <FlaskConical className="size-4 text-primary" /> Results for this visit
        <span className="ms-auto text-sm font-normal text-muted-foreground">{back === tests.length ? "All back" : `${back} of ${tests.length} back`}</span>
      </h2>
      <div className="grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
        {tests.map((t) => (
          <section key={t.id} className="text-sm">
            <h3 className="font-semibold">{t.test_name}</h3>
            {t.status !== "completed" ? <p className="text-muted-foreground">Waiting for the lab</p> : (
              <>
                <dl className="mt-1 space-y-1">
                  {t.results.map((r, n) => (
                    <div key={n} className="flex items-baseline justify-between gap-3">
                      <dt className="min-w-0 text-muted-foreground">{r.name}</dt>
                      <dd className="shrink-0 text-end">
                        <span className="font-semibold tabular-nums">{r.value || "—"}</span> {r.unit}
                        {r.normal_range && <span className="ms-1 text-xs text-muted-foreground">({r.normal_range})</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
                {t.notes && <p className="mt-1 whitespace-pre-wrap">{t.notes}</p>}
              </>
            )}
          </section>
        ))}
      </div>
    </Card>
  );
}
