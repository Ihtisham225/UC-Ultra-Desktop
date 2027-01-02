import { useState } from "react";
import { ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface MfaStore {
  shop_id: string;
  name: string;
  /** `mfa_enabled` is missing from an older server, which could only reset every store at once. */
  members: { user_id: string; email: string; name: string | null; role: string; mfa_enabled?: boolean }[];
}

/** Who has the authenticator app on in this store. */
export const mfaMembers = (s: MfaStore) => s.members.filter((m) => m.mfa_enabled);

/**
 * Reset the authenticator app in ONE store. Each branch has its own, so the
 * person's other branches keep theirs. Everyone who has it on here is listed.
 * COPIED to the desktop; only `reset` differs.
 */
export function ResetMfaDialog({ store, reset, onClose, onDone }: {
  store: MfaStore;
  reset: (userId: string, shopId: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (m: MfaStore["members"][number]) => {
    setBusy(m.user_id);
    try {
      const res = await reset(m.user_id, store.shop_id);
      if (!res.ok) { toast.error(res.error ?? "Failed"); return; }
      toast.success(`2FA reset for ${m.name || m.email} in ${store.name}`);
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset 2FA in {store.name}</DialogTitle>
          <DialogDescription>
            Only this store is reset; their other branches keep their own 2FA. Their recovery codes and private pages
            here are cleared, so what they made private is visible again until they set it up in Settings → Security.
            Call them first to be sure it&apos;s really them asking.
          </DialogDescription>
        </DialogHeader>
        <div className="divide-y rounded-md border">
          {mfaMembers(store).map((m) => (
            <div key={m.user_id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate font-medium">{m.name || m.email}</div>
                <div className="truncate text-xs text-muted-foreground">{m.role} · {m.email}</div>
              </div>
              <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => void run(m)}>
                <ShieldOff className="size-3.5 me-1" /> {busy === m.user_id ? "Resetting…" : "Reset 2FA"}
              </Button>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={!!busy} onClick={onClose}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
