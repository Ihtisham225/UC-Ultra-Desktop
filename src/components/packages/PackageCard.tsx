import { useState } from "react";
import { CalendarClock, Printer, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { DateInput } from "@/components/DateInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/date-format";
import { dueWords, localDay, type PatientPackageDto, type PatientPhotoDto, type SessionsApi } from "@/lib/packages";
import { buildPackageSlipHtml } from "@/lib/visit-print";
import { PhotoStrip } from "./PhotoStrip";
import { SessionDialog } from "./SessionDialog";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/**
 * One package a patient bought: how far along it is, every session done, and
 * the button for the next. Photos show when they were loaded.
 * ⚠️ COPIED verbatim to the desktop.
 */
export function PackageCard({ api, pack, photos, visitId, showPatient, onOpenPatient, onChanged }: {
  api: SessionsApi;
  pack: PatientPackageDto;
  photos?: PatientPhotoDto[];
  visitId?: string | null;
  showPatient?: boolean;
  onOpenPatient?: () => void;
  onChanged: () => void;
}) {
  const { currentShop, hasPerm, role } = useShop();
  const { confirm, dialog } = useConfirm();
  const [doing, setDoing] = useState(false);
  const [picking, setPicking] = useState(false);
  const mayDo = (["procedures", "consultations"] as const).some((m) => hasPerm(m, "create") || hasPerm(m, "edit")) || hasPerm("pos", "create");
  const due = pack.left > 0 ? dueWords(pack.next_date, localDay()) : null;

  const setNext = async (date: string | null) => {
    const res = await api.setNextDate(pack.id, date);
    if (!res.ok) return void toast.error(failure(res));
    setPicking(false);
    onChanged();
  };
  const takeBack = async (id: string, nth: number) => {
    if (!(await confirm({
      title: `Take back session ${nth}?`, description: "Its bill is deleted, the session is given back, and what it used returns to stock.",
      confirmLabel: "Take back", variant: "destructive",
    }))) return;
    const res = await api.removeSession(id);
    if (!res.ok) return void toast.error(failure(res));
    toast.success("Session taken back");
    onChanged();
  };
  const print = async () => {
    if (!currentShop) return;
    try { await api.printSlip(buildPackageSlipHtml(pack, { name: currentShop.name, phone: currentShop.phone })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not open the print view."); }
  };

  return (
    <div className="space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showPatient && (
            <div className="text-base font-semibold">
              {onOpenPatient ? <button type="button" className="hover:underline" onClick={onOpenPatient}>{pack.patient_name}</button> : pack.patient_name}
              <span className="ms-2 text-xs font-normal text-muted-foreground">{[pack.patient_mr_no, pack.patient_phone].filter(Boolean).join(" · ")}</span>
            </div>
          )}
          <div className="font-medium">{pack.name}</div>
          <div className="text-xs text-muted-foreground">
            {pack.procedure_name} · bought {fmtDate(pack.bought_at)}{pack.receipt_number ? ` on bill ${pack.receipt_number}` : ""}
          </div>
        </div>
        {pack.cancelled ? <Badge variant="outline">Bill deleted</Badge>
          : pack.bought === 0 ? <Badge variant="outline">Refunded</Badge>
          : pack.left === 0 ? <Badge variant="secondary">All {pack.bought} done</Badge>
          : <span className="text-end"><span className="text-xl font-bold tabular-nums">{pack.left}</span> <span className="text-xs text-muted-foreground">of {pack.bought} left</span></span>}
      </div>

      {pack.bought > 0 && pack.bought <= 20 && (
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: pack.bought }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < pack.done ? "bg-primary" : "bg-muted"}`} />)}
        </div>
      )}

      {pack.left > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {mayDo && <Button size="sm" className="h-8" onClick={() => setDoing(true)}>Do session {pack.done + 1}</Button>}
          {picking ? (
            <span className="flex items-center gap-1">
              <DateInput aria-label="Next session on" className="h-8 w-36" value={pack.next_date ?? ""} onChange={(e) => { if (e.target.value) void setNext(e.target.value); }} />
              {pack.next_date && <Button size="sm" variant="ghost" className="h-8" onClick={() => void setNext(null)}>Clear</Button>}
              <Button size="sm" variant="ghost" className="h-8" onClick={() => setPicking(false)}>Close</Button>
            </span>
          ) : (
            <Button size="sm" variant="ghost" className={`h-8 ${due?.late ? "text-destructive" : ""}`} disabled={!mayDo} onClick={() => setPicking(true)}>
              <CalendarClock className="me-1.5 size-4" /> {pack.next_date ? `${fmtDate(pack.next_date)} (${due?.text.toLowerCase()})` : "Set next date"}
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-8" onClick={() => void print()}><Printer className="me-1.5 size-4" /> Slip</Button>
        </div>
      )}

      {pack.sessions.length > 0 && (
        <ul className="space-y-2 border-s ps-3">
          {[...pack.sessions].reverse().map((s) => (
            <li key={s.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span><span className="font-medium">Session {s.nth}</span>
                  <span className="ms-2 text-xs text-muted-foreground">{[fmtDate(s.done_at), s.doctor_name, s.receipt_number && `bill ${s.receipt_number}`].filter(Boolean).join(" · ")}</span></span>
                {(role === "owner" || role === "manager") && (
                  <Button size="icon" variant="ghost" className="size-7" title="Take this session back" aria-label={`Take back session ${s.nth}`} onClick={() => void takeBack(s.id, s.nth)}><RotateCcw className="size-3.5" /></Button>
                )}
              </div>
              {s.notes && <div className="whitespace-pre-wrap text-muted-foreground">{s.notes}</div>}
              {photos && <PhotoStrip api={api.photos} on="session" recordId={s.id} photos={photos} onChanged={onChanged} />}
            </li>
          ))}
        </ul>
      )}
      {doing && <SessionDialog api={api} pack={pack} visitId={visitId} onDone={onChanged} onClose={() => setDoing(false)} />}
      {dialog}
    </div>
  );
}
