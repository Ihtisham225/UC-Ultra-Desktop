import { isCafe, usesRawMaterials } from "@/lib/cafe";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { isHandicraft } from "@/lib/handicraft";
import { isHospital } from "@/lib/hospital";
import { hospitalHasTill, servicesFor } from "@/lib/hospital-services";
import { isOil } from "@/lib/oil";
import { isLabEnabled } from "@/lib/lab";
import { clinicFor, tokensOn } from "@/lib/clinic-settings";
import { navPages, newActions, type NavContext } from "@/lib/app-nav";
import { featuresOf } from "@/lib/shop-features";
import { orderedNav } from "@/lib/nav-order";

/**
 * The pages and "new" actions the current user can reach in the current shop,
 * plus the sidebar's groups in the order the shop chose (Settings → Shop → Menu).
 */
export function useAppNav() {
  const { t, i18n } = useTranslation();
  const { shops, currentShop, role, hasPerm } = useShop();
  const ownsBranches = shops.filter((s) => s.is_owner).length > 1;
  const perms = usePermissions();

  return useMemo(() => {
    const ctx: NavContext = {
      t: (k) => t(k),
      craft: isHandicraft(currentShop),
      oil: isOil(currentShop),
      cafe: isCafe(currentShop),
      hospital: isHospital(currentShop),
      hospitalServices: servicesFor(currentShop),
      hospitalTill: hospitalHasTill(currentShop),
      tokens: tokensOn(currentShop),
      ownPatientsOnly: role !== "owner" && !!currentShop?.my_doctor_id && clinicFor(currentShop).own_patients_only,
      trackLots: !!currentShop?.track_lots,
      attendanceEnabled: !!currentShop?.attendance_enabled,
      rawMaterials: usesRawMaterials(currentShop),
      lab: isLabEnabled(currentShop),
      role,
      hasPerm,
      investorsEnabled: !!currentShop?.investors_enabled,
      chequesEnabled: !!currentShop?.cheques_enabled,
      daybookEnabled: !!currentShop?.daybook_enabled,
      onlineStore: !!currentShop?.online_store,
      extra: featuresOf(currentShop?.extra_features),
      ownsBranches,
      myEarnings: !!currentShop?.my_earnings,
      perms,
    };
    const pages = navPages(ctx);
    return { pages, groups: orderedNav(pages, currentShop?.nav_order ?? null), actions: newActions(ctx) };
    // `perms` is rebuilt every render from `role`, and the language decides the labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, i18n.language, currentShop, role, hasPerm, ownsBranches]);
}
