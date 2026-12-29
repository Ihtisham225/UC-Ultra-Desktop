"use client";

/**
 * Keeps a report closed until an OWNER's authenticator code is entered
 * (lib/store-locks). The report isn't mounted until then, so it never asks for
 * its figures. One code opens every locked report until you leave the page.
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/components/security/`).
 */
import { businessWords } from "@/lib/business-word";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useShop } from "@/contexts/ShopContext";
import { usePrivacy } from "@/components/security/PrivacyProvider";
import { normalizeStoreLocks, storeLockLabel } from "@/lib/store-locks";

/** Is this one closed right now? (For the padlock on a tab.) */
export function useStoreLocks() {
  const { currentShop } = useShop();
  const { isStoreOpen, unlockStore } = usePrivacy();
  const locks = normalizeStoreLocks(currentShop?.code_locks);
  const open = !!currentShop && isStoreOpen(currentShop.id);
  return {
    /** The owner wants a code for this, opened or not. */
    needsCode: (key: string) => locks.includes(key),
    isClosed: (key: string) => locks.includes(key) && !open,
    open,
    /** Ask for an owner's code. `keep` = leave it open until this page is left. */
    unlock: (label: string, keep: boolean) =>
      currentShop ? unlockStore(currentShop.id, label, keep) : Promise.resolve(null),
  };
}

export function StoreLock({ lock, children }: { lock: string; children: ReactNode }) {
  const locks = useStoreLocks();
  if (!locks.isClosed(lock)) return <>{children}</>;
  const label = storeLockLabel(lock);
  return (
    <Card className="mx-auto max-w-md p-8 text-center space-y-4 print:hidden">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Lock className="size-6" />
      </div>
      <div>
        <h2 className="text-xl font-bold">{label} report is locked</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter the code from the {businessWords().one}{" "}
          owner&apos;s authenticator app to open it. It locks again when you leave Reports.
        </p>
      </div>
      <Button onClick={() => void locks.unlock(`the ${label} report`, true)}>
        <Lock className="size-4 me-1.5" /> Unlock with code
      </Button>
    </Card>
  );
}

/** The small padlock on a locked report's tab. */
export function StoreLockIcon({ lock }: { lock: string }) {
  const { isClosed } = useStoreLocks();
  return isClosed(lock) ? <Lock className="size-3 ms-1.5 opacity-60" aria-label="Needs the owner's code" /> : null;
}
