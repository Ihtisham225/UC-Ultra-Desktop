/**
 * The money accounts a form can book into, from this terminal's own copy.
 *
 * ⚠️ The shared AccountPicker used to ask the server every time it opened. On a
 * weak or dead line that call failed, the picker had nothing to show and so
 * HID ITSELF — and the payment was saved with no account at all. NIAZ OIL
 * TRADING COMPANY SWAT recorded a PKR 100,000 khata payment (PR-34) that way:
 * "Ledger received" on the dashboard said 100,000 under "No account", and no
 * money account showed it. `money_accounts` is a synced table, so the list is
 * always here; the server is asked only when this till has none yet.
 */
import type { AccountOption } from "@/components/AccountPicker";

export interface LocalAccountRow {
  id: string;
  name?: string | null;
  type?: string | null;
  logo_url?: string | null;
  is_archived?: boolean | null;
}

/** The server's order: by type (cash, bank, wallet), then by name. */
const TYPE_ORDER: Record<string, number> = { cash: 0, bank: 1, wallet: 2 };

/** Same list and order the server's listAccountOptions returns. Pure. */
export function toAccountOptions(rows: LocalAccountRow[]): AccountOption[] {
  return rows
    .filter((r) => !r.is_archived)
    .map((r) => ({ id: r.id, name: r.name ?? "", type: r.type ?? "cash", logo_url: r.logo_url ?? null }))
    .sort((a, b) =>
      (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) || a.name.localeCompare(b.name),
    );
}

/** Local first; the server only when this till holds no accounts yet. */
export async function loadAccountOptionsLocalFirst(deps: {
  shopId: () => string | null | undefined;
  local: (shopId: string) => Promise<LocalAccountRow[]>;
  remote: () => Promise<AccountOption[]>;
}): Promise<AccountOption[]> {
  const shopId = deps.shopId();
  if (shopId) {
    const rows = toAccountOptions(await deps.local(shopId).catch(() => []));
    if (rows.length > 0) return rows;
  }
  return deps.remote();
}
