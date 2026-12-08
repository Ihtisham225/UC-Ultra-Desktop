import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { useIsSuperAdmin } from "@/hooks/useIsSuperAdmin";
import { planAccess } from "@/lib/trustedClock";

export const RequireSubscription = ({ children }: { children: ReactNode }) => {
  const { currentShop, loading } = useShop();
  const { isSuperAdmin, loading: adminLoading } = useIsSuperAdmin();
  if (loading || adminLoading) return null;
  if (isSuperAdmin) return <>{children}</>;
  if (!planAccess(currentShop).active) return <Navigate to="/plan-required" replace />;
  return <>{children}</>;
};
