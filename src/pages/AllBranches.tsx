import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { AllBranchesScreen } from "@/components/branches/AllBranchesScreen";
import type { BranchesApi } from "@/lib/all-branches";

/** Every store the owner has, side by side: the shared screen, over RPC. */
export default function AllBranches() {
  usePageMeta({ title: "All branches — UCU", description: "Every store you own, side by side.", path: "/branches" });
  const navigate = useNavigate();
  const { currentShop, setCurrentShopId } = useShop();
  const api = useMemo<BranchesApi>(() => ({
    load: (...a) => rpc("loadAllBranchesAction", ...a),
    openStore: async (id) => { await setCurrentShopId(id); navigate("/dashboard"); },
  }), [navigate, setCurrentShopId]);
  return currentShop ? <AllBranchesScreen api={api} /> : null;
}
