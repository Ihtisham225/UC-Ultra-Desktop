import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { DeliveryOrdersScreen } from "@/components/delivery-orders/DeliveryOrdersScreen";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import type { OrderSlipDto } from "@/lib/order-slip";
import type { DeliveryOrderFormData, DeliveryOrderRowDto, DeliveryOrdersApi } from "@/lib/delivery-orders";

type Res<T = object> = { ok: boolean; error?: string } & Partial<T>;

/**
 * Delivery orders on the terminal: the shared screen, over RPC. They live on
 * the server (they move nothing, so there is no offline copy to keep), so this
 * page needs a connection — the screen says so when it can't load.
 * ⚠️ rpc() is variadic: every argument on its own, never as an array.
 */
const api: DeliveryOrdersApi = {
  list: (status) => rpc<DeliveryOrderRowDto[]>("listDeliveryOrdersAction", status),
  save: async (id, input) => {
    const r = await rpc<Res<{ order: DeliveryOrderRowDto }>>("saveDeliveryOrderAction", id, input);
    return r.ok && r.order ? { ok: true as const, order: r.order } : { ok: false as const, error: r.error ?? "Could not save" };
  },
  setStatus: async (id, status) => {
    const r = await rpc<Res>("setDeliveryOrderStatusAction", id, status);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not update" };
  },
  remove: async (id) => {
    const r = await rpc<Res>("deleteDeliveryOrderAction", id);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not delete" };
  },
  slip: (id) => rpc<OrderSlipDto | null>("getDeliveryOrderSlipAction", id),
  formData: () => rpc<DeliveryOrderFormData>("loadDeliveryOrderFormAction"),
};

export default function DeliveryOrders() {
  usePageMeta({ title: "Delivery orders — UCU", description: "Write a delivery order for a customer, print it for the truck, and turn it into a bill.", path: "/delivery-orders" });
  const navigate = useNavigate();
  const { currentShop, hasPerm } = useShop();
  const [bill, setBill] = useState<Record<string, unknown> | null>(null);
  if (!currentShop) return null;

  const openBill = async (saleId: string) => {
    const sale = await rpc<Record<string, unknown> | null>("getSaleReceiptAction", saleId).catch(() => null);
    if (!sale) return toast.error("Could not open the bill");
    setBill({ ...sale, shop: currentShop });
  };

  return (
    <>
      <DeliveryOrdersScreen
        api={api}
        shop={{
          name: currentShop.name,
          address: currentShop.address ?? null,
          phone: currentShop.phone ?? null,
          currency: currentShop.currency ?? "PKR",
          receipt_header: currentShop.receipt_header ?? null,
          receipt_footer: currentShop.receipt_footer ?? null,
        }}
        salesmenEnabled={!!currentShop.salesmen_enabled}
        can={{
          create: hasPerm("delivery_orders", "create"),
          edit: hasPerm("delivery_orders", "edit"),
          remove: hasPerm("delivery_orders", "delete"),
          bill: hasPerm("pos", "view"),
        }}
        // The till picks the order up from the address and fills itself.
        onConvert={(o) => navigate(`/pos?from_do=${o.id}`)}
        onOpenBill={(id) => void openBill(id)}
      />
      {bill && <ReceiptDialog sale={bill} onClose={() => setBill(null)} />}
    </>
  );
}
