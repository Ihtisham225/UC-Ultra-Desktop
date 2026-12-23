import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Receipt } from "lucide-react";
import { draftToFees, feesTotal, type ProductFeesDraft } from "@/lib/product-fees";
import { formatMoney } from "@/lib/format";

/**
 * How a hospital charges a diagnostic test: the basic charge, the reporting
 * doctor's share, a contrast study when one was used, and the result fee.
 *
 * ⚠️ COPIED verbatim to the desktop. It is a PRICE LIST — a discharge copies
 * these figures onto its own line and never reads them back.
 */
export function ProductFeesBuilder({
  value,
  onChange,
  currency,
}: {
  value: ProductFeesDraft;
  onChange: (next: ProductFeesDraft) => void;
  currency: string;
}) {
  const set = (patch: Partial<ProductFeesDraft>) => onChange({ ...value, ...patch });
  const total = feesTotal(draftToFees(value));

  return (
    <div className="rounded-lg border bg-card p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label className="flex items-center gap-2">
          <Receipt className="size-4 text-primary" /> Test fees
        </Label>
        {total > 0 && (
          <span className="text-xs text-muted-foreground">
            Usually {formatMoney(total, currency)}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        What the bill splits this test into. A discharge copies these figures onto its own line, so changing them later never rewrites a bill already raised.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="basicFee">Basic</Label>
          <Input
            id="basicFee"
            inputMode="decimal"
            value={value.basic_fee}
            onChange={(e) => set({ basic_fee: e.target.value })}
            placeholder="0"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="doctorFee">Doctor&apos;s share</Label>
          <Input
            id="doctorFee"
            inputMode="decimal"
            value={value.doctor_fee}
            onChange={(e) => set({ doctor_fee: e.target.value })}
            placeholder="0"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resultFee">Result</Label>
          <Input
            id="resultFee"
            inputMode="decimal"
            value={value.result_fee}
            onChange={(e) => set({ result_fee: e.target.value })}
            placeholder="0"
          />
        </div>
      </div>

      <div className="rounded-md border p-3 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="contrastEnabled" className="cursor-pointer">Contrast study</Label>
            <p className="text-xs text-muted-foreground mt-1">
              Charged on top, and only when contrast was actually used.
            </p>
          </div>
          <Switch
            id="contrastEnabled"
            checked={value.contrast_enabled}
            onCheckedChange={(contrast_enabled) => set({ contrast_enabled })}
          />
        </div>
        {value.contrast_enabled && (
          <div className="space-y-1.5">
            <Label htmlFor="contrastFee">Contrast charge</Label>
            <Input
              id="contrastFee"
              inputMode="decimal"
              value={value.contrast_fee}
              onChange={(e) => set({ contrast_fee: e.target.value })}
              placeholder="0"
            />
          </div>
        )}
      </div>
    </div>
  );
}
