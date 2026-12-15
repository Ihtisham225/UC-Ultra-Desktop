import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { areaOptions, type PartyLocation } from "@/lib/party-location";

/**
 * Address and Area / city on a customer or supplier form. Areas already in use
 * are suggested, so one place isn't spelled five ways.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */
export function PartyLocationInputs({ value, people, onChange }: {
  value: PartyLocation;
  /** Everyone already on the list, for the suggestions. */
  people: PartyLocation[];
  onChange: (patch: PartyLocation) => void;
}) {
  const listId = useId();
  // Only real areas are suggested, not whole addresses standing in for one.
  const areas = areaOptions(people.map((p) => ({ city: p.city })));
  return (
    <>
      <div className="space-y-1.5">
        <Label>Address</Label>
        <Input
          value={value.address ?? ""}
          maxLength={300}
          placeholder="Shop / house, street"
          onChange={(e) => onChange({ address: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label>Area / city</Label>
        <Input
          value={value.city ?? ""}
          maxLength={80}
          list={listId}
          placeholder="Mingora, Saidu Sharif…"
          onChange={(e) => onChange({ city: e.target.value })}
        />
        <datalist id={listId}>{areas.map((a) => <option key={a.key} value={a.label} />)}</datalist>
        <p className="text-[11px] text-muted-foreground">Used to filter the list and for the report by area.</p>
      </div>
    </>
  );
}
