/**
 * Delivery orders — shapes shared by the web screen, the desktop screen and
 * the server actions (delivery-orders/actions.ts). Types and wording only.
 * ⚠️ COPIED verbatim to the desktop (`src/lib/delivery-orders.ts`).
 */
import type { OrderSlipDto } from "@/lib/order-slip";
import type { SalesmanOption } from "@/lib/payroll";

export type DeliveryOrderStatus = "open" | "billed" | "cancelled";

export interface DeliveryOrderLineDto {
  id: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  /** Quantity and price are in this unit; unit_factor = stock units in one (null = it is the stock unit). */
  unit: string | null;
  unit_factor: number | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface DeliveryOrderRowDto {
  id: string;
  number: string;
  /** "order" = made here first; "bill" = a truck pass printed from a bill. */
  source: "order" | "bill";
  status: DeliveryOrderStatus;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  salesman_id: string | null;
  delivery_date: string | null;
  vehicle_number: string | null;
  driver_name: string | null;
  driver_phone: string | null;
  deliver_to: string | null;
  notes: string | null;
  total: number;
  sale_id: string | null;
  bill_number: string | null;
  billed_at: string | null;
  created_at: string;
  items_count: number;
  /** Empty for a pass printed from a bill: its goods are the bill's. */
  items: DeliveryOrderLineDto[];
}

export interface DeliveryOrderInput {
  customer_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  salesman_id?: string | null;
  delivery_date?: string | null;
  vehicle_number?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  deliver_to?: string | null;
  notes?: string | null;
  items: {
    product_id: string;
    variant_id?: string | null;
    product_name: string;
    unit?: string | null;
    unit_factor?: number | null;
    quantity: number;
    unit_price: number;
  }[];
}

/** One thing that can be put on an order: a product, or one variant of it. */
export interface DoProductOption {
  key: string;
  product_id: string;
  variant_id: string | null;
  name: string;
  /** Price of one stock unit, as the till would charge it. */
  price: number;
  unit: string | null;
  units: { name: string; factor: number }[];
  category_id?: string | null;
  category?: string | null;
  brand_id?: string | null;
  brand?: string | null;
}

export interface DoCustomerOption {
  id: string;
  party_number?: number | null;
  name: string;
  phone: string | null;
  is_archived?: boolean;
}

export interface DeliveryOrderFormData {
  customers: DoCustomerOption[];
  products: DoProductOption[];
  salesmen: SalesmanOption[];
  categories: { id: string; name: string; parent_id: string | null }[];
  brands: { id: string; name: string }[];
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** What each app plugs into the shared screen (server actions on the web, RPC on the terminal). */
export interface DeliveryOrdersApi {
  list: (status: DeliveryOrderStatus | "all") => Promise<DeliveryOrderRowDto[]>;
  save: (id: string | null, input: DeliveryOrderInput) => Promise<Result<{ order: DeliveryOrderRowDto }>>;
  setStatus: (id: string, status: "open" | "cancelled") => Promise<Result>;
  remove: (id: string) => Promise<Result>;
  slip: (id: string) => Promise<OrderSlipDto | null>;
  formData: () => Promise<DeliveryOrderFormData>;
}

export const DO_STATUS_LABEL: Record<DeliveryOrderStatus, string> = {
  open: "Open",
  billed: "Billed",
  cancelled: "Cancelled",
};
