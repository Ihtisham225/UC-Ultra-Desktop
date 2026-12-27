import { useCallback, useEffect, useState } from "react";
import { Hourglass, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { inTurn, onListOf, queueState, waitedWords, waitingFor, type QueueDto, type VisitRowDto, type VisitsApi } from "@/lib/visits";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const EVERY = 45_000;

/**
 * Who is waiting now. A doctor's own login opens on their patients and on those
 * no doctor was named for; anyone else sees the whole room. Nothing is drawn
 * while nobody waits.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function WaitingList({ api, onOpen }: { api: VisitsApi; onOpen: (visitId: string) => void }) {
  const { currentShop, hasPerm } = useShop();
  const [queue, setQueue] = useState<QueueDto | null>(null);
  const [now, setNow] = useState(0);
  const [everyone, setEveryone] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const mayCall = hasPerm("consultations", "create") || hasPerm("consultations", "edit");
  const shopId = currentShop?.id;

  const load = useCallback(async () => {
    try {
      const q = await api.queue();
      setQueue(q);
      setNow(Date.now());
    } catch {
      // The list under this one says when the line is down.
    }
  }, [api]);
  useEffect(() => {
    if (!shopId) return;
    // Asked for only while someone is looking at it.
    const look = () => { if (document.visibilityState === "visible") void load(); };
    const first = setTimeout(look, 0);
    const t = setInterval(look, EVERY);
    window.addEventListener("focus", look);
    return () => { clearTimeout(first); clearInterval(t); window.removeEventListener("focus", look); };
  }, [load, shopId]);

  if (!queue?.rows.length) return null;
  const mine = queue.me && (queue.own_only || !everyone) ? queue.me.id : null;
  const waiting = waitingFor(queue.rows, mine);
  const inside = queue.rows.filter((r) => queueState(r) === "in" && (!mine || r.doctor_id === mine));
  const ours = queue.rows.filter((r) => onListOf(r, mine)).sort(inTurn);
  const unpaid = ours.filter((r) => queueState(r) === "waiting" && r.fee_due);
  const out = ours.filter((r) => queueState(r) === "tests" && !waiting.includes(r));
  const elsewhere = queue.rows.filter((r) => !onListOf(r, mine)).length;

  const call = async (v: VisitRowDto) => {
    if (busy) return;
    setBusy(v.id);
    try {
      const res = await api.call(v.id);
      if (!res.ok) { toast.error(failure(res)); return void load(); }
      onOpen(v.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not call the patient.");
    } finally {
      setBusy(null);
    }
  };

  const missing = async (v: VisitRowDto) => {
    if (busy || !api.notHere) return;
    setBusy(v.id);
    try {
      const res = await api.notHere(v.id);
      if (!res.ok) toast.error(failure(res));
      else toast.success(`${v.patient_name} goes after those still waiting`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not move the patient.");
    } finally {
      setBusy(null);
      void load();
    }
  };

  /** What the doctor needs to know about someone before calling them. */
  const status = (v: VisitRowDto): string => {
    const s = queueState(v), p = v.progress;
    if (s === "in") return `With ${v.doctor_name ?? "the doctor"}`;
    if (s === "tests" && !v.ready) return `Out for tests${p?.total ? `, ${p.done} of ${p.total} back` : ""}`;
    return [v.ready ? "Results ready" : v.skipped ? "Called, not found" : waitedWords(v.created_at, now), v.doctor_name ?? "any doctor"].join(" · ");
  };

  const row = (v: VisitRowDto) => {
    const isIn = queueState(v) === "in";
    return (
      <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-start" onClick={() => onOpen(v.id)}>
          <span className="w-9 shrink-0 text-lg sm:w-16 font-bold tabular-nums">{v.token_number ?? v.number}</span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{v.patient_name}
              <span className="ms-2 text-xs font-normal text-muted-foreground">{[[v.patient_age, v.patient_gender].filter(Boolean).join(" / "), v.token_number ? `order ${v.number}` : null].filter(Boolean).join(" · ")}</span>
              {v.urgent && <Badge variant="destructive" className="ms-2">Urgent</Badge>}
            </span>
            <span className="block truncate text-sm text-muted-foreground">
              {status(v)}
            </span>
          </span>
        </button>
        {v.fee_due && !isIn && <span className="text-sm text-muted-foreground">Fee not paid yet</span>}
        {mayCall && isIn && v.token_number && api.notHere && (
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void missing(v)}>Not here</Button>
        )}
        {mayCall && !isIn && !v.fee_due && (queueState(v) === "waiting" || v.ready) && (
          <Button size="sm" variant={v.id === waiting[0]?.id ? "default" : "outline"} disabled={!!busy} onClick={() => void call(v)}>
            <UserRoundCheck className="me-2 size-4" /> {busy === v.id ? "Calling…" : "Call in"}
          </Button>
        )}
      </li>
    );
  };

  return (
    <Card className="overflow-hidden shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <Hourglass className="size-4 text-primary" />
        <h2 className="font-semibold">{waiting.length ? `${waiting.length} waiting` : "Nobody waiting"}</h2>
        {queue.me && !queue.own_only && (
          <div className="ms-auto flex gap-1">
            <Button size="sm" className="h-8" aria-pressed={!everyone} variant={everyone ? "outline" : "default"} onClick={() => setEveryone(false)}>My patients</Button>
            <Button size="sm" className="h-8" aria-pressed={everyone} variant={everyone ? "default" : "outline"} onClick={() => setEveryone(true)}>Everyone</Button>
          </div>
        )}
      </div>
      {waiting.length + inside.length + unpaid.length + out.length > 0 ? (
        <ul className="max-h-96 divide-y overflow-y-auto">{inside.map(row)}{waiting.map(row)}{unpaid.map(row)}{out.map(row)}</ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{elsewhere} with or waiting for other doctors.</p>
      )}
    </Card>
  );
}
