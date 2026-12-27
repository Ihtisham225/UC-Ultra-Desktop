import { AccountPicker } from "@/components/AccountPicker";
import { Button } from "@/components/ui/button";

/**
 * "Expenses paid to: Supplier / Someone else" on the purchase form
 * (lib/purchase-money). Someone else = the shop paid the driver itself: the
 * expenses leave the account picked here and stay off the supplier's ledger.
 * ⚠️ COPIED to the desktop.
 */
export function ExpensesPaidTo({ apart, onApart, accountId, onAccount, autoDefault, expenses, supplierBill }: {
  apart: boolean;
  onApart: (apart: boolean) => void;
  accountId: string | null;
  onAccount: (id: string | null) => void;
  /** Off for a saved purchase that names no account: choosing one would move money. */
  autoDefault: boolean;
  /** Both already formatted as money. */
  expenses: string;
  supplierBill: string;
}) {
  return (
    <div className="border-t pt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Expenses paid to">
        <span className="text-sm font-semibold me-1">Expenses paid to</span>
        {([[false, "Supplier"], [true, "Someone else"]] as const).map(([value, label]) => (
          <Button
            key={label}
            type="button"
            size="sm"
            variant={apart === value ? "default" : "outline"}
            className="h-7 px-3 text-xs"
            aria-pressed={apart === value}
            data-enter-skip
            onClick={() => onApart(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {apart ? (
        <>
          <div className="sm:max-w-[50%]">
            <AccountPicker value={accountId} onChange={onAccount} label="Expenses paid from" autoDefault={autoDefault} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {expenses} leaves this account now. The supplier&apos;s bill is {supplierBill}.
          </p>
        </>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          The expenses are on the supplier&apos;s bill. Choose &quot;Someone else&quot; if you paid a driver or loader yourself.
        </p>
      )}
    </div>
  );
}
