"use client";

/**
 * Settings → Security: which reports, and whether the profit on each bill and
 * the margin button at the till, need the OWNER's authenticator code — for everyone in the store.
 * Shown to owners only; saving needs their code, or anyone at an unlocked
 * computer could switch the locks off.
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/components/security/`).
 */
import { businessWords } from "@/lib/business-word";
import { useState } from "react";
import { toast } from "sonner";
import { FileLock2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useShop } from "@/contexts/ShopContext";
import { usePrivacy } from "@/components/security/PrivacyProvider";
import { securityApi } from "@/components/security/security-api";
import { isHandicraft } from "@/lib/handicraft";
import { isHospital } from "@/lib/hospital";
import { BALANCE_SHEET_LOCK, balanceSheetMustLock, BILL_PROFIT_LOCK, POS_MARGIN_LOCK, locksFromSwitches, namedLocks, normalizeStoreLocks, reportsFor, summaryMustLock, SUMMARY_LOCK } from "@/lib/store-locks";

export function StoreLocksSettings({ onSaved }: { /** Re-read the shop, so the locks apply at once. */ onSaved: () => void }) {
  const { currentShop, role } = useShop();
  const privacy = usePrivacy();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!currentShop || role !== "owner") return null;

  const saved = namedLocks(normalizeStoreLocks(currentShop.code_locks));
  const chosen = draft ?? saved;
  const dirty = draft !== null && [...draft].sort().join() !== [...saved].sort().join();
  const toggle = (key: string) =>
    setDraft((d) => {
      const now = d ?? saved;
      return now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    });
  const craft = isHandicraft(currentShop);
  const hospital = isHospital(currentShop);
  const reports = reportsFor(craft, !!currentShop.cheques_enabled, hospital);
  // Summary shows the other reports' entries, so it locks along with them.
  const summaryForced = !craft && !hospital && summaryMustLock(chosen);
  // The balance sheet shows the other reports' totals: the same rule.
  const sheetForced = !craft && !hospital && balanceSheetMustLock(chosen);
  const isForced = (key: string) => (key === SUMMARY_LOCK && summaryForced) || (key === BALANCE_SHEET_LOCK && sheetForced);
  const isOn = (key: string) => chosen.includes(key) || isForced(key);
  const allOn = reports.every((r) => isOn(r.key));

  const save = async () => {
    const token = await privacy.unlock("security.settings", `your ${businessWords().one}'s locks`);
    if (!token) return;
    setBusy(true);
    const res = await securityApi
      .saveStoreLocks(locksFromSwitches(chosen), token)
      .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Couldn't save" }));
    setBusy(false);
    if (!res.ok) {
      toast.error((res as { error?: string }).error ?? "Couldn't save");
      return;
    }
    toast.success(`Saved for everyone in this ${businessWords().one}`);
    onSaved();
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h3 className="font-semibold flex items-center gap-2"><FileLock2 className="size-4 text-primary" /> Locked reports &amp; profit (whole {businessWords().one})</h3>
        <p className="text-sm text-muted-foreground">
          What you choose here opens only with a code from <b>your</b> authenticator app — for you and for every staff member,
          whatever their role allows.
        </p>
      </div>
      {privacy.mfaEnabled !== true ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          {saved.length > 0
            ? "Your authenticator app is off, so what you locked can't be opened with your code. Set it up above to open or change them."
            : "Set up the authenticator app above to lock reports and profit."}
        </p>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Reports</p>
              <Button
                size="sm" variant="ghost" className="h-7 text-xs"
                onClick={() => setDraft(allOn
                  ? chosen.filter((k) => !reports.some((r) => r.key === k))
                  : [...new Set([...chosen, ...reports.map((r) => r.key)])])}
              >
                {allOn ? "Untick all" : "Tick all"}
              </Button>
            </div>
            <div className="grid gap-2 grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {reports.map((r) => (
                <label key={r.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-sm font-medium hover:bg-muted/40">
                  <Checkbox checked={isOn(r.key)} disabled={isForced(r.key)} onCheckedChange={() => toggle(r.key)} />
                  {r.label}
                </label>
              ))}
            </div>
            {summaryForced && (
              <p className="text-xs text-muted-foreground">
                Summary lists the entries of the other reports together, so it stays locked while any report it includes is locked.
              </p>
            )}
            {sheetForced && (
              <p className="text-xs text-muted-foreground">
                Balance sheet shows the totals of the other reports, so it stays locked while any report it includes is locked.
              </p>
            )}
          </div>
          {!craft && (
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border p-3">
              <span>
                <span className="block text-sm font-medium">Ask for the code to see the profit on each bill</span>
                <span className="block text-xs text-muted-foreground">
                  On the Sales page and in the Sales report. On, the profit stays hidden until your code is entered, and
                  hides again when the page is left; off, anyone whose role may see profit sees it.
                </span>
              </span>
              <Switch checked={chosen.includes(BILL_PROFIT_LOCK)} onCheckedChange={() => toggle(BILL_PROFIT_LOCK)} />
            </label>
          )}
          {!craft && (
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border p-3">
              <span>
                <span className="block text-sm font-medium">Ask for the code to see the margin at the till</span>
                <span className="block text-xs text-muted-foreground">
                  The small (i) under &ldquo;Paying now&rdquo; shows total less cost. On, it asks for your code every time;
                  off, anyone whose role may see profit can open it.
                </span>
              </span>
              <Switch checked={chosen.includes(POS_MARGIN_LOCK)} onCheckedChange={() => toggle(POS_MARGIN_LOCK)} />
            </label>
          )}
          <div className="flex justify-end gap-2">
            {dirty && <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy}>Undo changes</Button>}
            <Button onClick={() => void save()} disabled={!dirty || busy}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </>
      )}
    </Card>
  );
}
