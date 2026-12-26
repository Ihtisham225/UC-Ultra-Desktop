import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Ban, LogOut, MoreHorizontal, Pencil, Printer, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useShop } from "@/contexts/ShopContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { DischargeFormDialog } from "@/components/DischargeFormDialog";
import { SearchSelect } from "@/components/SearchSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { placeText, STAY_LABEL, stayDay, type AdmissionsApi, type StayDto, type StayFormData, type StayPatch, type StayProduct } from "@/lib/admissions";
import { dateFormatOf, fmtDateTime, fmtTime } from "@/lib/date-format";
import type { DischargeFormData, SaveDischargeInput } from "@/lib/discharges";
import { formatQty } from "@/lib/format";
import { printNotesOf } from "@/lib/print-notes";
import { buildStayHtml } from "@/lib/visit-print";
import { VITAL_FIELDS, vitalsText, type Vitals } from "@/lib/visits";
import { StayFields } from "./StayFields";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const keyOf = (p: { product_id: string; variant_id: string | null }) => `${p.product_id}|${p.variant_id ?? ""}`;

/** One stay: write on it each day, take what is used from stock, then discharge. ⚠️ COPIED verbatim to the desktop. */
export function StayPage({ api, id, onBack }: { api: AdmissionsApi; id: string; onBack: () => void }) {
  const { currentShop, hasPerm, role } = useShop();
  const me = useAuth().user?.id;
  const { confirm, dialog } = useConfirm();
  const [stay, setStay] = useState<StayDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [products, setProducts] = useState<StayProduct[]>([]);
  const [note, setNote] = useState("");
  const [vitals, setVitals] = useState<Vitals>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [amount, setAmount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ draft: StayPatch; form: StayFormData | null } | null>(null);
  const [leaving, setLeaving] = useState<DischargeFormData | null>(null);

  const open = stay?.status === "admitted";
  const mayWrite = open && (hasPerm("discharge", "create") || hasPerm("discharge", "edit"));
  const boss = role === "owner" || role === "manager";

  const load = useCallback(async () => {
    try {
      const s = await api.get(id);
      setStay(s);
      setProblem(s ? null : "That stay is no longer here.");
    } catch (e) { setProblem(e instanceof Error ? e.message : "Could not open the stay."); }
  }, [api, id]);
  useEffect(() => { void load(); }, [load]);
  const loadProducts = useCallback(() => { api.products().then(setProducts).catch(() => {}); }, [api]);
  useEffect(() => { if (mayWrite) loadProducts(); }, [mayWrite, loadProducts]);

  /** Do something, say so if it failed, and show the stay as it now is. */
  const run = async (work: () => Promise<{ ok: boolean }>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const res = await work();
      if (!res.ok) { toast.error(failure(res), { duration: 7000 }); return false; }
      await load();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong"); return false; } finally { setBusy(false); }
  };

  const addNote = async () => {
    if (await run(() => api.addNote(id, note, vitals))) { setNote(""); setVitals({}); }
  };
  const addItem = async () => {
    const p = products.find((x) => keyOf(x) === picked), quantity = Number(amount);
    if (!p) return toast.error("Choose the item");
    if (!(quantity > 0)) return toast.error("Enter how many");
    if (await run(() => api.addItem(id, { product_id: p.product_id, variant_id: p.variant_id, quantity }))) { setPicked(null); setAmount("1"); loadProducts(); }
  };
  const removeItem = async (itemId: string, name: string) => {
    if (await confirm({ title: `Take ${name} off this stay?`, description: "It goes back to stock.", confirmLabel: "Take off", variant: "destructive" })) {
      if (await run(() => api.removeItem(itemId))) loadProducts();
    }
  };
  const removeNote = async (noteId: string) => {
    if (await confirm({ title: "Remove this note?", confirmLabel: "Remove", variant: "destructive" })) await run(() => api.removeNote(noteId));
  };
  const cancel = async () => {
    if (await confirm({
      title: "Cancel this admission?", description: "For a patient admitted by mistake. Anything used goes back to stock, and no case sheet is made.",
      confirmLabel: "Cancel the admission", variant: "destructive",
    })) await run(() => api.cancel(id));
  };
  const startEdit = async () => {
    if (!stay) return;
    setEditing({ draft: { doctor_id: stay.doctor_id, ward: stay.ward, bed: stay.bed, reason: stay.reason }, form: null });
    try { const form = await api.formData(); setEditing((e) => (e ? { ...e, form } : e)); } catch { /* the lists only help */ }
  };
  const startDischarge = async () => {
    setBusy(true);
    // The case sheet must start from the stay as it is now, not as it was when this page opened.
    try { await load(); setLeaving(await api.discharges.formData({ admission_id: id })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not open the case sheet."); } finally { setBusy(false); }
  };
  const discharge = async (input: SaveDischargeInput) => {
    const done = await run(() => api.discharges.save(input));
    if (done) toast.success(`${stay?.patient.name} is discharged. The case sheet is under Discharges.`);
    return done;
  };
  const print = async () => {
    if (!stay || !currentShop) return;
    try {
      await api.printA4(buildStayHtml(stay, {
        name: currentShop.name, address: currentShop.address, phone: currentShop.phone, print_note: printNotesOf(currentShop.print_notes).patient,
      }), `admission-${stay.number}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not open the print view."); }
  };

  if (!stay) {
    return problem
      ? <div className="mx-auto max-w-lg space-y-4 p-12 text-center"><p className="text-muted-foreground">{problem}</p><div className="flex justify-center gap-2"><Button variant="outline" onClick={onBack}>Back to the list</Button><Button onClick={() => void load()}>Try again</Button></div></div>
      : <div className="p-12 text-center text-muted-foreground">Loading…</div>;
  }
  const p = stay.patient;
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to the list"><ArrowLeft className="size-5 rtl:rotate-180" /></Button>
        <div className="min-w-0 flex-1 basis-56">
          <h1 className="flex flex-wrap items-center gap-x-3 text-2xl font-bold">{p.name}
            <Badge variant={open ? "default" : "secondary"}>{open ? `Day ${stayDay(stay.admitted_at)}` : STAY_LABEL[stay.status]}</Badge></h1>
          <p className="text-sm text-muted-foreground">{[p.mr_no, [p.age, p.gender].filter(Boolean).join(" / "), p.phone].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void print()}><Printer className="me-2 size-4" /> Print</Button>
          {open && boss && <Button onClick={() => void startDischarge()} disabled={busy} className="bg-gradient-primary text-primary-foreground hover:opacity-90"><LogOut className="me-2 size-4" /> Discharge</Button>}
          {(mayWrite || (open && boss)) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="More"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {mayWrite && <DropdownMenuItem onClick={() => void startEdit()}><Pencil className="me-2 size-4" /> Change doctor, bed or reason</DropdownMenuItem>}
                {boss && <DropdownMenuItem className="text-destructive" onClick={() => void cancel()}><Ban className="me-2 size-4" /> Cancel this admission</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      <Card className="grid grid-cols-2 gap-3 p-4 text-sm shadow-card sm:grid-cols-4">
        <Fact label="Ward and bed" value={placeText(stay) || "Not set"} />
        <Fact label="Doctor" value={stay.doctor_name ?? "Not named"} />
        <Fact label="Admitted" value={fmtDateTime(stay.admitted_at)} />
        {stay.discharged_at
          ? <Fact label={stay.status === "cancelled" ? "Cancelled" : "Discharged"} value={`${fmtDateTime(stay.discharged_at)}${stay.discharge?.number ? ` · case ${stay.discharge.number}` : ""}`} />
          : <Fact label="Admission no." value={String(stay.number)} />}
        {stay.reason && <div className="sm:col-span-4"><Fact label="Reason" value={stay.reason} /></div>}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="overflow-hidden shadow-card">
          <h2 className="border-b px-4 py-2 font-semibold">Daily notes</h2>
          {mayWrite && (
            <div className="space-y-2 border-b p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {VITAL_FIELDS.map((f) => (
                  <div key={f.key} className="space-y-1">
                    <Label className="text-xs" htmlFor={`stay-${f.key}`}>{f.label}</Label>
                    <Input id={`stay-${f.key}`} className="h-8" value={vitals[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setVitals({ ...vitals, [f.key]: e.target.value })} />
                  </div>
                ))}
              </div>
              <Textarea rows={2} aria-label="Note" value={note} placeholder="How they are today, what was done" onChange={(e) => setNote(e.target.value)} />
              <Button size="sm" onClick={() => void addNote()} disabled={busy || (!note.trim() && !vitalsText(vitals))}>Add note</Button>
            </div>
          )}
          {stay.notes.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nothing written yet.</p> : (
            <ul className="divide-y">
              {stay.notes.map((n) => (
                <li key={n.id} className="flex gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-xs text-muted-foreground">Day {stayDay(stay.admitted_at, n.created_at)} · {fmtDateTime(n.created_at)}{n.author_name ? ` · ${n.author_name}` : ""}</div>
                    {n.vitals && <div className="font-medium">{vitalsText(n.vitals)}</div>}
                    {n.text && <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.text}</div>}
                  </div>
                  {mayWrite && (boss || n.author_id === me) && <Button size="icon" variant="ghost" className="size-7" aria-label="Remove note" onClick={() => void removeNote(n.id)}><Trash2 className="size-3.5" /></Button>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="overflow-hidden shadow-card">
          <h2 className="border-b px-4 py-2 font-semibold">Used from stock</h2>
          {mayWrite && (
            <div className="space-y-2 border-b p-4">
              <SearchSelect value={picked} onChange={setPicked} noneLabel="Choose an item" searchPlaceholder="Search products"
                options={products.map((x) => ({ id: keyOf(x), label: `${x.name} (${formatQty(x.stock)}${x.unit ? ` ${x.unit}` : ""})` }))} />
              <div className="flex gap-2">
                <Input inputMode="decimal" aria-label="How many" className="h-9 w-24 tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" className="h-9" onClick={() => void addItem()} disabled={busy || !picked}>Add</Button>
              </div>
              <p className="text-xs text-muted-foreground">It comes off stock now, and goes on the case sheet when they leave.</p>
            </div>
          )}
          {stay.items.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Nothing used yet.</p> : (
            <ul className="divide-y">
              {stay.items.map((i) => (
                <li key={i.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="[overflow-wrap:anywhere]"><span className="font-medium">{i.product_name}</span> × {formatQty(i.quantity)}{i.unit ? ` ${i.unit}` : ""}</div>
                    <div className="text-xs text-muted-foreground">Day {stayDay(stay.admitted_at, i.created_at)}, {[fmtTime(i.created_at), i.batch_no && `batch ${i.batch_no}`, i.given_by].filter(Boolean).join(" · ")}</div>
                  </div>
                  {mayWrite && <Button size="icon" variant="ghost" className="size-7" aria-label={`Take off ${i.product_name}`} onClick={() => void removeItem(i.id, i.product_name)}><X className="size-3.5" /></Button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Change this stay</DialogTitle></DialogHeader>
          {editing && <div className="space-y-3"><StayFields form={editing.form} value={editing.draft} own={stay} onChange={(draft) => setEditing({ ...editing, draft })} /></div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void (async () => { if (editing && await run(() => api.update(id, editing.draft))) setEditing(null); })()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DischargeFormDialog open={!!leaving} onOpenChange={(o) => { if (!o) setLeaving(null); }} data={leaving} editing={null} stay={stay}
        currency={currentShop?.currency ?? "PKR"} dateFormat={dateFormatOf(currentShop?.date_format)} onSave={discharge} busy={busy} />
      {dialog}
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div><div className="text-xs text-muted-foreground">{label}</div><div className="whitespace-pre-wrap font-medium [overflow-wrap:anywhere]">{value}</div></div>
);
