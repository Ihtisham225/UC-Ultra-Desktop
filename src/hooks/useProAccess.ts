import { useShop } from "@/contexts/ShopContext";
import { useIsSuperAdmin } from "@/hooks/useIsSuperAdmin";
import { planAccess } from "@/lib/trustedClock";

export function useProAccess() {
  const { currentShop } = useShop();
  const { isSuperAdmin } = useIsSuperAdmin();
  if (isSuperAdmin) {
    return { isPro: true, proUntil: null as Date | null, daysLeft: Infinity };
  }
  const a = planAccess(currentShop);
  return { isPro: a.active, proUntil: a.proUntil, daysLeft: a.daysLeft, inGrace: a.inGrace, tampered: a.tampered };
}
