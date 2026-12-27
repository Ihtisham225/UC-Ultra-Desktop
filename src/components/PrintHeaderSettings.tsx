/**
 * Settings → Receipt → All prints: what heads every print — the store's name,
 * its logo, or both. Saved as soon as it is picked. ⚠️ COPIED verbatim to the
 * desktop; each app passes its own save.
 */
import { businessWords } from "@/lib/business-word";
import { useState } from "react";
import { toast } from "sonner";
import { Printer } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PrintShopHeading } from "@/components/PrintShopHeading";
import { printHeaderOptions, printHeaderMode, setPrintHeader, type PrintHeaderMode } from "@/lib/print-header";

interface ShopLike {
  name: string;
  address?: string | null;
  phone?: string | null;
  logo_url?: string | null;
  print_header?: PrintHeaderMode | null;
}

export function PrintHeaderSettings({ shop, onSave, disabled = false }: {
  shop: ShopLike;
  onSave: (mode: PrintHeaderMode | null) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
}) {
  const [mode, setMode] = useState<PrintHeaderMode | null>(printHeaderMode(shop.print_header));
  const [busy, setBusy] = useState(false);
  // The heading below reads module state, so it must match the choice on screen.
  setPrintHeader(mode, shop.logo_url);

  const pick = async (next: PrintHeaderMode | null) => {
    if (busy || next === mode) return;
    const before = mode;
    setMode(next);
    setBusy(true);
    const res = await onSave(next).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : undefined }));
    setBusy(false);
    if (res.ok) { toast.success("Saved for every print"); return; }
    setMode(before);
    toast.error(res.error || "Couldn't save");
  };

  const options: { value: PrintHeaderMode | null; label: string; help: string; off?: boolean }[] = [
    ...printHeaderOptions().map((o) => ({ ...o, off: o.value !== "name" && !shop.logo_url })),
    { value: null, label: "Each print's own setting", help: `Receipts follow their own "Print ${businessWords().one} logo" switch; everything else prints the name.` },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <Card className="shadow-card p-6 space-y-4">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><Printer className="size-4 text-primary" /> Top of every print</h3>
          <p className="text-sm text-muted-foreground">
            Receipts, ledgers, account statements, reports, payslips, vouchers and orders all start with this.
          </p>
        </div>
        <div role="radiogroup" aria-label="Top of every print" className="grid gap-2">
          {options.map((o) => (
            <button
              key={o.value ?? "own"}
              type="button"
              role="radio"
              aria-checked={mode === o.value}
              disabled={disabled || busy || o.off}
              onClick={() => void pick(o.value)}
              className={`text-left rounded-lg border p-3 transition disabled:opacity-50 disabled:cursor-not-allowed ${mode === o.value ? "border-primary ring-1 ring-primary bg-primary/5" : "hover:border-muted-foreground/40"}`}
            >
              <div className="font-medium text-sm">{o.label}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{o.help}</div>
            </button>
          ))}
        </div>
        {!shop.logo_url && (
          <p className="text-xs text-muted-foreground">Upload a logo under Settings → {businessWords().tab} → Details to print it.</p>
        )}
      </Card>
      <div className="space-y-2 lg:sticky lg:top-4">
        <h3 className="text-sm font-medium">Preview</h3>
        <div className="rounded-lg border bg-white text-black p-5 text-center shadow-sm">
          <PrintShopHeading name={shop.name}>
            <div className="text-xl font-bold">{shop.name}</div>
          </PrintShopHeading>
          <div className="text-xs text-gray-600">{[shop.address, shop.phone].filter(Boolean).join(" · ")}</div>
          <div className="mt-2 border-t pt-2 text-sm font-semibold">Ledger statement</div>
        </div>
      </div>
    </div>
  );
}
