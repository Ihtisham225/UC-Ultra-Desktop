import { useRef, useState } from "react";
import { useLocalStore } from "@/hooks/useLocalStore";
import { findDuplicateParties } from "@/lib/party-duplicates";
import { useDuplicatePartyConfirm } from "@/components/DuplicatePartyDialog";
import { useShop } from "@/contexts/ShopContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { User, UserPlus, X, Check, UserX, Plus } from "lucide-react";
import { toast } from "sonner";
import { CustomerTypeBadge, CustomerTypeField } from "@/components/CustomerType";
import { refreshCustomerTypes, useCustomerTypes } from "@/hooks/useCustomerTypes";
import { billCustomerType, customerTypeLabels, type CustomerType } from "@/lib/customer-type";
import { partyFilter, partyNumberLabel } from "@/lib/party-number";

export interface CustomerLite { id: string; name: string; phone: string | null; /** Their ID in this shop. */ party_number?: number | null; }

const WALK_IN = "__walk_in__";
const ADD_NEW = "__add_new__";
// ⚠️ The record id is part of it: two customers with one name and one phone (or
// none) would otherwise be the SAME row to cmdk, and Enter could pick either.
const itemValue = (c: CustomerLite) => `${c.name} ${c.phone ?? ""} ${c.id}`;

export const CustomerPicker = ({
  value,
  onChange,
  step,
  onPicked,
  till,
}: {
  value: CustomerLite | null;
  onChange: (c: CustomerLite | null) => void;
  /** Place in the till's Enter-key chain (see lib/checkout-keys). */
  step?: number;
  /** Called once a choice is made and the dropdown has closed — the till moves on. */
  onPicked?: () => void;
  /** Cloth shops: the till this bill is at. Its own kind of customer is listed first, and a new one starts as that kind. */
  till?: string | null;
}) => {
  const { currentShop } = useShop();
  const { on: typed, typeOf } = useCustomerTypes();
  const tillType = typed ? billCustomerType(null, till) : null;
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<{ name: string; phone: string; city: string; type: CustomerType | null }>({ name: "", phone: "", city: "", type: null });
  const [busy, setBusy] = useState(false);
  /**
   * Set when a choice is made, read when the dropdown (or the new-customer
   * form) finishes closing. Advancing there, rather than straight after the
   * choice, is what stops Radix handing focus back to the trigger a moment
   * later and undoing the move.
   */
  const pickedRef = useRef(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  // Offline-first: parties come from the local sync store so the picker works
  // during a sale with no connection. New ones are queued for push.
  //
  // Customers and suppliers are one party table now, so this filters by the
  // role rather than reading a customers-only table — that is what lets a
  // supplier who also buys appear here without a second record.
  const { data: parties, save } = useLocalStore<CustomerLite & { name: string; is_customer?: boolean; is_archived?: boolean }>(
    "suppliers",
    currentShop?.id,
  );
  // Archived customers are off the till; bills already naming one keep it.
  const list = parties.filter((p) => p.is_customer && !p.is_archived).sort((a, b) => a.name.localeCompare(b.name));
  const { confirmDuplicates, duplicateDialog } = useDuplicatePartyConfirm();

  const choose = (c: CustomerLite | null) => {
    onChange(c);
    pickedRef.current = true;
    setOpen(false);
  };

  const openCreate = () => {
    // Whatever they had typed is almost certainly the new customer's name.
    setForm({ name: query.trim(), phone: "", city: "", type: tillType });
    setOpen(false);
    setCreateOpen(true);
  };

  const create = async () => {
    if (!currentShop || !form.name.trim()) return toast.error("Name is required");
    setBusy(true);
    try {
      // Same name or phone already on this till? Offer the existing customer
      // before a second record splits their balance in two. Checked against
      // the local copy, so it works offline.
      const matches = findDuplicateParties(parties, { name: form.name.trim(), phone: form.phone || null });
      const decision = await confirmDuplicates(matches, { canUse: (m) => m.is_customer, noun: "customer" });
      if (decision === "cancel") return;
      if (decision !== "create") {
        onChange({ id: decision.use.id, name: decision.use.name, phone: decision.use.phone, party_number: decision.use.party_number });
        setForm({ name: "", phone: "", city: "", type: null });
        pickedRef.current = true;
        setCreateOpen(false);
        return;
      }
      // is_supplier defaults true server-side, so say it explicitly or every
      // customer added at the till turns up in the supplier picker too.
      const c = await save({
        name: form.name.trim(),
        phone: form.phone || null,
        city: form.city.trim() || null,
        is_customer: true,
        is_supplier: false,
        ...(typed ? { price_level: form.type } : {}),
      } as Parameters<typeof save>[0]);
      toast.success("Customer added");
      refreshCustomerTypes();
      onChange({ id: c.id, name: c.name, phone: c.phone ?? null });
      setForm({ name: "", phone: "", city: "", type: null });
      pickedRef.current = true;
      setCreateOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  // The till's own kind first; everyone else is still there to pick.
  const theirs = tillType ? list.filter((c) => typeOf(c.id) === tillType) : [];
  const others = tillType ? list.filter((c) => typeOf(c.id) !== tillType) : [];
  const row = (c: CustomerLite) => (
    <CommandItem key={c.id} value={itemValue(c)} keywords={[String(c.party_number ?? "")]} onSelect={() => choose(c)}>
      <Check className={"size-3.5 mr-2 " + (value?.id === c.id ? "opacity-100" : "opacity-0")} />
      <div>
        <div className="flex items-center gap-1.5">{c.name}<CustomerTypeBadge partyId={c.id} /></div>
        {(c.party_number || c.phone) && (
          <div className="text-xs text-muted-foreground">{[partyNumberLabel(c.party_number), c.phone].filter(Boolean).join(" · ")}</div>
        )}
      </div>
    </CommandItem>
  );

  /** Hand the till its next step once whatever was open has closed. */
  const advanceOnClose = (e: Event) => {
    if (!pickedRef.current) return;
    pickedRef.current = false;
    if (onPicked) {
      e.preventDefault();
      onPicked();
    }
  };

  return (
    <>
      <div className="flex gap-2 items-center">
        <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setQuery(""); }}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 justify-start"
              data-checkout-step={step}
              data-checkout-picker={step === undefined ? undefined : ""}
            >
              <User className="size-3.5 mr-1.5" />
              {value ? <span className="truncate">{value.name}{value.party_number ? <span className="ms-1.5 text-xs text-muted-foreground">{partyNumberLabel(value.party_number)}</span> : null}<CustomerTypeBadge partyId={value.id} className="ms-1.5" /></span> : <span className="text-muted-foreground">Walk-in customer</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-72" align="start" onCloseAutoFocus={advanceOnClose}>
            {/* ⚠️ The highlight starts on the CURRENT choice. Otherwise reopening
                the list and pressing Enter would pick whatever sits at the top —
                Walk-in — and silently drop the customer already chosen. */}
            <Command defaultValue={value ? itemValue(value) : WALK_IN} filter={partyFilter}>
              <CommandInput placeholder="Search by name, phone or ID…" value={query} onValueChange={setQuery} />
              <CommandList>
                <CommandEmpty>No customers found</CommandEmpty>
                <CommandGroup>
                  <CommandItem value={WALK_IN} keywords={["", "walk-in", "walk in", "none"]} onSelect={() => choose(null)}>
                    <UserX className="size-3.5 mr-2 text-muted-foreground" />
                    <span className="text-muted-foreground">Walk-in customer</span>
                  </CommandItem>
                  {!tillType && list.map(row)}
                </CommandGroup>
                {tillType && theirs.length > 0 && <CommandGroup heading={`${customerTypeLabels(currentShop)[tillType]} customers`}>{theirs.map(row)}</CommandGroup>}
                {tillType && others.length > 0 && <CommandGroup heading="Other customers">{others.map(row)}</CommandGroup>}
                {/* Always reachable by arrow keys, whatever was typed. */}
                <CommandGroup forceMount>
                  <CommandItem value={ADD_NEW} forceMount onSelect={openCreate}>
                    <Plus className="size-3.5 mr-2" />
                    {query.trim() ? <>Add &ldquo;{query.trim()}&rdquo; as a new customer</> : "Add a new customer"}
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {value && (
          <Button aria-label="Remove customer" variant="ghost" size="icon" className="size-8" onClick={() => onChange(null)}>
            <X className="size-3.5" />
          </Button>
        )}
        <Button aria-label="Add a new customer" variant="ghost" size="icon" className="size-8" onClick={() => { setQuery(""); openCreate(); }}>
          <UserPlus className="size-3.5" />
        </Button>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent onCloseAutoFocus={advanceOnClose}>
          <DialogHeader><DialogTitle>New customer</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5"><Label>Name</Label>
              <Input
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); phoneRef.current?.focus(); } }}
              /></div>
            <div className="space-y-1.5"><Label>Phone (with country code, e.g. +92300…)</Label>
              <Input
                ref={phoneRef}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
                placeholder="+923001234567"
              /></div>
            <CustomerTypeField value={form.type} onChange={(type) => setForm({ ...form, type })} />
            {/* Enter on the phone saves — the area is optional and never slows the till. */}
            <div>
              <div className="space-y-1.5"><Label>Area (optional)</Label>
                <Input
                  value={form.city}
                  maxLength={120}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(); } }}
                /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={create} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {duplicateDialog}
    </>
  );
};
