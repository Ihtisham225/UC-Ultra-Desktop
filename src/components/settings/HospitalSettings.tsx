/**
 * The two settings UHMS gave a hospital that this app could read but never
 * change: how its registers are numbered, and the notes at the foot of its own
 * papers. Both were carried over by the import and then stranded — the server
 * issues MR numbers from `shops.number_formats` and the case sheet prints
 * `shops.print_notes`, with no screen anywhere to edit either.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  REGISTER_LABEL,
  numberFormats,
  sampleRegisterNumber,
  type NumberFormat,
  type RegisterSequence,
} from "@/lib/number-format";
import type { PrintNotes } from "@/lib/print-notes";

const REGISTERS: { seq: RegisterSequence; what: string }[] = [
  { seq: "mr", what: "The patient's registration number, on every paper you print for them." },
  { seq: "cath", what: "The cath lab's own number, counted separately from the MR number." },
  { seq: "discharge", what: "The case sheet's number, so a discharge can be quoted back and found." },
];

export function RegisterNumbersSettings({
  value,
  onChange,
  disabled,
}: {
  /** Whatever is stored, shaped by lib/number-format. */
  value: unknown;
  onChange: (next: Record<RegisterSequence, NumberFormat>) => void;
  disabled?: boolean;
}) {
  const all = numberFormats(value);
  const set = (seq: RegisterSequence, patch: Partial<NumberFormat>) =>
    onChange({ ...all, [seq]: { ...all[seq], ...patch } });

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        How each register is written. Changing it does not rewrite numbers already
        issued — the next one takes the new shape, and the papers already printed
        keep theirs.
      </p>
      {REGISTERS.map(({ seq, what }) => {
        const fmt = all[seq];
        return (
          <div key={seq} className="rounded-lg border p-3 space-y-3">
            <div>
              <Label>{REGISTER_LABEL[seq]}</Label>
              <p className="text-xs text-muted-foreground mt-0.5">{what}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Prefix</Label>
                <Input
                  value={fmt.prefix}
                  maxLength={12}
                  disabled={disabled}
                  onChange={(e) => set(seq, { prefix: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Between the parts</Label>
                <Input
                  value={fmt.separator}
                  maxLength={4}
                  placeholder="-"
                  disabled={disabled}
                  onChange={(e) => set(seq, { separator: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Zero padding</Label>
                <Input
                  type="number"
                  min={0}
                  max={12}
                  value={fmt.padding}
                  disabled={disabled}
                  onChange={(e) => set(seq, { padding: Math.max(0, Math.min(12, Number(e.target.value) || 0)) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Suffix</Label>
                <Input
                  value={fmt.suffix}
                  maxLength={12}
                  disabled={disabled}
                  onChange={(e) => set(seq, { suffix: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 border-t pt-3">
              <div>
                <Label className="text-xs">Put the year in it</Label>
                {/*
                  ⚠️ The year and the yearly restart are one choice, not two.
                  Counting from 1 again each January is only safe while the year
                  is printed, or this year's 0001 and last year's are the same
                  number. lib/number-format ties them together; say so here.
                */}
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  The count also starts again at 1 each January. Turn it off and the
                  register keeps counting up for good.
                </p>
              </div>
              <Switch
                checked={fmt.includeYear}
                disabled={disabled}
                onCheckedChange={(v) => set(seq, { includeYear: v })}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Next one looks like <span className="font-mono font-medium text-foreground">{sampleRegisterNumber(fmt)}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function PrintNotesSettings({
  value,
  onChange,
  disabled,
}: {
  value: PrintNotes;
  onChange: (next: PrintNotes) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Your own words at the foot of the papers you hand out — a line about
        follow-up, a disclaimer. Left empty, nothing is printed.
      </p>
      <div className="space-y-1.5">
        <Label>Note at the foot of a patient&apos;s slip</Label>
        <Textarea
          rows={3}
          maxLength={2000}
          value={value.patient}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, patient: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label>Note at the foot of the case sheet</Label>
        <Textarea
          rows={3}
          maxLength={2000}
          value={value.discharge}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, discharge: e.target.value })}
        />
      </div>
    </div>
  );
}
