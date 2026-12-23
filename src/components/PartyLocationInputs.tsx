import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { areaOptions, type PartyLocation } from "@/lib/party-location";

/**
 * The Area on a customer or supplier form — the one place field there is.
 * Areas already in use are suggested, so one place isn't spelled five ways.
 *
 * Records from when there was an Address box too: an address on its own fills
 * the field (and moves into the area once edited); one written beside an area
 * is shown under it, with a way to remove it, so nothing is lost or hidden.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */
export function PartyLocationInputs({ value, people, onChange }: {
  value: PartyLocation;
  /** Everyone already on the list, for the suggestions. */
  people: PartyLocation[];
  onChange: (patch: PartyLocation) => void;
}) {
  const id = useId();
  // Only real areas are suggested, not whole addresses standing in for one.
  const areas = areaOptions(people.map((p) => ({ city: p.city })));
  // ⚠️ null = never written, "" = just cleared. Treating them alike would make
  // the old address jump into the box while someone retypes the area.
  const onlyAddress = value.city == null && !!value.address;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Area</Label>
      <Input
        id={id}
        value={value.city ?? value.address ?? ""}
        maxLength={120}
        list={`${id}-areas`}
        placeholder="Mingora, Saidu Sharif…"
        onChange={(e) => onChange(onlyAddress ? { city: e.target.value, address: null } : { city: e.target.value })}
      />
      <datalist id={`${id}-areas`}>{areas.map((a) => <option key={a.key} value={a.label} />)}</datalist>
      {value.address && !onlyAddress && (
        <p className="text-xs text-muted-foreground">
          Address on file: {value.address}{" "}
          <button type="button" data-enter-skip className="underline underline-offset-2 hover:text-foreground" onClick={() => onChange({ address: null })}>
            Remove
          </button>
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">Used to filter the list and for the report by area.</p>
    </div>
  );
}
