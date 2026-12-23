import { useShop } from "@/contexts/ShopContext";

/**
 * What the signed-in person may do, from their role's permission grid
 * (Staff → Roles). The owner may do everything; everyone else — managers
 * included — only what their role ticks. The server checks the same ticks
 * (requirePerm), so these only decide what is SHOWN.
 */
export function usePermissions() {
  const { role, hasPerm } = useShop();
  const isOwner = role === "owner";
  const isManager = role === "manager";
  const isCashier = role === "cashier";
  /** Adding or changing records in a module. */
  const manage = (m: string) => hasPerm(m, "create") || hasPerm(m, "edit");

  return {
    role,
    isOwner,
    isManager,
    isCashier,
    can: hasPerm,
    canManageProducts: manage("products"),
    canManagePurchases: manage("purchases"),
    canManageExpenses: manage("expenses"),
    canManageSuppliers: manage("suppliers"),
    canManageStaff: hasPerm("staff", "view"),
    canEditShop: hasPerm("settings", "edit"),
    canViewExpensesReport: hasPerm("analytics", "view"),
    /** The dashboard's gross profit tile and the cost on POS cards. */
    canSeeProfit: hasPerm("profit", "view"),
  };
}
