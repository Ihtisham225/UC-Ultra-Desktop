"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { searchProducts } from "@/lib/product-search";

/** A product the hospital has but its till doesn't offer, and why (lib/hospital-services offTillReason). */
export interface OffTillItem {
  id: string;
  name: string;
  reason: string;
}

/**
 * What the till shows a hospital instead of a bare "No results" when the thing
 * they are looking for exists but isn't offered here, with the way to fix it.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function OffTillNotice({ items, search, empty, onSell }: {
  items: OffTillItem[];
  search: string;
  /** The till's own "No results". */
  empty: string;
  /** Null when this person may not edit products. */
  onSell: ((ids: string[]) => Promise<void>) | null;
}) {
  const [busy, setBusy] = useState(false);
  const found = search.trim() ? searchProducts(items, search) : items;
  if (found.length === 0) return <Card className="p-12 text-center text-muted-foreground">{empty}</Card>;

  // "Not sold at the till" is this product's own switch; the rest are services
  // that are off, which only Settings can turn on.
  const own = found.filter((i) => i.reason === "Not sold at the till");
  const off = [...new Set(found.filter((i) => i.reason !== "Not sold at the till").map((i) => i.reason))];
  const names = (list: OffTillItem[]) => list.slice(0, 5).map((i) => i.name).join(", ") + (list.length > 5 ? ` and ${list.length - 5} more` : "");

  return (
    <Card className="space-y-4 p-8 text-center">
      {own.length > 0 && (
        <div className="space-y-2">
          <p className="font-medium">
            {own.length === 1 ? "1 product isn't sold at the till yet" : `${own.length} products aren't sold at the till yet`}
          </p>
          <p className="text-sm text-muted-foreground">{names(own)}</p>
          {onSell ? (
            <Button
              disabled={busy}
              onClick={async () => { setBusy(true); try { await onSell(own.map((i) => i.id)); } finally { setBusy(false); } }}
            >
              Sell {own.length === 1 ? "it" : "them"} at the till
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">Ask someone who can edit products to turn on &quot;Sold at the till&quot;.</p>
          )}
          <p className="text-xs text-muted-foreground">To choose one by one, open Products and edit each.</p>
        </div>
      )}
      {off.map((reason) => (
        <p key={reason} className="text-sm text-muted-foreground">
          {names(found.filter((i) => i.reason === reason))}: {reason}. Turn it on in Settings, under Services you run.
        </p>
      ))}
    </Card>
  );
}
