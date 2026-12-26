import { useCallback, useEffect, useState } from "react";
import { Hourglass, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { onListOf, queueState, waitedWords, waitingFor, type QueueDto, type VisitRowDto, type VisitsApi } from "@/lib/visits";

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
  const mine = queue.me && !everyone ? queue.me.id : null;
  const waiting = waitingFor(queue.rows, mine);
  const inside = queue.rows.filter((r) => queueState(r) === "in" && (!mine || r.doctor_id === mine));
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

  const row = (v: VisitRowDto) => {
    const isIn = queueState(v) === "in";
    return (
      <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-start" onClick={() => onOpen(v.id)}>
          <span className="w-9 shrink-0 text-lg sm:w-16 font-bold tabular-nums">{v.number}</span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{v.patient_name}
              <span className="ms-2 text-xs font-normal text-muted-foreground">{[v.patient_age, v.patient_gender].filter(Boolean).join(" / ")}</span>
            </span>
            <span className="block truncate text-sm text-muted-foreground">
              {isIn ? `With ${v.doctor_name ?? "the doctor"}` : `${waitedWords(v.created_at, now)} · ${v.doctor_name ?? "any doctor"}`}
            </span>
          </span>
        </button>
        {mayCall && !isIn && (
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
        {queue.me && (
          <div className="ms-auto flex gap-1">
            <Button size="sm" className="h-8" aria-pressed={!everyone} variant={everyone ? "outline" : "default"} onClick={() => setEveryone(false)}>My patients</Button>
            <Button size="sm" className="h-8" aria-pressed={everyone} variant={everyone ? "default" : "outline"} onClick={() => setEveryone(true)}>Everyone</Button>
          </div>
        )}
      </div>
      {waiting.length + inside.length > 0 ? (
        <ul className="max-h-96 divide-y overflow-y-auto">{inside.map(row)}{waiting.map(row)}</ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{elsewhere} with or waiting for other doctors.</p>
      )}
    </Card>
  );
}
