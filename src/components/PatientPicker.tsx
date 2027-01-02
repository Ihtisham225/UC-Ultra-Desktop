import { useRef, useState } from "react";
import { useLocalStore } from "@/hooks/useLocalStore";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HeartPulse, UserPlus, X, Check } from "lucide-react";
import { toast } from "sonner";
import { newPatientFrom } from "@/lib/tokens";
import { PhoneInput } from "@/components/PhoneInput";

export interface PatientLite {
  id: string;
  name: string;
  phone: string | null;
  age: string | null;
  gender: string | null;
  mr_no?: string | null;
}

/** What a row is matched on. The MR number also keeps two patients of one name apart. */
const rowValue = (p: PatientLite) => [p.name, p.phone, p.mr_no].filter(Boolean).join(" ");

/**
 * Patient selector for the lab side of POS. Offline-first like CustomerPicker
 * (patients live in the local sync store), but it reads the separate patient
 * register and captures age/sex here, at order time — the lab shouldn't have
 * to ask for them when the sample is already in the machine.
 */
export const PatientPicker = ({
  value,
  onChange,
  step,
  onPicked,
  allowNone,
  onNew,
}: {
  value: PatientLite | null;
  onChange: (p: PatientLite | null) => void;
  /** Place in the till's Enter-key chain (see lib/checkout-keys). */
  step?: number;
  /** Called once a patient is chosen and the dropdown has closed. */
  onPicked?: () => void;
  /** Offer "no patient" first — a hospital's counter also sells to people off the street. */
  allowNone?: boolean;
  /** The screen has its own place for someone new; gets what was typed in the search. */
  onNew?: (typed: string) => void;
}) => {
  const { currentShop } = useShop();
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", age: "", gender: "" });
  const [busy, setBusy] = useState(false);
  /**
   * See CustomerPicker: advance when the dropdown finishes closing. "No
   * patient" is offered only when asked for — a lab sale must be billed to one.
   */
  const pickedRef = useRef(false);
  const advanceOnClose = (e: Event) => {
    if (!pickedRef.current) return;
    pickedRef.current = false;
    if (onPicked) {
      e.preventDefault();
      onPicked();
    }
  };
  const { data: list, save } = useLocalStore<PatientLite & { name: string }>(
    "patients",
    currentShop?.id,
  );

  /** Someone who isn't on the register: what was searched for is their name, or their phone. */
  const startNew = (search: string) => {
    setOpen(false);
    setTyped("");
    if (onNew) return onNew(search);
    setForm({ ...newPatientFrom(search), age: "", gender: "" });
    setCreateOpen(true);
  };

  const create = async () => {
    if (!currentShop || !form.name.trim()) return toast.error("Patient name is required");
    setBusy(true);
    try {
      const p = await save({
        name: form.name.trim(),
        phone: form.phone || null,
        age: form.age || null,
        gender: form.gender || null,
      });
      toast.success("Patient added");
      onChange({ id: p.id, name: p.name, phone: p.phone ?? null, age: p.age ?? null, gender: p.gender ?? null });
      setForm({ name: "", phone: "", age: "", gender: "" });
      setCreateOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const summary = value ? [value.age, value.gender, value.phone].filter(Boolean).join(" · ") : "";

  return (
    <>
      <div className="flex gap-2 items-center">
        <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setTyped(""); }}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-start h-auto py-1.5"
              data-checkout-step={step}
              data-checkout-picker={step === undefined ? undefined : ""}
            >
              <HeartPulse className="size-3.5 mr-1.5 shrink-0" />
              {value ? (
                <span className="truncate text-start">
                  {value.name}
                  {summary && <span className="block text-[10px] font-normal text-muted-foreground">{summary}</span>}
                </span>
              ) : (
                <span className="text-muted-foreground">{allowNone ? "Walk-in (no patient)" : "Select patient"}</span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-72" align="start" onCloseAutoFocus={advanceOnClose}>
            <Command defaultValue={value ? rowValue(list.find((p) => p.id === value.id) ?? value) : undefined}>
              <CommandInput placeholder="Name, phone or MR number" value={typed} onValueChange={setTyped} />
              <CommandList>
                <CommandEmpty>No patients found</CommandEmpty>
                <CommandGroup>
                  {/* First, so Enter-ing past the picker never bills whoever is listed first. */}
                  {allowNone && (
                    <CommandItem value="Walk-in (no patient)" onSelect={() => { onChange(null); pickedRef.current = true; setOpen(false); }}>
                      <Check className={"size-3.5 mr-2 " + (value ? "opacity-0" : "opacity-100")} />
                      Walk-in (no patient)
                    </CommandItem>
                  )}
                  {[...list].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
                    <CommandItem key={p.id} value={rowValue(p)} onSelect={() => { onChange(p); pickedRef.current = true; setOpen(false); }}>
                      <Check className={"size-3.5 mr-2 " + (value?.id === p.id ? "opacity-100" : "opacity-0")} />
                      <div>
                        <div>{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {[p.mr_no, p.age, p.gender, p.phone].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
                {/* Always there while searching, so a search that finds nobody leads somewhere. */}
                {typed.trim() && (
                  <CommandGroup forceMount>
                    <CommandItem forceMount value="__new_patient__" onSelect={() => startNew(typed)}>
                      <UserPlus className="size-3.5 mr-2 shrink-0" />
                      <span className="truncate">Register &ldquo;{typed.trim()}&rdquo; as a new patient</span>
                    </CommandItem>
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {value && (
          <Button variant="ghost" size="icon" className="size-8" onClick={() => onChange(null)} title="Clear patient">
            <X className="size-3.5" />
          </Button>
        )}
        {!onNew && (
          <Button variant="ghost" size="icon" className="size-8" onClick={() => startNew("")} title="New patient" aria-label="New patient">
            <UserPlus className="size-3.5" />
          </Button>
        )}
      </div>
      {/* The report prints age and sex — flag it here, at the counter, rather
          than leaving the lab to chase the patient later. */}
      {value && (!value.age || !value.gender) && (
        <p className="text-[11px] text-warning mt-1">
          Missing {[!value.age && "age", !value.gender && "sex"].filter(Boolean).join(" and ")} — add it on the Patients page for a complete report.
        </p>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New patient</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5"><Label>Name *</Label>
              <Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Age</Label>
                <Input value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} placeholder="e.g. 32" /></div>
              <div className="space-y-1.5"><Label>Sex</Label>
                <Select value={form.gender} onValueChange={(v) => setForm({ ...form, gender: v })}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5"><Label>Phone</Label>
              <PhoneInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={create} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
