/**
 * Settings → Numbering: every numbered sequence (bills, returns, supplier
 * returns, ledger payment receipts, purchase and delivery orders), each set
 * ONCE. A sequence that has numbered anything is locked for good, like an
 * accounting book — see lib/numbering-locks. The server refuses a change too.
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `api`.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SEQUENCE_INFO, shownPrefix, type LockableSequence, type SequenceState } from "@/lib/numbering-locks";

export interface NumberingApi {
  load: () => Promise<SequenceState[]>;
  /** `next: null` = carry on from wherever the counter is. */
  lock: (seq: LockableSequence, input: { prefix: string; next: number | null }) => Promise<{ ok: boolean; error?: string }>;
}

export function NumberingSettings({ api, disabled = false }: { api: NumberingApi; disabled?: boolean }) {
  const [rows, setRows] = useState<SequenceState[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try { setRows(await api.load()); } catch { setFailed(true); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  if (failed) {
    return (
      <div className="rounded-lg border p-3 text-sm text-muted-foreground">
        Couldn&apos;t load the numbering. <button type="button" className="underline" onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!rows) return <div className="rounded-lg border p-3 text-sm text-muted-foreground">Loading numbering…</div>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Bills, returns, payment receipts and orders each count up on their own. You can set a prefix and where
        each one starts <b>once</b>: the moment it numbers its first slip it locks for good, so no number is ever
        handed out twice or skipped. Ones you have already used are locked.
      </p>
      {rows.map((r) => (
        <SequenceRow key={`${r.seq}:${r.prefix ?? ""}:${r.next}:${r.locked}`} row={r} api={api} disabled={disabled} onLocked={load} />
      ))}
    </div>
  );
}

function SequenceRow({ row, api, disabled, onLocked }: {
  row: SequenceState; api: NumberingApi; disabled: boolean; onLocked: () => void;
}) {
  const info = SEQUENCE_INFO[row.seq];
  const savedPrefix = shownPrefix(row);
  const [prefix, setPrefix] = useState(savedPrefix);
  const [next, setNext] = useState(String(row.next));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (row.locked) {
    return (
      <div className="rounded-lg border p-3 space-y-1">
        <Label className="flex items-center gap-1.5"><Lock className="size-3.5 text-muted-foreground" /> {info.label}</Label>
        <p className="text-sm">Next {info.noun} will be <b>{`${savedPrefix}${row.next}`}</b>.</p>
        <p className="text-xs text-muted-foreground">
          Locked, so the prefix and the count can&apos;t be changed. They keep counting up by themselves.
        </p>
      </div>
    );
  }

  const number = /^\d{1,8}$/.test(next.trim()) ? parseInt(next, 10) : 0;
  const example = `${prefix.trim()}${number}`;
  const id = `num-${row.seq}`;

  const save = async () => {
    setBusy(true);
    const res = await api.lock(row.seq, {
      prefix: prefix.trim(),
      // Untouched: anything numbered since this page opened moved the counter
      // on, and sending the old figure back would hand out its number again.
      next: number === row.next ? null : number,
    }).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : undefined }));
    setBusy(false);
    setAsking(false);
    if (!res.ok) { toast.error(res.error || `Couldn't save the ${info.label.toLowerCase()}`); onLocked(); return; }
    toast.success(`${info.label} set and locked`);
    onLocked();
  };

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <Label>{info.label}</Label>
      <div className="grid grid-cols-2 gap-3 max-w-md">
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor={`${id}-prefix`}>Prefix (optional)</Label>
          <Input id={`${id}-prefix`} value={prefix} maxLength={12} onChange={(e) => setPrefix(e.target.value)} placeholder="none" disabled={disabled || busy} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor={`${id}-next`}>Next number</Label>
          <Input id={`${id}-next`} type="number" min="1" step="1" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value)} placeholder="1" disabled={disabled || busy} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {!disabled && (
          <Button type="button" variant="outline" size="sm" disabled={busy || number < 1} onClick={() => setAsking(true)}>
            <Lock className="size-3.5 me-1.5" /> Set and lock
          </Button>
        )}
        <p className="text-[11px] text-muted-foreground">
          {(number !== row.next || prefix.trim() !== savedPrefix) && number > 0 && (
            <span className="text-warning font-medium">Not saved yet. </span>
          )}
          {number < 1 ? "Type the next number, 1 or higher." : <>Next {info.noun} will be <b>{example}</b>. It locks by itself once it is used.</>}
        </p>
      </div>

      <AlertDialog open={asking} onOpenChange={(o) => { if (!busy) setAsking(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lock the {info.label.toLowerCase()}?</AlertDialogTitle>
            <AlertDialogDescription>
              The next {info.noun} will be <b>{example}</b> and they count up from there. You won&apos;t be able to
              change the prefix or the number afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Go back</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void save(); }}>Set and lock</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
