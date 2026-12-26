import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { PatientPackages, usePatientPackages } from "@/components/packages/PatientPackages";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SessionsApi } from "@/lib/packages";

/**
 * At the till, under the patient: sessions they have already paid for, so nobody
 * charges for one again. Nothing shows for a patient without any.
 * ⚠️ COPIED verbatim to the desktop.
 */
export function PatientSessions({ api, patientId, onDone }: { api: SessionsApi; patientId: string | null; onDone?: () => void }) {
  const { packs, reload } = usePatientPackages(api, patientId);
  const [open, setOpen] = useState(false);
  const live = packs.filter((p) => p.left > 0);
  if (!live.length && !open) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="mt-2 flex w-full items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-start text-sm hover:bg-primary/10">
        <CalendarClock className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">Already paid: {live.map((p) => `${p.name}, ${p.left} of ${p.bought} left`).join("; ")}</span>
        <span className="shrink-0 font-medium text-primary">Do a session</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sessions already paid for</DialogTitle>
            <DialogDescription>Doing one makes a bill at 0, apart from the bill on the till.</DialogDescription>
          </DialogHeader>
          <PatientPackages api={api} packs={live} onChanged={() => { void reload(); onDone?.(); }} />
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
