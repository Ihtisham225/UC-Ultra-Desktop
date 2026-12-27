"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildPatientLoginSlipHtml, type PatientLoginResult } from "@/lib/tokens";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
type Login = Extract<PatientLoginResult, { ok: true }>;

/** A password for the patient's own page, shown and printed once. ⚠️ COPIED verbatim to the desktop. */
export function PatientLoginDialog({ patientId, create, printSlip, onClose }: {
  patientId: string;
  create: (patientId: string) => Promise<PatientLoginResult>;
  printSlip: (html: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const { currentShop } = useShop();
  const [login, setLogin] = useState<Login | null>(null);
  const [busy, setBusy] = useState(false);

  const make = async () => {
    setBusy(true);
    try {
      const r = await create(patientId);
      if (!r.ok) return void toast.error(failure(r), { duration: 8000 });
      setLogin(r as Login);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not make a password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{login ? `Login for ${login.name}` : "Give a login for the patient page?"}</DialogTitle>
          <DialogDescription>
            {login ? "Print it or write it down now. The password is not shown again."
              : "They sign in on their phone to see prescriptions, reports and bills. If they have a password already, it stops working."}
          </DialogDescription>
        </DialogHeader>
        {login && (
          <dl className="space-y-3 rounded-lg border bg-muted/30 p-4 text-sm">
            <div><dt className="text-xs text-muted-foreground">Page</dt><dd className="break-all">{login.url}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Sign in with</dt><dd className="font-mono text-base">{login.user}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Password</dt><dd className="font-mono text-base">{login.password}</dd></div>
          </dl>
        )}
        <DialogFooter>
          {login ? (
            <>
              <Button variant="outline" onClick={onClose}>Done</Button>
              <Button onClick={() => void printSlip(buildPatientLoginSlipHtml(login, { name: currentShop?.name ?? "", phone: currentShop?.phone }, login.qr))}>Print slip</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={busy} onClick={() => void make()}>{busy ? "Making…" : "Make a password"}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
