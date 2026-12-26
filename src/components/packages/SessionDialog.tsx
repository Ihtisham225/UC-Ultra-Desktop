import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { DateInput } from "@/components/DateInput";
import { SearchSelect } from "@/components/SearchSelect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatQty } from "@/lib/format";
import type { PatientPackageDto, SessionFormData, SessionsApi, SessionUse } from "@/lib/packages";
import { lastDoctor, rememberDoctor } from "@/lib/visits";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/**
 * Do one session of a patient's package: who did it, what it used, when to come
 * next. Mount it when it opens. ⚠️ COPIED verbatim to the desktop.
 */
export function SessionDialog({ api, pack, visitId, onDone, onClose }: {
  api: SessionsApi;
  pack: PatientPackageDto;
  visitId?: string | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<SessionFormData | null>(null);
  const [items, setItems] = useState<{ id: string; name: string; unit: string | null; stock: number }[]>([]);
  const [uses, setUses] = useState<{ item: SessionUse; text: string }[]>([]);
  const [doctor, setDoctor] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    api.formData(pack.id).then((f) => {
      if (stale) return;
      setForm(f);
      setUses(f.uses.map((u) => ({ item: u, text: String(u.quantity) })));
      const usual = lastDoctor();
      if (f.doctors.some((d) => d.id === usual)) setDoctor(usual);
    }).catch((e) => { if (!stale) { toast.error(e instanceof Error ? e.message : "Could not open the session"); onClose(); } });
    api.items().then((l) => { if (!stale) setItems(l); }).catch(() => {});
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const save = async () => {
    if (busy || !form) return;
    const bad = uses.find((u) => u.text.trim() !== "" && !(Number(u.text) >= 0));
    if (bad) return toast.error(`Check the amount of ${bad.item.name}`);
    setBusy(true);
    try {
      const res = await api.record({
        patient_package_id: pack.id, doctor_id: doctor, notes: notes.trim() || null, next_date: next || null, visit_id: visitId ?? null,
        used_items: uses.map((u) => ({ product_id: u.item.product_id, quantity: Number(u.text) || 0 })).filter((u) => u.quantity > 0),
      });
      if (!res.ok) return void toast.error(failure(res), { duration: 8000 });
      rememberDoctor(doctor);
      toast.success(res.left ? `Session recorded. ${res.left} left.` : "Session recorded. That was the last one.");
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not record the session.");
    } finally { setBusy(false); }
  };

  const taken = new Set(uses.map((u) => u.item.product_id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{pack.name}: session {pack.done + 1} of {pack.bought}</DialogTitle>
          <DialogDescription>For {pack.patient_name}. Already paid for, so nothing is charged.</DialogDescription>
        </DialogHeader>
        {!form ? <p className="py-8 text-center text-muted-foreground">Loading…</p> : (
          <div className="space-y-4">
            {form.doctors.length > 0 && (
              <div className="space-y-1.5">
                <Label>Done by</Label>
                <Select value={doctor ?? "none"} onValueChange={(v) => setDoctor(v === "none" ? null : v)}>
                  <SelectTrigger aria-label="Done by"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No doctor named</SelectItem>
                    {form.doctors.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>Used from stock</Label>
              {uses.length === 0 && <p className="text-sm text-muted-foreground">Nothing is taken from stock.</p>}
              {uses.map((u, i) => (
                <div key={u.item.product_id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium [overflow-wrap:anywhere]">{u.item.name}</div>
                    <div className={`text-[11px] ${(Number(u.text) || 0) > u.item.stock ? "text-destructive" : "text-muted-foreground"}`}>{formatQty(u.item.stock)} {u.item.unit || ""} in stock</div>
                  </div>
                  <Input inputMode="decimal" aria-label={`Amount of ${u.item.name} used`} className="h-9 w-24 text-end tabular-nums" value={u.text}
                    onChange={(e) => setUses((l) => l.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)))} onFocus={(e) => e.currentTarget.select()} />
                  <span className="w-12 truncate text-xs text-muted-foreground">{u.item.unit || ""}</span>
                  <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Remove ${u.item.name}`} onClick={() => setUses((l) => l.filter((_, n) => n !== i))}><X className="size-3.5" /></Button>
                </div>
              ))}
              <SearchSelect value={null} noneLabel="Add another item" searchPlaceholder="Search items"
                options={items.filter((x) => !taken.has(x.id)).map((x) => ({ id: x.id, label: x.name }))}
                onChange={(id) => { const x = items.find((y) => y.id === id); if (x) setUses((l) => [...l, { item: { product_id: x.id, name: x.name, unit: x.unit, stock: x.stock, quantity: 1 }, text: "1" }]); }} />
            </div>
            <div className="space-y-1.5"><Label htmlFor="session-notes">Notes</Label>
              <Textarea id="session-notes" rows={2} value={notes} placeholder="Area treated, how it went" onChange={(e) => setNotes(e.target.value)} /></div>
            {pack.left > 1 && (
              <div className="space-y-1.5"><Label htmlFor="session-next">Next session on</Label>
                <DateInput id="session-next" value={next} onChange={(e) => setNext(e.target.value)} /></div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={busy || !form}>{busy ? "Saving…" : "Record session"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
