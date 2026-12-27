import { Input } from "@/components/ui/input";
import { typeWholesale, wholesaleWarning, type ClothSettings, type WholesaleDraft } from "@/lib/cloth";

/**
 * Taan and detail beside a form that has its own metres box: a purchase line,
 * a bill being corrected. Typing a detail fills the metres (lib/cloth).
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function PieceFields({ value, settings, name, onChange, className = "" }: {
  value: WholesaleDraft;
  settings: ClothSettings;
  name: string;
  onChange: (next: WholesaleDraft) => void;
  className?: string;
}) {
  const warning = wholesaleWarning(value, settings);
  return (
    <div className={className}>
      <div className="flex gap-2">
        <label className="block w-20 shrink-0">
          <span className="mb-0.5 block truncate text-[11px] text-muted-foreground">{settings.piece_label}</span>
          <Input type="number" step="any" min="0" inputMode="decimal" className="h-8 px-2 text-sm tabular-nums"
            aria-label={`${settings.piece_label} of ${name}`} value={value.pieces}
            onChange={(e) => onChange(typeWholesale(value, "pieces", e.target.value))} />
        </label>
        <label className="block min-w-0 flex-1">
          <span className="mb-0.5 block truncate text-[11px] text-muted-foreground">Detail</span>
          <Input maxLength={200} placeholder="15x20 — fills in the metres" autoComplete="off" className="h-8 px-2 text-sm"
            aria-label={`Detail of ${name}`} value={value.detail}
            onChange={(e) => onChange(typeWholesale(value, "detail", e.target.value))} />
        </label>
      </div>
      {warning && <p className="mt-1 text-[11px] text-amber-600">{warning}.</p>}
    </div>
  );
}
