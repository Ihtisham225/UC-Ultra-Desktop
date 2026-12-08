import { Link, useLocation, useParams } from "react-router-dom";
import { Crown, History, Wallet } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
 * same horizontal tabs as Settings. Everything is read and changed on the
 * server over RPC: a subscription is billed centrally, so there is nothing to
 * keep offline.
 */
export default function Billing({ view, product }: { view: "subscriptions" | "details" | "payments" | "pay"; product?: "ucultra" | "zapzetta" }) {
  usePageMeta({ title: "Subscriptions — UCU", description: "Your branches' plans, payments and receipts.", path: "/billing" });
  const { shopId } = useParams();
  const { pathname } = useLocation();
  const contact = useSupportContact();
  const active = ITEMS.find((i) => i.to !== "/billing" && pathname.startsWith(i.to))?.to ?? "/billing";
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Billing</h1>
        <p className="text-muted-foreground text-sm mt-1">Each branch has its own plan. Its online store, if it has one, has its own plan on Zapzetta — shown and managed here too.</p>
      </div>
      <Tabs value={active}>
        <TabsList className="flex-wrap h-auto">
          {ITEMS.map(({ to, label, icon: Icon }) => (
            <TabsTrigger key={to} value={to} asChild>
              <Link to={to}><Icon className="size-3.5 mr-1.5" />{label}</Link>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <BillingClient view={view} shopId={shopId} product={product} contact={contact} />
    </div>
  );
}
