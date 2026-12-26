import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { HOSPITAL_SETUPS, hospitalServicesOf, type HospitalServices } from "@/lib/hospital-services";

/**
 * Which services this hospital runs (lib/hospital-services). The buttons only
 * set the switches, so a clinic starts close to right and adjusts from there.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function HospitalServicesSettings({ value, onChange, disabled }: {
  value: HospitalServices;
  onChange: (v: HospitalServices) => void;
  disabled?: boolean;
}) {
  // Re-read on every change: procedures with no admissions can only be billed at the till.
  const set = (patch: Partial<HospitalServices>) => onChange(hospitalServicesOf({ ...value, ...patch }));

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div>
        <Label>Services you run</Label>
        <p className="mt-1 text-xs text-muted-foreground">
          Turn on what you do and the pages for it appear. Turning one off only hides its pages; the records stay.
        </p>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium">Start from a setup</p>
        <div className="flex flex-wrap gap-2">
          {HOSPITAL_SETUPS.map((s) => (
            <Button key={s.key} type="button" size="sm" variant="outline" title={s.hint} disabled={disabled} onClick={() => onChange(s.services)}>
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="divide-y border-t">
        <Row id="svc-consultations" label="Consultations" checked={value.consultations} disabled={disabled} onChange={(consultations) => set({ consultations })}>
          The doctor finds a patient, sees their history, and writes medicines, tests and procedures. The patient takes the order number to your lab and pharmacy. Tick Consultations for your doctors in Staff → Roles.
        </Row>
        <Row id="svc-pharmacy" label="Pharmacy" checked={value.pharmacy} disabled={disabled} onChange={(pharmacy) => set({ pharmacy })}>
          Sell medicines at the till. They come off the same stock the wards use.
        </Row>
        <Row id="svc-lab" label="Lab" checked={value.lab} disabled={disabled} onChange={(lab) => set({ lab })}>
          Bill tests at the till, enter results in the Lab queue and print the reports.
        </Row>
        <Row
          id="svc-procedures" label="Procedures" checked={value.procedures} disabled={disabled}
          // Off takes its till switch with it; back on starts from the till only if that was chosen.
          onChange={(procedures) => set({ procedures, ...(procedures ? {} : { walk_in_procedures: false }) })}
        >
          Your procedures, each at one price with the items it uses.
        </Row>
        {value.procedures && (
          <div className="ps-6">
            <Row
              id="svc-walk-in" label="Bill procedures at the till" checked={value.walk_in_procedures}
              disabled={disabled || !value.admissions}
              onChange={(walk_in_procedures) => set({ walk_in_procedures })}
            >
              {value.admissions
                ? "For patients who aren't admitted: Botox, PRP, laser, a dressing. An admitted patient's procedures stay on their discharge."
                : "Always on while admissions are off, as there is no discharge to put them on."}
            </Row>
          </div>
        )}
        <Row id="svc-admissions" label="Admissions" checked={value.admissions} disabled={disabled} onChange={(admissions) => set({ admissions })}>
          Patients are admitted, and discharged with a case sheet.
        </Row>
        {value.admissions && (
          <div className="ps-6">
            <Row id="svc-ward" label="Ward records" checked={value.admission_records} disabled={disabled} onChange={(admission_records) => set({ admission_records })}>
              Record a patient the day they come in: bed, daily notes and what was used. The case sheet then starts from it.
            </Row>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        A consultation or nursing fee is a product marked Service. It shows under Services at the till.
      </p>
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
