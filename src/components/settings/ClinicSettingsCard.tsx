"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { clinicSettingsOf, type ClinicSettings } from "@/lib/clinic-settings";

/**
 * The front desk of a hospital with Consultations on (lib/clinic-settings).
 * Everything here starts off, so an older hospital changes nothing by opening it.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function ClinicSettingsCard({ value, onChange, disabled, currency, portalUrl }: {
  value: ClinicSettings;
  onChange: (v: ClinicSettings) => void;
  disabled?: boolean;
  currency: string;
  /** Null until the page has been turned on and saved once. */
  portalUrl: string | null;
}) {
  // Re-read on every change, so a switch that needs another goes off with it;
  // and the day turns over where this computer is unless the store says otherwise.
  const set = (patch: Partial<ClinicSettings>) => onChange(clinicSettingsOf({
    ...value, timezone: value.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? null, ...patch,
  }));

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div>
        <Label>Front desk and tokens</Label>
        <p className="mt-1 text-xs text-muted-foreground">How a patient gets from the door to the doctor. Each part is off until you turn it on.</p>
      </div>
      <div className="divide-y border-t">
        <Row id="clinic-tokens" label="Tokens" checked={value.tokens} disabled={disabled} onChange={(tokens) => set({ tokens })}>
          The desk gives each patient a token and takes the fee. The doctor calls them in turn, and numbers start again at 1 each day. Adds the Tokens page.
        </Row>
        {value.tokens && (
          <div className="grid gap-4 py-3 ps-6 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="clinic-numbering">Numbers</Label>
              <Select value={value.numbering} disabled={disabled} onValueChange={(v) => set({ numbering: v === "all" ? "all" : "doctor" })}>
                <SelectTrigger id="clinic-numbering"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="doctor">Each doctor has their own</SelectItem>
                  <SelectItem value="all">One run for the hospital</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <NumberBox id="clinic-fee" label={`Consultation fee (${currency})`} value={value.fee} max={9_999_999} decimals disabled={disabled} onChange={(fee) => set({ fee })}>
              For doctors with no fee of their own. Set each doctor&apos;s on Staff → Doctors.
            </NumberBox>
            <NumberBox id="clinic-free" label="Free return visit within (days)" value={value.free_days} max={90} disabled={disabled} onChange={(free_days) => set({ free_days })}>
              Same doctor, counted from the visit they paid for. 0 = always charge.
            </NumberBox>
            <div className="sm:col-span-2">
              <Row id="clinic-fee-first" label="Fee before the doctor" checked={value.fee_first} disabled={disabled} onChange={(fee_first) => set({ fee_first })}>
                A patient who still owes the fee can&apos;t be called in. The desk can let someone in without it.
              </Row>
            </div>
          </div>
        )}
        <Row id="clinic-own" label="Doctors see only their own patients" checked={value.own_patients_only} disabled={disabled} onChange={(own_patients_only) => set({ own_patients_only })}>
          A doctor who signs in sees the patients they treat, and those waiting for any doctor. You still see everyone.
        </Row>
        <Row id="clinic-portal" label="Patient page" checked={value.portal} disabled={disabled} onChange={(portal) => set({ portal })}>
          Patients sign in on their phone to see their prescriptions, reports and bills. The desk gives each one a password from the Patients page.
        </Row>
        {value.portal && (
          <div className="space-y-3 py-3 ps-6">
            {portalUrl ? (
              <div className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{portalUrl}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(portalUrl); toast.success("Copied"); }}>
                  <Copy className="me-2 size-4" /> Copy
                </Button>
              </div>
            ) : <p className="text-xs text-muted-foreground">Save, and the address of your patient page appears here.</p>}
            <Row
              id="clinic-online" label="Tokens from the patient page" checked={value.online_tokens} disabled={disabled || !value.tokens}
              onChange={(online_tokens) => set({ online_tokens })}
            >
              {value.tokens
                ? "A patient takes their own token. It waits as “Not here yet” until the desk marks them arrived."
                : "Turn Tokens on first."}
            </Row>
            {value.online_tokens && (
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberBox id="clinic-limit" label="Online tokens per doctor, per day" value={value.online_limit} min={1} max={500} disabled={disabled} onChange={(online_limit) => set({ online_limit })}>
                  Keeps places for people who walk in.
                </NumberBox>
                <NumberBox id="clinic-ahead" label="Days ahead" value={value.days_ahead} max={7} disabled={disabled} onChange={(days_ahead) => set({ days_ahead })}>
                  0 = today only.
                </NumberBox>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Keeps what is being typed, so an emptied box isn't filled with a 0 under the cursor. */
function NumberBox({ id, label, value, onChange, min = 0, max, decimals, disabled, children }: {
  id: string; label: string; value: number; onChange: (n: number) => void; min?: number; max: number; decimals?: boolean; disabled?: boolean; children: React.ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id} inputMode={decimals ? "decimal" : "numeric"} disabled={disabled} value={draft ?? String(value)}
        onChange={(e) => {
          const t = e.target.value.replace(decimals ? /[^\d.]/g : /\D/g, "");
          setDraft(t);
          const n = Number(t);
          if (t !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
        onBlur={() => { if (draft === "") onChange(min); setDraft(null); }}
      />
      <p className="text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

function Row({ id, label, children, checked, onChange, disabled }: {
  id: string; label: string; children: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{children}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}
