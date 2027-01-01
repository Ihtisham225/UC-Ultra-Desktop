/**
 * "Share login": a customer, supplier or patient's sign-in to the phone app,
 * sent from the store's own WhatsApp.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useEffect, useState } from "react";
import { Copy, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PersonLoginApi, PersonLoginState, PersonToShare, ShareLoginResult } from "@/lib/people-login";
import { openWhatsApp } from "@/lib/whatsapp-open";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const words = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
type Shared = Extract<ShareLoginResult, { ok: true }>;
type Step = "start" | "forgot" | "stop";

const STATUS: Record<PersonLoginState["status"], string> = {
  none: "Not shared yet",
  invited: "Shared, but they haven't opened your link yet",
  asking: "They said yes in the app. Open the Ledger page to say if it is them.",
  active: "Shared",
  removed: "They said this record isn't theirs. Check the phone number before sharing again.",
};

export function ShareLoginDialog({ api, person, onClose }: { api: PersonLoginApi; person: PersonToShare; onClose: () => void }) {
  const [state, setState] = useState<PersonLoginState | null>(null);
  const [step, setStep] = useState<Step>("start");
  const [shared, setShared] = useState<Shared | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.state(person.kind, person.id).then((s) => live && setState(s)).catch((e) => {
      if (!live) return;
      toast.error(words(e));
      onClose();
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per person
  }, [person.id]);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } catch (e) { toast.error(words(e)); } finally { setBusy(false); }
  };
  const share = (newPassword: boolean) => run(async () => {
    const r = await api.share(person.kind, person.id, newPassword);
    if (!r.ok) return void toast.error(failure(r), { duration: 8000 });
    setShared(r as Shared);
  });
  const stop = () => run(async () => {
    const r = await api.stop(person.kind, person.id);
    if (!r.ok) return void toast.error(failure(r));
    toast.success(`${person.name} no longer sees this record in the app`);
    onClose();
  });
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("Message copied"); } catch { toast.error("Couldn't copy. Select the message and copy it."); }
  };
  const send = (s: Shared) => {
    if (!openWhatsApp(s.whatsapp_to ?? "", s.message)) toast.error("This number can't be used on WhatsApp. Copy the message instead.");
  };

  const sees = person.kind === "patient" ? "their visits, prescriptions, reports and bills" : "their ledger, bills and payments";
  const since = state && state.status !== "none";
  const title = shared ? (shared.in_app ? `Sent to ${shared.name} in the app` : `Login for ${shared.name}`) : step === "forgot" ? "Send a new password?" : step === "stop" ? "Stop sharing?" : `Share login with ${person.name}`;
  const about = shared
    ? shared.sent === "password" ? "Send it now. The password is not shown again." : shared.in_app ? "They already use UC Ultra, so it is waiting for them there. You don't need to send anything." : "They already have a sign-in, so the message only carries your link."
    : step === "forgot" ? "The password they have now stops working. Any other stores in their app stay hidden until they open those stores' links again."
    : step === "stop" ? `${person.name} won't see this record in the app any more. Nothing here is deleted.`
    : `They sign in to the free UC Ultra phone app and see ${sees} with you. They can't change anything.`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>

        {shared?.in_app ? (
          <p className="text-sm text-muted-foreground">If they don&apos;t see it, you can still send them the link.</p>
        ) : shared ? (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-4">
              <div className={shared.password ? "" : "col-span-2"}><dt className="text-xs text-muted-foreground">Sign in with</dt><dd className="break-all font-mono">{shared.sign_in}</dd></div>
              {shared.password && <div><dt className="text-xs text-muted-foreground">Password</dt><dd className="font-mono">{shared.password}</dd></div>}
            </dl>
            <p className="max-h-52 select-text overflow-y-auto whitespace-pre-wrap break-words rounded-lg border p-3 text-xs text-muted-foreground">{shared.message}</p>
          </div>
        ) : !state ? (
          <div className="flex justify-center py-4"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : step === "start" && (
          <div className="space-y-2 text-sm">
            <p className={state.status === "removed" ? "text-destructive" : ""}>{STATUS[state.status]}</p>
            {since && !state.has_password && <p className="text-muted-foreground">They haven&apos;t chosen their own password yet. Sharing again makes a new one, and the one you sent before stops working.</p>}
            {since && (
              <div className="flex flex-wrap gap-x-4">
                {state.has_password && !state.can_reset_alone && <Button variant="link" className="h-auto p-0" onClick={() => setStep("forgot")}>They forgot their password</Button>}
                <Button variant="link" className="h-auto p-0 text-destructive" onClick={() => setStep("stop")}>Stop sharing</Button>
              </div>
            )}
            {state.can_reset_alone && <p className="text-muted-foreground">If they forget their password, they can set a new one from the app by email.</p>}
          </div>
        )}

        <DialogFooter>
          {shared ? (
            <>
              <Button variant="outline" onClick={() => void copy(shared.message)}><Copy className="size-4 me-1.5" /> Copy message</Button>
              {shared.whatsapp_to && <Button variant={shared.in_app ? "outline" : "default"} onClick={() => send(shared)}><MessageCircle className="size-4 me-1.5" /> Send on WhatsApp</Button>}
              {shared.in_app && <Button onClick={onClose}>Done</Button>}
            </>
          ) : step === "start" ? (
            <>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={busy || !state} onClick={() => void share(false)}>{busy ? "Preparing…" : since ? "Share again" : "Share login"}</Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => setStep("start")}>Back</Button>
              <Button variant={step === "stop" ? "destructive" : "default"} disabled={busy} onClick={() => void (step === "stop" ? stop() : share(true))}>
                {step === "stop" ? "Stop sharing" : "Make a new password"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
