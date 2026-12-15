/**
 * Who a ledger can be kept against, worked out from the terminal's own copy —
 * the same list the server's listLedgerPeopleAction returns. Pure so it can be
 * tested; used by LedgerPersonPicker, which must work with no connection.
 */
import { partyRoleLabel } from "./handicraft";

/** Mirror of the server's LedgerPerson — the desktop can't import it. */
export interface LedgerPerson {
  id: string;
  /** Their ID in this shop (lib/party-number); null until the server gives one. */
  party_number?: number | null;
  name: string;
  phone: string | null;
  source: "customer" | "party";
  role_label: string;
  /** The raw flags, so the picker can group by what a party actually is. */
  is_customer: boolean;
  is_supplier: boolean;
  is_maker: boolean;
  is_processor: boolean;
}

/** A party (or legacy customer) row as the offline store holds it. */
export interface PartyRow {
  id: string;
  party_number?: number | null;
  name: string;
  phone?: string | null;
  is_customer?: boolean | null;
  is_supplier?: boolean | null;
  is_maker?: boolean | null;
  is_processor?: boolean | null;
  is_archived?: boolean | null;
}

/** The server's listLedgerPeopleAction, worked out from the local store. */
export function toLedgerPeople(parties: PartyRow[], legacyCustomers: PartyRow[]): LedgerPerson[] {
  const partyIds = new Set(parties.map((p) => p.id));
  const out: LedgerPerson[] = [
    ...parties
      .filter((p) => !p.is_archived)
      .map((p) => ({
        id: p.id,
        party_number: p.party_number ?? null,
        name: p.name,
        phone: p.phone ?? null,
        source: "party" as const,
        role_label: partyRoleLabel(p),
        is_customer: !!p.is_customer,
        is_supplier: !!p.is_supplier,
        is_maker: !!p.is_maker,
        is_processor: !!p.is_processor,
      })),
    ...legacyCustomers
      .filter((c) => !partyIds.has(c.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone ?? null,
        source: "customer" as const,
        role_label: "Customer",
        is_customer: true,
        is_supplier: false,
        is_maker: false,
        is_processor: false,
      })),
  ];
  return out.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
}
