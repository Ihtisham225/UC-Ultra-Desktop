import { Link, useLocation, useParams } from "react-router-dom";
import { Crown, History, Wallet } from "lucide-react";
import BillingClient from "@/components/billing/BillingClient";
import { useSupportContact } from "@/hooks/useSupportContact";
import { usePageMeta } from "@/hooks/usePageMeta";

const ITEMS = [
  { to: "/billing", label: "Subscriptions", icon: Crown },
  { to: "/billing/payments", label: "Payment history", icon: History },
  { to: "/billing/how-to-pay", label: "How to pay", icon: Wallet },
];

/**
 * Billing — the web's four screens (src/app/(app)/billing there), with the
 * same side menu. Everything is read and changed on the server over RPC: a
 * subscription is billed centrally, so there is nothing to keep offline.
 */
export default function Billing({ view }: { view: "subscriptions" | "details" | "payments" | "pay" }) {
  usePageMeta({ title: "Subscriptions — UCU", description: "Your branches' plans, payments and receipts.", path: "/billing" });
  const { shopId } = useParams();
  const { pathname } = useLocation();
  const contact = useSupportContact();
  const active = (to: string) =>
    to === "/billing" ? !ITEMS.some((i) => i.to !== "/billing" && pathname.startsWith(i.to)) : pathname.startsWith(to);
  return (
    <div className="max-w-6xl mx-auto md:flex md:gap-8">
      <aside className="md:w-56 shrink-0 mb-4 md:mb-0">
        <div className="text-sm font-semibold text-muted-foreground px-3 mb-2">Billing</div>
        <div className="flex md:flex-col gap-1 overflow-x-auto">
          {ITEMS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm whitespace-nowrap transition ${
                active(to) ? "bg-card shadow-sm border font-semibold" : "text-muted-foreground hover:bg-muted/60"
              }`}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <BillingClient view={view} shopId={shopId} contact={contact} />
      </div>
    </div>
  );
}
