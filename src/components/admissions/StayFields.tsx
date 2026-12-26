import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { bedKey, type StayFormData, type StayPatch } from "@/lib/admissions";

/** Doctor, bed and reason, for admitting and for changing a stay. ⚠️ COPIED verbatim to the desktop. */
export function StayFields({ form, value, onChange, own }: {
  form: StayFormData | null; value: StayPatch; onChange: (v: StayPatch) => void;
  /** The bed they are in already, which is not "taken". */
  own?: { ward: string | null; bed: string | null };
}) {
  const id = useId();
  const key = bedKey(value.ward, value.bed);
  const taken = !!key && key !== bedKey(own?.ward, own?.bed) && !!form?.taken.some((t) => bedKey(t.ward, t.bed) === key);
  return (
    <>
      <div className="space-y-1.5">
        <Label>Doctor</Label>
        <Select value={value.doctor_id ?? "none"} onValueChange={(v) => onChange({ ...value, doctor_id: v === "none" ? null : v })}>
          <SelectTrigger aria-label="Doctor"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No doctor named</SelectItem>
            {(form?.doctors ?? []).map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="space-y-1.5"><Label htmlFor={`${id}w`}>Ward or room</Label>
          <Input id={`${id}w`} list={`${id}l`} value={value.ward ?? ""} placeholder="Ward A" onChange={(e) => onChange({ ...value, ward: e.target.value || null })} />
          <datalist id={`${id}l`}>{(form?.wards ?? []).map((w) => <option key={w} value={w} />)}</datalist></div>
        <div className="space-y-1.5"><Label htmlFor={`${id}b`}>Bed</Label>
          <Input id={`${id}b`} value={value.bed ?? ""} placeholder="5" onChange={(e) => onChange({ ...value, bed: e.target.value || null })} /></div>
      </div>
      {taken && <p className="text-xs text-destructive">Somebody is in that bed.</p>}
      <div className="space-y-1.5"><Label htmlFor={`${id}r`}>Reason</Label>
        <Textarea id={`${id}r`} rows={2} value={value.reason ?? ""} placeholder="Why they are admitted" onChange={(e) => onChange({ ...value, reason: e.target.value || null })} /></div>
    </>
  );
}
