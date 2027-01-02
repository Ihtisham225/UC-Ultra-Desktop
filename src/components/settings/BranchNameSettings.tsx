"use client";

import { Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRANCH_COLORS, BRANCH_LABEL_MAX, branchDot, branchLabel, type BranchColorKey, type BranchLike } from "@/lib/branch-label";

/** Settings → Shop → Details: how this branch is shown in the top bar. COPIED to the desktop. */
export function BranchNameSettings({ shop, shops, label, color, onLabel, onColor, disabled }: {
  shop: BranchLike;
  shops: BranchLike[];
  label: string;
  color: BranchColorKey | null;
  onLabel: (v: string) => void;
  onColor: (v: BranchColorKey) => void;
  disabled?: boolean;
}) {
  const draft = { ...shop, branch_label: label, branch_color: color };
  const all = shops.map((s) => (s.id === shop.id ? draft : s));
  const shown = branchDot(draft, all);
  return (
    <div className="grid sm:grid-cols-2 gap-4">
      <div className="space-y-1.5">
        <Label htmlFor="branch-label">Short branch name</Label>
        <Input
          id="branch-label" value={label} maxLength={BRANCH_LABEL_MAX} disabled={disabled}
          placeholder={branchLabel({ ...shop, branch_label: null }, shops)}
          onChange={(e) => onLabel(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Shown in the top bar, so everyone can see which branch is open.</p>
      </div>
      <div className="space-y-1.5">
        <Label id="branch-color">Branch colour</Label>
        <div role="group" aria-labelledby="branch-color" className="flex items-center gap-2 h-10">
          {BRANCH_COLORS.map((c) => (
            <button
              key={c.key} type="button" aria-label={c.label} title={c.label} aria-pressed={shown === c.hex} disabled={disabled}
              onClick={() => onColor(c.key)} style={{ backgroundColor: c.hex }}
              className="size-7 rounded-full grid place-items-center text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
            >
              {shown === c.hex && <Check className="size-4" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
