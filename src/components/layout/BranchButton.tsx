"use client";

import type { ReactNode } from "react";
import { Check, ChevronDown, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { branchDot, branchLabel, type BranchLike } from "@/lib/branch-label";

const Mark = ({ color }: { color: string | null }) =>
  color
    ? <span aria-hidden className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
    : <Store className="size-4 text-primary shrink-0" />;

/**
 * Which branch this is, in the top bar: its short name and its own colour dot
 * (lib/branch-label). Owners open it to switch. COPIED to the desktop; each
 * app passes its own "create a store" link.
 */
export function BranchButton({ shops, current, canSwitch, badge, onSwitch, createLink, text }: {
  shops: BranchLike[];
  current: BranchLike | null;
  canSwitch: boolean;
  badge?: string | null;
  onSwitch: (id: string) => void;
  createLink: ReactNode;
  text: { select: string; yours: string };
}) {
  const face = (
    <>
      <Mark color={current ? branchDot(current, shops) : null} />
      <span className="font-semibold text-[15px] truncate">{current ? branchLabel(current, shops) : canSwitch ? text.select : ""}</span>
      {badge && <span className="hidden sm:inline-flex text-[10px] uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold shrink-0">{badge}</span>}
    </>
  );

  if (!canSwitch) {
    return (
      <div title={current?.name} className="flex items-center gap-1.5 px-2 py-1 rounded-md border min-w-0 max-w-full">{face}</div>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" title={current?.name} className="gap-1.5 min-w-0 max-w-full">
          {face}
          <ChevronDown className="size-3.5 opacity-50 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-1.5rem)]">
        <DropdownMenuLabel>{text.yours}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {shops.map((s) => {
          const here = s.id === current?.id;
          return (
            <DropdownMenuItem key={s.id} aria-current={here || undefined} onClick={() => { if (!here) onSwitch(s.id); }} className="gap-2">
              <Mark color={branchDot(s, shops)} />
              <span className={`flex-1 min-w-0 break-words ${here ? "font-semibold" : ""}`}>{s.name}</span>
              {here && <Check className="size-4 shrink-0" />}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>{createLink}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
