
/**
 * Till closing: one card per cash drawer (open it, or count and close it) and
 * the closings so far. Shared by both apps; each passes its own `api`.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Calculator, Eye, Loader2, LockKeyhole, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RowActions } from "@/components/RowActions";
import { useConfirm } from "@/components/ConfirmDialog";
import { formatMoney } from "@/lib/format";
import { fmtDateTime } from "@/lib/date-format";
import { buildDocHtml, type DocShop } from "@/lib/doc-html";
import { printReceipt } from "@/lib/print-receipt";
import {
  countTotal, differenceText, notesFor, tillClosingDoc,
  type TillClosingApi, type TillClosingDto, type TillState,
} from "@/lib/till-closing";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const diffClass = (n: number) => (Math.abs(n) < 0.01 ? "text-success" : n < 0 ? "text-destructive" : "text-amber-600");
const OWNER = "__owner__";

export function TillClosingScreen({ api, shop, can }: {
  api: TillClosingApi;
  shop: DocShop & { currency: string };
  can: { create: boolean; remove: boolean };
}) {
  const cur = shop.currency;
  const money = (n: number) => formatMoney(n, cur);
  const [state, setState] = useState<TillState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [opening, setOpening] = useState<Record<string, string>>({});
  const [closing, setClosing] = useState<TillClosingDto | null>(null);
  const [viewing, setViewing] = useState<TillClosingDto | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    try { setState(await api.load()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the tills")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const print = (c: TillClosingDto) => void printReceipt("payment", buildDocHtml(tillClosingDoc(c, cur), shop));

  const openTill = async (id: string, suggested: number) => {
    setBusy(true);
    try {
      const typed = opening[id];
      const r = await api.open({ account_id: id, opening_cash: typed === undefined ? suggested : num(typed) });
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Till opened");
      setOpening((o) => { const n = { ...o }; delete n[id]; return n; });
      await load();
    } catch (e) { toast.error(message(e, "Could not open the till")); } finally { setBusy(false); }
  };

  const undo = async (c: TillClosingDto) => {
    const ok = await confirm({
      title: `Undo ${c.number}?`,
      description: "The count is removed, and any correction or cash taken out with it goes back into the account.",
      confirmLabel: "Undo",
    });
    if (!ok) return;
    try {
      const r = await api.remove(c.id);
      if (!r.ok) return void toast.error(failure(r));
      toast.success(`${c.number} undone`);
      await load();
    } catch (e) { toast.error(message(e, "Could not undo it")); }
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Till closing</h1>
        <p className="text-sm text-muted-foreground">Open the till with the cash in it, then count it when the day or shift ends.</p>
      </div>
      {failed && <Card className="p-4 text-sm text-destructive">{failed}</Card>}
      {!state && !failed && <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
      {state && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {state.drawers.map((d) => (
            <Card key={d.id} className="p-4 space-y-3 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">{d.name}</div>
                <span className={`text-xs ${d.open ? "text-success" : "text-muted-foreground"}`}>{d.open ? "Open" : "Closed"}</span>
              </div>
              {d.open ? (
                <>
                  <div className="text-xs text-muted-foreground">Since {fmtDateTime(d.open.opened_at)} · {d.open.opened_by}</div>
                  <div className="flex justify-between text-sm"><span>Opening cash</span><span className="tabular-nums">{money(d.open.opening_cash)}</span></div>
                  {d.open.breakdown?.map((l) => (
                    <div key={l.key} className="flex justify-between text-sm text-muted-foreground"><span>{l.label}</span><span className="tabular-nums">{money(l.amount)}</span></div>
                  ))}
                  {d.open.expected != null && (
                    <div className="flex justify-between font-semibold border-t pt-2"><span>Should be in the till</span><span className="tabular-nums">{money(d.open.expected)}</span></div>
                  )}
                  <div className="flex gap-2">
                    {can.create && <Button className="flex-1" onClick={() => setClosing(d.open)}><LockKeyhole className="size-4 me-1.5" /> Count and close</Button>}
                    {can.remove && <Button variant="outline" size="icon" title="Undo this opening" aria-label="Undo this opening" onClick={() => void undo(d.open!)}><RotateCcw className="size-4" /></Button>}
                  </div>
                </>
              ) : can.create ? (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void openTill(d.id, d.suggested); }}>
                  <Label htmlFor={`open-${d.id}`}>Cash in the drawer now</Label>
                  <Input id={`open-${d.id}`} type="number" min="0" step="0.01" inputMode="decimal"
                    value={opening[d.id] ?? String(d.suggested || "")} placeholder="0"
                    onChange={(e) => setOpening((o) => ({ ...o, [d.id]: e.target.value }))} onFocus={(e) => e.currentTarget.select()} />
                  <Button type="submit" className="w-full" disabled={busy}>Open the till</Button>
                </form>
              ) : <p className="text-sm text-muted-foreground">Nobody has opened it yet.</p>}
            </Card>
          ))}
        </div>
      )}
      {state && (
        <Card className="shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b font-semibold">Past closings</div>
          {state.history.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground text-center">Closings show here once a till has been counted.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground"><tr className="border-b">
                  <th className="text-start p-3 font-medium">Closed</th><th className="text-start p-3 font-medium">Till</th><th className="text-start p-3 font-medium">By</th>
                  <th className="text-end p-3 font-medium">Should be</th><th className="text-end p-3 font-medium">Counted</th><th className="text-end p-3 font-medium">Difference</th><th />
                </tr></thead>
                <tbody>
                  {state.history.map((c) => (
                    <tr key={c.id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="p-3 whitespace-nowrap">{fmtDateTime(c.closed_at ?? c.opened_at)}<div className="text-xs text-muted-foreground">{c.number}</div></td>
                      <td className="p-3">{c.account_name}</td>
                      <td className="p-3">{c.closed_by}</td>
                      <td className="p-3 text-end tabular-nums">{money(c.expected ?? 0)}</td>
                      <td className="p-3 text-end tabular-nums">{money(c.counted ?? 0)}</td>
                      <td className={`p-3 text-end tabular-nums font-medium ${diffClass(c.difference ?? 0)}`}>{differenceText(c.difference ?? 0, cur)}</td>
                      <td className="p-2"><RowActions actions={[
                        { label: "Details", icon: Eye, onClick: () => setViewing(c) },
                        { label: "Print", icon: Printer, onClick: () => print(c) },
                        { label: "Undo closing", icon: RotateCcw, onClick: () => void undo(c), destructive: true, hidden: !can.remove },
                      ]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {closing && state && (
        <CloseDialog api={api} closing={closing} state={state} currency={cur} onDismiss={() => setClosing(null)}
          onClosed={(c) => { setClosing(null); setViewing(c); void load(); }} />
      )}
      <Dialog open={!!viewing} onOpenChange={(o) => { if (!o) setViewing(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{viewing?.number} · {viewing?.account_name}</DialogTitle></DialogHeader>
          {viewing && (
            <div className="space-y-1.5 text-sm">
              {tillClosingDoc(viewing, cur).sums!.map((s, i) => (
                <div key={i} className={`flex justify-between ${s.big ? "font-semibold text-base border-t pt-2" : ""} ${s.label === "Difference" ? `font-semibold ${diffClass(viewing.difference ?? 0)}` : ""}`}>
                  <span>{s.label}</span><span className="tabular-nums">{s.value}</span>
                </div>
              ))}
              {viewing.adjusted && <p className="text-xs text-muted-foreground pt-2">The account was changed to match what was counted.</p>}
              {viewing.notes && <p className="pt-2 whitespace-pre-wrap">{viewing.notes}</p>}
            </div>
          )}
          <DialogFooter><Button onClick={() => viewing && print(viewing)}><Printer className="size-4 me-1.5" /> Print</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}

function CloseDialog({ api, closing, state, currency, onDismiss, onClosed }: {
  api: TillClosingApi; closing: TillClosingDto; state: TillState; currency: string;
  onDismiss: () => void; onClosed: (c: TillClosingDto) => void;
}) {
  const money = (n: number) => formatMoney(n, currency);
  const notes = notesFor(currency);
  const [byNote, setByNote] = useState(notes.length > 0);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [total, setTotal] = useState("");
  const [takenOut, setTakenOut] = useState("");
  const [takenTo, setTakenTo] = useState(OWNER);
  const [adjust, setAdjust] = useState(state.sees_expected);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const counted = byNote ? countTotal(counts) : num(total);
  const started = byNote ? Object.values(counts).some((v) => v !== "") : total !== "";
  const diff = closing.expected != null ? Math.round((counted - closing.expected) * 100) / 100 : null;

  const save = async () => {
    if (!started) return void toast.error("Count the drawer first. Type 0 if it is empty.");
    setBusy(true);
    try {
      const r = await api.close({
        id: closing.id, counted,
        denominations: byNote ? Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Math.max(0, Math.floor(num(v)))])) : null,
        taken_out: num(takenOut), taken_to: takenTo === OWNER ? null : takenTo, adjust, notes: note,
      });
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Till closed");
      onClosed(r.closing);
    } catch (e) { toast.error(message(e, "Could not close the till")); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onDismiss(); }}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Count {closing.account_name}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          {notes.length > 0 && (
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={byNote ? "default" : "outline"} onClick={() => setByNote(true)}><Calculator className="size-3.5 me-1.5" /> Count notes</Button>
              <Button type="button" size="sm" variant={byNote ? "outline" : "default"} onClick={() => setByNote(false)}>Type the total</Button>
            </div>
          )}
          {byNote ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {notes.map((n) => (
                <div key={n} className="flex items-center gap-2">
                  <Label htmlFor={`note-${n}`} className="w-12 text-end tabular-nums">{n}</Label>
                  <Input id={`note-${n}`} type="number" min="0" step="1" inputMode="numeric" className="h-8" value={counts[n] ?? ""}
                    onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value }))} />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5"><Label htmlFor="till-total">Cash counted</Label>
              <Input id="till-total" type="number" min="0" step="0.01" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} autoFocus /></div>
          )}
          <div className="rounded-lg bg-muted/50 p-3 space-y-1 text-sm">
            <div className="flex justify-between font-semibold"><span>Counted</span><span className="tabular-nums">{money(counted)}</span></div>
            {closing.expected != null && <div className="flex justify-between"><span>Should be</span><span className="tabular-nums">{money(closing.expected)}</span></div>}
            {diff != null && started && <div className={`flex justify-between font-semibold ${diffClass(diff)}`}><span>Difference</span><span>{differenceText(diff, currency)}</span></div>}
            {closing.expected == null && <p className="text-xs text-muted-foreground">What should be in the till shows after you close it.</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="till-out">Cash taken out (optional)</Label>
              <Input id="till-out" type="number" min="0" step="0.01" inputMode="decimal" value={takenOut} onChange={(e) => setTakenOut(e.target.value)} placeholder="0" /></div>
            {num(takenOut) > 0 && (
              <div className="space-y-1.5"><Label>It went to</Label>
                <Select value={takenTo} onValueChange={setTakenTo}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={OWNER}>The owner took it</SelectItem>
                    {state.accounts.filter((a) => a.id !== closing.account_id).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select></div>
            )}
          </div>
          {num(takenOut) > 0 && <p className="text-xs text-muted-foreground">{money(Math.max(0, counted - num(takenOut)))} stays in the till for the next opening.</p>}
          {state.sees_expected && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={adjust} onCheckedChange={(v) => setAdjust(v === true)} className="mt-0.5" />
              <span>Make the account match what I counted<span className="block text-xs text-muted-foreground">Writes any shortage or extra into {closing.account_name}, so its balance is the cash really there.</span></span>
            </label>
          )}
          <div className="space-y-1.5"><Label htmlFor="till-notes">Notes (optional)</Label><Textarea id="till-notes" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onDismiss} disabled={busy}>Cancel</Button>
          <Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Close the till</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
