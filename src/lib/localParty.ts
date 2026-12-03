/**
 * Add a customer / supplier on this terminal, with no wait on the server.
 *
 * The row goes into the offline store and the upload queue; `suppliers` is a
 * two-way synced table (it IS the party table), so the push route inserts it
 * like any other. Used where a form adds someone mid-entry — the purchase
 * form's "new supplier", the ledger's "new person" — which used to need the
 * server and so stopped the counter on a weak or dead line.
 *
 * ⚠️ Every role flag is written explicitly: `is_supplier` defaults to TRUE on
 * the server, so a customer that left it out would turn up in the supplier
 * picker.
 */
import { v4 as uuid } from "uuid";
import { upsertLocal, notifyChange } from "./localDb";
import type { PartyRoles } from "./handicraft";

export interface LocalPartyInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  roles: PartyRoles;
}

export interface LocalParty {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  is_customer: boolean;
  is_supplier: boolean;
  is_maker: boolean;
  is_processor: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export function buildLocalParty(shopId: string, input: LocalPartyInput, now = new Date().toISOString()): LocalParty {
  return {
    id: uuid(),
    shop_id: shopId,
    name: input.name.trim(),
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    notes: input.notes?.trim() || null,
    is_customer: !!input.roles.is_customer,
    is_supplier: !!input.roles.is_supplier,
    is_maker: !!input.roles.is_maker,
    is_processor: !!input.roles.is_processor,
    is_archived: false,
    created_at: now,
    updated_at: now,
  };
}

export async function createLocalParty(shopId: string, input: LocalPartyInput): Promise<LocalParty> {
  const row = buildLocalParty(shopId, input);
  await upsertLocal("suppliers", row as unknown as Record<string, unknown>, true);
  notifyChange("suppliers");
  return row;
}
