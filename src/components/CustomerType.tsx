/**
 * Wholesale / retail customers (cloth shops with both tills, lib/customer-type):
 * the badge beside a name, the choice on a customer form, and the filter over a
 * list or a report. Every piece draws nothing in any other shop.
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useShop } from "@/contexts/ShopContext";
import { useCustomerTypes } from "@/hooks/useCustomerTypes";
import {
  billCustomerType, customerTypeLabels, matchesCustomerType, NO_TYPE_LABEL,
  type CustomerType, type CustomerTypeFilter,
} from "@/lib/customer-type";

const TONE: Record<CustomerType, string> = {
  wholesale: "border-primary/40 bg-primary/10 text-primary",
  retail: "border-border bg-muted text-muted-foreground",
};

/** Give it the person's id, or the type itself where it is already known. */
export function CustomerTypeBadge({ partyId, type, className = "" }: { partyId?: string | null; type?: CustomerType | null; className?: string }) {
  const { currentShop } = useShop();
  const { on, typeOf } = useCustomerTypes();
  const t = type === undefined ? typeOf(partyId) : type;
  if (!on || !t) return null;
  return (
    <span className={`inline-block shrink-0 rounded border px-1.5 py-px text-[10px] font-medium leading-4 ${TONE[t]} ${className}`}>
      {customerTypeLabels(currentShop)[t]}
    </span>
  );
}

/** The choice on a customer form. Pressing the chosen one again takes it off. */
export function CustomerTypeField({ value, onChange }: { value: CustomerType | null | undefined; onChange: (v: CustomerType | null) => void }) {
  const { currentShop } = useShop();
  const { on } = useCustomerTypes();
  if (!on) return null;
  const labels = customerTypeLabels(currentShop);
  return (
    <div className="space-y-1.5">
      <Label>Customer type</Label>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Customer type">
        {(["wholesale", "retail"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(value === k ? null : k)}
            className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${value === k ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/50"}`}>
            {labels[k]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CustomerTypeSelect({ value, onChange, className = "h-9 w-44" }: { value: CustomerTypeFilter; onChange: (v: CustomerTypeFilter) => void; className?: string }) {
  const { currentShop } = useShop();
  const { on } = useCustomerTypes();
  if (!on) return null;
  const labels = customerTypeLabels(currentShop);
  return (
    <Select value={value} onValueChange={(v) => onChange(v as CustomerTypeFilter)}>
      <SelectTrigger className={className} aria-label="Filter by customer type"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All customers</SelectItem>
        <SelectItem value="wholesale">{labels.wholesale} customers</SelectItem>
        <SelectItem value="retail">{labels.retail} customers</SelectItem>
        <SelectItem value="none">{NO_TYPE_LABEL}</SelectItem>
      </SelectContent>
    </Select>
  );
}

// ─── Reports: one filter over every tab ─────────────────────────────────────

interface ReportFilter {
  filter: CustomerTypeFilter;
  /** False = nothing is being left out. */
  filtered: boolean;
  /** Someone's entry (a payment, a balance, a return). */
  matchParty: (partyId: string | null | undefined) => boolean;
  /** A bill: a walk-in counts as the till it was made at. */
  matchBill: (customerId: string | null | undefined, till: string | null | undefined) => boolean;
}
const EVERYONE: ReportFilter = { filter: "all", filtered: false, matchParty: () => true, matchBill: () => true };
const FilterContext = createContext<ReportFilter>(EVERYONE);
/** What the Reports page has chosen. Everyone, on any other page or in any other shop. */
export const useCustomerTypeFilter = () => useContext(FilterContext);

/**
 * Wraps the reports. `applies` = the open tab is about customers, so the choice
 * is shown and used; on the others it does nothing and says nothing. `bills` =
 * the tab lists bills, so what a walk-in counts as is worth saying.
 */
export function CustomerTypeReports({ applies, bills = false, children }: { applies: boolean; bills?: boolean; children: ReactNode }) {
  const { currentShop } = useShop();
  const { on, typeOf } = useCustomerTypes();
  const [filter, setFilter] = useState<CustomerTypeFilter>("all");
  const active = on && applies && filter !== "all";
  const value = useMemo<ReportFilter>(() => !active ? EVERYONE : {
    filter, filtered: true,
    matchParty: (id) => matchesCustomerType(filter, typeOf(id)),
    matchBill: (id, till) => matchesCustomerType(filter, billCustomerType(typeOf(id), till)),
  }, [active, filter, typeOf]);
  const labels = customerTypeLabels(currentShop);
  return (
    <FilterContext.Provider value={value}>
      {on && applies && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <CustomerTypeSelect value={filter} onChange={setFilter} className="h-9 w-52" />
          {active && bills && <span className="text-xs text-muted-foreground">A bill with no customer, or one not marked yet, counts as the till it was made at.</span>}
        </div>
      )}
      {active && <p className="hidden text-sm font-medium print:block">{filter === "none" ? "Customers with no type set" : `${labels[filter]} customers only`}</p>}
      {children}
    </FilterContext.Provider>
  );
}
