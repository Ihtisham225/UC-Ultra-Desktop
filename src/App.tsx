import { lazy, Suspense } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { WhatsAppChooser } from "@/components/WhatsAppChooser";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ShopProvider, useShop } from "@/contexts/ShopContext";
import { clinicFor } from "@/lib/clinic-settings";
import { SearchProvider } from "@/contexts/SearchContext";
import { RequireAuth } from "@/components/RequireAuth";
import { RequireShop } from "@/components/RequireShop";
import { RequireRole } from "@/components/RequireRole";
import { RequireSubscription } from "@/components/RequireSubscription";
import { RequireSuperAdmin } from "@/components/RequireSuperAdmin";
import { AppLayout } from "@/components/layout/AppLayout";
import { setAccountOptionsLoader } from "@/components/AccountPicker";
import { setSalesmenLoader } from "@/components/SalesmanPicker";
import { loadSalesmen } from "@/lib/salesmenOptions";
import { loadAccountOptionsLocalFirst, type LocalAccountRow } from "@/lib/accountOptions";
import { getSession } from "@/lib/deviceSession";
import { getAll } from "@/lib/localDb";
import { rpc } from "@/lib/apiClient";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { OAuthBridge } from "@/components/OAuthBridge";
import { Skeleton } from "@/components/ui/skeleton";
import { useMobileKeyboardScroll } from "@/hooks/useMobileKeyboardScroll";
import { SyncProvider } from "@/components/SyncProvider";
import { TitleBar } from "@/components/TitleBar";
import { UpdateBanner } from "@/components/UpdateBanner";
import Accounts from "@/pages/Accounts";

// Lazy-load every route so the initial bundle stays small and the app boots fast.
const Auth = lazy(() => import("./pages/Auth"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const PendingInvite = lazy(() => import("./pages/PendingInvite"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const POS = lazy(() => import("./pages/POS"));
const Products = lazy(() => import("./pages/Products"));
const Categories = lazy(() => import("./pages/Categories"));
const Brands = lazy(() => import("./pages/Brands"));
const Production = lazy(() => import("./pages/Production"));
const RawMaterials = lazy(() => import("./pages/RawMaterials"));
const WriteOffs = lazy(() => import("./pages/WriteOffs"));
const Sales = lazy(() => import("./pages/Sales"));
const Returns = lazy(() => import("./pages/Returns"));
const NewReturn = lazy(() => import("./pages/NewReturn"));
const Customers = lazy(() => import("./pages/CustomersRouter"));
const PatientsRouter = lazy(() => import("./pages/PatientsRouter"));
// Hospital shops. Server-side over RPC with no offline store, like the craft
// screens — a hospital runs on a desk with a line, not a market stall.
const Visits = lazy(() => import("./pages/Visits"));
const Tokens = lazy(() => import("./pages/Tokens"));
const Procedures = lazy(() => import("./pages/Procedures"));
const Sessions = lazy(() => import("./pages/Sessions"));
const Admissions = lazy(() => import("./pages/Admissions"));
const Discharges = lazy(() => import("./pages/Discharges"));
const InventoryHealth = lazy(() => import("./pages/InventoryHealth"));
// HR, behind Settings → Attendance. Every store type, not just hospitals.
const Attendance = lazy(() => import("./pages/Attendance"));
const Rosters = lazy(() => import("./pages/Rosters"));
const Leaves = lazy(() => import("./pages/Leaves"));
const OilChanges = lazy(() => import("./pages/OilChanges"));
const Vehicles = lazy(() => import("./pages/Vehicles"));
const Settings = lazy(() => import("./pages/Settings"));
const Staff = lazy(() => import("./pages/Staff"));
const Purchases = lazy(() => import("./pages/Purchases"));
const DeliveryOrders = lazy(() => import("./pages/DeliveryOrders"));
const TillClosing = lazy(() => import("./pages/TillClosing"));
const Instalments = lazy(() => import("./pages/Instalments"));
const Quotations = lazy(() => import("./pages/Quotations"));
const StockCounts = lazy(() => import("./pages/StockCounts"));
const Transfers = lazy(() => import("./pages/Transfers"));
const Repairs = lazy(() => import("./pages/Repairs"));
const AllBranches = lazy(() => import("./pages/AllBranches"));
const PurchaseOrders = lazy(() => import("./pages/PurchaseOrders"));
const MaterialPurchases = lazy(() => import("./pages/MaterialPurchases"));
const Daybook = lazy(() => import("./pages/Daybook"));
const JobWork = lazy(() => import("./pages/JobWork"));
const Making = lazy(() => import("./pages/Making"));
const Expenses = lazy(() => import("./pages/Expenses"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Reports = lazy(() => import("./pages/Reports"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Lab = lazy(() => import("./pages/Lab"));
const LabResults = lazy(() => import("./pages/LabResults"));
const Billing = lazy(() => import("./pages/Billing"));

const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminRecords = lazy(() => import("./pages/admin/AdminRecords"));
const AdminAudit = lazy(() => import("./pages/admin/AdminAudit"));
const AdminRevenue = lazy(() => import("./pages/admin/AdminRevenue"));
const AdminAnnouncements = lazy(() => import("./pages/admin/AdminAnnouncements"));
const AdminNotifications = lazy(() => import("./pages/admin/AdminNotifications"));
const AdminPlans = lazy(() => import("./pages/admin/AdminPlans"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const Activity = lazy(() => import("./pages/Activity"));
const SellOnline = lazy(() => import("./pages/SellOnline"));
const OnlineOrders = lazy(() => import("./pages/OnlineOrders"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Support = lazy(() => import("./pages/Support"));
const Debts = lazy(() => import("./pages/Debts"));
const Investors = lazy(() => import("./pages/Investors"));
const Payroll = lazy(() => import("./pages/Payroll"));
const PayrollPayslip = lazy(() => import("./pages/PayrollPayslip"));
const MyEarnings = lazy(() => import("./pages/MyEarnings"));
const MyPayslip = lazy(() => import("./pages/MyPayslip"));
const PayrollEmployee = lazy(() => import("./pages/PayrollEmployee"));
const Shelves = lazy(() => import("./pages/Shelves"));
const Assets = lazy(() => import("./pages/Assets"));
const Zakat = lazy(() => import("./pages/Zakat"));
const Cheques = lazy(() => import("./pages/Cheques"));
const Suppliers = lazy(() => import("./pages/Suppliers"));
const PlanRequired = lazy(() => import("./pages/PlanRequired"));
const Pricing = lazy(() => import("./pages/Pricing"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Refunds = lazy(() => import("./pages/Refunds"));


const queryClient = new QueryClient();

const Shell = ({ children }: { children: React.ReactNode }) => (
  <RequireAuth><RequireShop><AppLayout>{children}</AppLayout></RequireShop></RequireAuth>
);

// The shared AccountPicker asks the host how to fetch options. The desktop
// reads its own synced copy first (lib/accountOptions) — asking the server
// every time hid the picker on a weak line and payments saved with no account.
setAccountOptionsLoader(() =>
  loadAccountOptionsLocalFirst({
    shopId: () => getSession()?.currentShopId,
    local: (shopId) => getAll<LocalAccountRow>("money_accounts", shopId),
    remote: () => rpc("listAccountOptionsAction"),
  }),
);

setSalesmenLoader(loadSalesmen);

const SubShell = ({ children }: { children: React.ReactNode }) => (
  <RequireAuth><RequireShop><RequireSubscription><AppLayout>{children}</AppLayout></RequireSubscription></RequireShop></RequireAuth>
);

// Dedicated super-admin shell — no store (POS) chrome, and no shop required.
const AdminShell = ({ children }: { children: React.ReactNode }) => (
  <RequireAuth><RequireSuperAdmin><AdminLayout>{children}</AdminLayout></RequireSuperAdmin></RequireAuth>
);


const RouteFallback = () => (
  <div className="p-4 lg:p-8 space-y-6 animate-in fade-in duration-300" aria-busy="true" aria-live="polite">
    {/* Page header */}
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-9 w-28" />
    </div>

    {/* Stat cards */}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-4 space-y-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>

    {/* Table / list */}
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="p-4 border-b flex items-center justify-between gap-3">
        <Skeleton className="h-9 w-full max-w-xs" />
        <Skeleton className="h-9 w-24" />
      </div>
      <div className="divide-y">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="p-4 flex items-center gap-4">
            <Skeleton className="h-10 w-10 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-8 w-20 hidden sm:block" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

const HomeRoute = () => {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (!user) return <Auth />;
  // Pure dispatcher: super admins land on the admin dashboard, everyone else
  // on the store dashboard. The store nav links to /dashboard directly so a
  // super admin browsing a store isn't bounced back to the admin area.
  if (user.is_super_admin) return <Navigate to="/admin" replace />;
  return <Navigate to="/dashboard" replace />;
};

/** A doctor held to their own patients has no hospital-wide page: their day is the waiting list. */
const DashboardRoute = () => {
  const { currentShop, role } = useShop();
  if (role && role !== "owner" && currentShop?.my_doctor_id && clinicFor(currentShop).own_patients_only) return <Navigate to="/visits" replace />;
  return <Dashboard />;
};

const App = () => {
  useMobileKeyboardScroll();
  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-right" richColors />
      <WhatsAppChooser />
      <TitleBar />
      <UpdateBanner />
      <HashRouter>
        <AuthProvider>
          <ShopProvider>
            <SyncProvider>
            <SearchProvider>
            <OAuthBridge />
            <ErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/auth" element={<Auth />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/refunds" element={<Refunds />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
              <Route path="/pending-invite" element={<RequireAuth><PendingInvite /></RequireAuth>} />
              <Route path="/plan-required" element={<RequireAuth><RequireShop><PlanRequired /></RequireShop></RequireAuth>} />
              <Route path="/" element={<HomeRoute />} />
              <Route path="/dashboard" element={<SubShell><DashboardRoute /></SubShell>} />
              <Route path="/pos" element={<SubShell><POS /></SubShell>} />
              <Route path="/products" element={<SubShell><Products /></SubShell>} />
              <Route path="/categories" element={<SubShell><RequireRole roles={["owner", "manager"]}><Categories /></RequireRole></SubShell>} />
              <Route path="/brands" element={<SubShell><RequireRole roles={["owner", "manager"]}><Brands /></RequireRole></SubShell>} />
              <Route path="/production" element={<SubShell><RequireRole roles={["owner", "manager"]}><Production /></RequireRole></SubShell>} />
              <Route path="/raw-materials" element={<SubShell><RequireRole roles={["owner", "manager"]}><RawMaterials /></RequireRole></SubShell>} />
              <Route path="/write-offs" element={<SubShell><RequireRole roles={["owner", "manager"]}><WriteOffs /></RequireRole></SubShell>} />
              <Route path="/delivery-orders" element={<SubShell><DeliveryOrders /></SubShell>} />
              <Route path="/till-closing" element={<SubShell><TillClosing /></SubShell>} />
              <Route path="/instalments" element={<SubShell><Instalments /></SubShell>} />
              <Route path="/quotations" element={<SubShell><Quotations /></SubShell>} />
              <Route path="/stock-counts" element={<SubShell><StockCounts /></SubShell>} />
              <Route path="/transfers" element={<SubShell><Transfers /></SubShell>} />
              <Route path="/repairs" element={<SubShell><Repairs /></SubShell>} />
              <Route path="/branches" element={<SubShell><RequireRole roles={["owner"]}><AllBranches /></RequireRole></SubShell>} />
              <Route path="/sales" element={<SubShell><Sales /></SubShell>} />
              <Route path="/returns" element={<SubShell><Returns /></SubShell>} />
              <Route path="/returns/new" element={<SubShell><NewReturn /></SubShell>} />
              <Route path="/customers" element={<SubShell><Customers /></SubShell>} />
              <Route path="/debts" element={<SubShell><RequireRole roles={["owner", "manager"]}><Debts /></RequireRole></SubShell>} />
              <Route path="/cheques" element={<SubShell><RequireRole roles={["owner", "manager"]}><Cheques /></RequireRole></SubShell>} />
              <Route path="/investors" element={<SubShell><RequireRole roles={["owner", "manager"]}><Investors /></RequireRole></SubShell>} />
              <Route path="/my-earnings" element={<SubShell><MyEarnings /></SubShell>} />
              <Route path="/my-earnings/:id" element={<SubShell><MyPayslip /></SubShell>} />
              <Route path="/payroll" element={<SubShell><RequireRole roles={["owner", "manager"]}><Payroll /></RequireRole></SubShell>} />
              <Route path="/payroll/payslips/:id" element={<SubShell><RequireRole roles={["owner", "manager"]}><PayrollPayslip /></RequireRole></SubShell>} />
              <Route path="/payroll/employees/:id" element={<SubShell><RequireRole roles={["owner", "manager"]}><PayrollEmployee /></RequireRole></SubShell>} />
              <Route path="/shelves" element={<SubShell><RequireRole roles={["owner", "manager"]}><Shelves /></RequireRole></SubShell>} />
              <Route path="/assets" element={<SubShell><RequireRole roles={["owner", "manager"]}><Assets /></RequireRole></SubShell>} />
              <Route path="/zakat" element={<SubShell><RequireRole roles={["owner", "manager"]}><Zakat /></RequireRole></SubShell>} />
              <Route path="/purchases" element={<SubShell><RequireRole roles={["owner", "manager"]}><Purchases /></RequireRole></SubShell>} />
              <Route path="/purchase-orders" element={<SubShell><RequireRole roles={["owner", "manager"]}><PurchaseOrders /></RequireRole></SubShell>} />
              <Route path="/daybook" element={<SubShell><RequireRole roles={["owner", "manager"]}><Daybook /></RequireRole></SubShell>} />
              <Route path="/material-purchases" element={<SubShell><RequireRole roles={["owner", "manager"]}><MaterialPurchases /></RequireRole></SubShell>} />
              <Route path="/making" element={<SubShell><RequireRole roles={["owner", "manager"]}><Making /></RequireRole></SubShell>} />
              <Route path="/job-work" element={<SubShell><RequireRole roles={["owner", "manager"]}><JobWork /></RequireRole></SubShell>} />
              <Route path="/suppliers" element={<SubShell><RequireRole roles={["owner", "manager"]}><Suppliers /></RequireRole></SubShell>} />
              <Route path="/expenses" element={<SubShell><RequireRole roles={["owner", "manager"]}><Expenses /></RequireRole></SubShell>} />
              <Route path="/staff" element={<SubShell><RequireRole roles={["owner"]}><Staff /></RequireRole></SubShell>} />
              <Route path="/analytics" element={<SubShell><RequireRole roles={["owner", "manager"]}><Analytics /></RequireRole></SubShell>} />
              <Route path="/reports" element={<SubShell><RequireRole roles={["owner", "manager"]}><Reports /></RequireRole></SubShell>} />
              <Route path="/inventory" element={<SubShell><RequireRole roles={["owner", "manager"]}><Inventory /></RequireRole></SubShell>} />
              <Route path="/patients" element={<SubShell><PatientsRouter /></SubShell>} />
              <Route path="/tokens" element={<SubShell><Tokens /></SubShell>} />
              <Route path="/visits" element={<SubShell><Visits /></SubShell>} />
              <Route path="/procedures" element={<SubShell><RequireRole roles={["owner", "manager"]}><Procedures /></RequireRole></SubShell>} />
              <Route path="/sessions" element={<SubShell><Sessions /></SubShell>} />
              <Route path="/admissions" element={<SubShell><Admissions /></SubShell>} />
              <Route path="/discharges" element={<SubShell><Discharges /></SubShell>} />
              <Route path="/inventory-health" element={<SubShell><RequireRole roles={["owner", "manager"]}><InventoryHealth /></RequireRole></SubShell>} />
              {/* ⚠️ Attendance takes no role: staff check themselves in, and
                  gating it would lock out the people being registered. */}
              <Route path="/attendance" element={<SubShell><Attendance /></SubShell>} />
              <Route path="/rosters" element={<SubShell><RequireRole roles={["owner", "manager"]}><Rosters /></RequireRole></SubShell>} />
              <Route path="/leaves" element={<SubShell><Leaves /></SubShell>} />
              <Route path="/oil-changes" element={<SubShell><OilChanges /></SubShell>} />
              <Route path="/vehicles" element={<SubShell><Vehicles /></SubShell>} />
              <Route path="/accounts" element={<SubShell><Accounts /></SubShell>} />
              {/* Who did what in this store. Owner/manager only, matching the
                  server action's own guard. */}
              <Route path="/activity" element={<SubShell><RequireRole roles={["owner", "manager"]}><Activity /></RequireRole></SubShell>} />
              <Route path="/online-orders" element={<SubShell><OnlineOrders /></SubShell>} />
              <Route path="/sell-online" element={<SubShell><RequireRole roles={["owner"]}><SellOnline /></RequireRole></SubShell>} />
              <Route path="/lab" element={<SubShell><Lab /></SubShell>} />
              <Route path="/lab-results" element={<SubShell><LabResults /></SubShell>} />
              <Route path="/billing" element={<Shell><Billing view="subscriptions" /></Shell>} />
              <Route path="/billing/payments" element={<Shell><Billing view="payments" /></Shell>} />
              <Route path="/billing/how-to-pay" element={<Shell><Billing view="pay" /></Shell>} />
              <Route path="/billing/:shopId" element={<Shell><Billing view="details" /></Shell>} />
              <Route path="/billing/:shopId/online" element={<Shell><Billing view="details" product="zapzetta" /></Shell>} />
              <Route path="/admin" element={<AdminShell><AdminOverview /></AdminShell>} />
              <Route path="/admin/revenue" element={<AdminShell><AdminRevenue /></AdminShell>} />
              <Route path="/admin/shops" element={<AdminShell><AdminRecords section="shops" /></AdminShell>} />
              <Route path="/admin/users" element={<AdminShell><AdminRecords section="users" /></AdminShell>} />
              <Route path="/admin/audit" element={<AdminShell><AdminAudit /></AdminShell>} />
              <Route path="/admin/announcements" element={<AdminShell><AdminAnnouncements /></AdminShell>} />
              <Route path="/admin/notifications" element={<AdminShell><AdminNotifications /></AdminShell>} />
              <Route path="/admin/plans" element={<AdminShell><AdminPlans /></AdminShell>} />
              <Route path="/admin/settings" element={<AdminShell><AdminSettings /></AdminShell>} />
              
              <Route path="/settings" element={<Shell><Settings /></Shell>} />
              <Route path="/support" element={<Shell><Support /></Shell>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            </ErrorBoundary>
            </SearchProvider>
            </SyncProvider>
          </ShopProvider>
        </AuthProvider>
      </HashRouter>
    </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
