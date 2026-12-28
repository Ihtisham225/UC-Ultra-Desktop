import { ReactNode, useState, useSyncExternalStore } from "react";
import { moduleForPath } from "@/lib/route-permissions";
import { isHospital } from "@/lib/hospital";
import { NavLink, useLocation, Link, useNavigate } from "react-router-dom";
import { NotificationBell, setNotificationsLoader } from "@/components/NotificationBell";
import { rpc } from "@/lib/apiClient";
import type { AppNotification } from "@/lib/notifications";

// The bell's items are built on the server from the live books. Offline the
// call fails and the bell keeps the last list it had.
setNotificationsLoader(() => rpc<AppNotification[]>("listNotificationsAction"));
import { LogOut, Store, ChevronDown, Sparkles, ShieldAlert, Calculator, Keyboard, PanelLeft } from "lucide-react";
import { FloatingCalculator, type CalculatorState } from "@/components/FloatingCalculator";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useShop } from "@/contexts/ShopContext";
import { useProAccess } from "@/hooks/useProAccess";
import { useIsSuperAdmin } from "@/hooks/useIsSuperAdmin";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useWaitingOnlineOrders } from "@/hooks/useWaitingOnlineOrders";
import { ProBadge } from "@/components/ProBadge";

import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { GlobalSearch } from "@/components/GlobalSearch";
import TodayClock from "@/components/TodayClock";
import { InstallPwaButton } from "@/components/InstallPwaButton";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import { Logo } from "@/components/Logo";
import { AppearanceSync } from "@/components/appearance/AppearanceSync";
import { PrivacyProvider } from "@/components/security/PrivacyProvider";
import { PrivateGate } from "@/components/security/PrivateGate";
import { WhatsNew } from "@/components/announcements/WhatsNew";
import { AppShortcuts } from "@/components/shortcuts/AppShortcuts";
import { SideItemBody, SideItemDot, sideItemGrow } from "@/components/layout/SideItem";
import { useAppNav } from "@/hooks/useAppNav";
import { useIsMac } from "@/hooks/useIsMac";
import { navSectionLabel, type NavPage } from "@/lib/app-nav";
import { appShortcutLabel, openShortcutPopup } from "@/lib/shortcuts";

type NavItem = Pick<NavPage, "to" | "label" | "icon">;

/** Small caps heading over each group of sidebar links. */
const SectionHeading = ({ children }: { children: ReactNode }) => (
  <p className="side-heading text-[10px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/50">
    {children}
  </p>
);

/**
 * Whether Ctrl/Cmd+B has shrunk the sidebar to its icons. Remembered on this machine; read
 * through useSyncExternalStore so every screen agrees the moment it flips.
 */
const SIDEBAR_KEY = "ucu.sidebarHidden";
const sidebarListeners = new Set<() => void>();
let sidebarHiddenFallback = false;
const readSidebarHidden = () => {
  try { return localStorage.getItem(SIDEBAR_KEY) === "1"; } catch { return sidebarHiddenFallback; }
};
const subscribeSidebar = (listener: () => void) => {
  sidebarListeners.add(listener);
  return () => { sidebarListeners.delete(listener); };
};
/** The width only slides once someone presses the button, not on page load. */
let sidebarToggled = false;
const toggleSidebar = () => {
  sidebarToggled = true;
  const next = !readSidebarHidden();
  sidebarHiddenFallback = next;
  try { localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0"); } catch { /* storage blocked — kept in memory */ }
  sidebarListeners.forEach((l) => l());
};

export const AppLayout = ({ children }: { children: ReactNode }) => {
  const { user, signOut } = useAuth();
  const { shops, currentShop, setCurrentShopId, role, hasPerm } = useShop();
  const { isPro, daysLeft } = useProAccess();
  const { setTheme, resolved: resolvedTheme } = useTheme();
  const { isSuperAdmin } = useIsSuperAdmin();
  const { t } = useTranslation();
  const loc = useLocation();
  const navigate = useNavigate();
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcState, setCalcState] = useState<CalculatorState>({ expr: "", display: "0" });

  // The one page list — shared with Go to (Ctrl/Cmd+G) and Add new (Ctrl/Cmd+E),
  // so the sidebar and the popups can't disagree about what this user may open.
  const { pages: nav, groups, actions } = useAppNav();
  const isMac = useIsMac();
  // Ctrl/Cmd+B shrinks the sidebar to icons.
  const sidebarHidden = useSyncExternalStore(subscribeSidebar, readSidebarHidden, () => false);

  // Match the exact route or a real sub-path — plain startsWith would light
  // up "/lab" when you're on "/lab-results" — and only the CLOSEST match, so
  // "/returns/new" lights Point of Return, not Returns as well.
  /** The module whose View the open page needs (lib/route-permissions). */
  const pageModule = moduleForPath(loc.pathname, isHospital(currentShop));
  const matches = (to: string) => loc.pathname === to || (to !== "/" && loc.pathname.startsWith(to + "/"));
  const activeTo = nav.filter((i) => matches(i.to)).sort((a, b) => b.to.length - a.to.length)[0]?.to ?? null;

  const waitingOrders = useWaitingOnlineOrders();

  const renderItem = (item: NavItem) => {
    const active = item.to === activeTo;
    const count = item.to === "/online-orders" ? waitingOrders : 0;
    return (
      <div key={item.to} className="side-slot">
        <Link to={item.to} className="side-item" data-active={active} aria-current={active ? "page" : undefined} {...sideItemGrow}>
          <SideItemBody icon={item.icon} label={item.label} count={count} />
        </Link>
        <SideItemDot count={count} />
      </div>
    );
  };

  return (
    // Private pages and figures (Settings → Security) — unlocked per page.
    <PrivacyProvider userId={user?.id} shopId={currentShop?.id} pathname={loc.pathname}>
    <div className="app-backdrop min-h-screen flex flex-col">
      {/* ── Full-width glass titlebar / header ──
          Edge to edge rather than floating: it is the window's drag area and
          the macOS window buttons sit at a fixed spot in it. */}
      <header
        className="drag-region app-chrome app-chrome-bar sticky top-0 z-30 shrink-0"
      >
        {/* The flex row is NOT no-drag — only individual interactive elements are */}
        <div className="flex items-center gap-3 h-14">
          {/* Traffic-light spacer — drag region passes through here */}
          <div className="hidden lg:block w-[5.5rem] shrink-0" />

          {/* Brand — static, draggable */}
          <div className="no-drag-region hidden lg:flex items-center gap-2.5 shrink-0 pe-3 border-r border-sidebar-border mr-1">
            <Logo size="sm" />
            <div className="leading-tight">
              <div className="font-bold text-sm">{t("app.name")}</div>
              <div className="text-[9px] uppercase tracking-wider text-sidebar-foreground/55">{t("app.tagline")}</div>
            </div>
          </div>

          <div className="no-drag-region hidden lg:block shrink-0 -ms-2">
            <Button
              variant="ghost" size="icon" onClick={toggleSidebar}
              aria-label={sidebarHidden ? "Open the sidebar" : "Shrink the sidebar to icons"}
              title={`${sidebarHidden ? "Open the sidebar" : "Shrink the sidebar to icons"} (${appShortcutLabel("sidebar", isMac)})`}
            >
              <PanelLeft className="size-4.5" />
            </Button>
          </div>

          {/* Mobile brand */}
          <div className="no-drag-region lg:hidden flex items-center gap-2 pl-4 shrink-0">
            <Logo size="sm" />
          </div>

          {/* Shop switcher */}
          <div className="no-drag-region flex items-center gap-2 min-w-0 pl-2 lg:pl-0 lg:shrink-0">
            {role === "owner" ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5 min-w-0 max-w-[200px]">
                    <Store className="size-4 text-primary shrink-0" />
                    <span className="font-semibold truncate">{currentShop?.name ?? t("layout.selectShop")}</span>
                    {role && <span className="hidden sm:inline-flex text-[10px] uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold shrink-0">{t(`staff.${role}` as const, { defaultValue: role })}</span>}
                    <ChevronDown className="size-3.5 opacity-50 shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                  <DropdownMenuLabel>{t("layout.yourShops")}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {shops.map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => setCurrentShopId(s.id)}>
                      <Store className="size-4 me-2" /> {s.name}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <NavLink to="/onboarding">{t("layout.createShop")}</NavLink>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md border min-w-0 max-w-full">
                <Store className="size-4 text-primary shrink-0" />
                <span className="font-semibold truncate">{currentShop?.name ?? ""}</span>
                {role && <span className="hidden sm:inline-flex text-[10px] uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold shrink-0">{role === "cashier" && currentShop?.my_doctor_id ? "Doctor" : t(`staff.${role}` as const, { defaultValue: role })}</span>}
              </div>
            )}
          </div>

          {/* Global search — centred flex-1, draggable gaps on either side */}
          <div className="no-drag-region chrome-search hidden lg:flex flex-1 min-w-0 justify-center px-4">
            <GlobalSearch variant="desktop-bar" />
          </div>

          {/* Right actions */}
          <div className="no-drag-region flex items-center gap-0.5 shrink-0 pr-3 ml-auto lg:ml-0">
            {/* Only where there's room: day + time from xl, the date too from 2xl (TodayClock). */}
            <TodayClock compact className="hidden xl:flex" />
            <Button
              variant="ghost" size="icon" onClick={() => openShortcutPopup("shortcuts")}
              className="hidden lg:inline-flex" aria-label="Keyboard shortcuts"
              title={`Keyboard shortcuts (${appShortcutLabel("shortcuts", isMac)})`}
            >
              <Keyboard className="size-4.5" />
            </Button>
            <WhatsNew navigate={(href) => navigate(href)} />
            <NotificationBell shopId={currentShop?.id} navigate={(href) => navigate(href)} />
            <Button variant="ghost" size="icon" onClick={() => setCalcOpen(true)} aria-label="Calculator" title={`Calculator (${appShortcutLabel("calculator", isMac)})`}>
              <Calculator className="size-4.5" />
            </Button>
            <LanguageToggle />
            <ThemeToggle />
            <InstallPwaButton />
          </div>
        </div>
      </header>

      {/* ── Body: sidebar + main ── */}
      <div className="flex flex-1 min-h-0 gap-4 p-3 lg:p-4">
      {/* Sidebar — a floating glass panel, like the daily-cup shell. Grouped by
          what the page is FOR; sections come from app-nav, shared with Go to. */}
      <aside
        className={cn(
          "side-panel app-chrome hidden lg:flex flex-col rounded-3xl text-sidebar-foreground shrink-0",
          "self-start sticky top-[4.5rem] h-[calc(100vh-5.5rem)]",
        )}
        data-rail={sidebarHidden || undefined}
        data-animate={sidebarToggled || undefined}
      >
        <nav className="side-scroll flex-1 min-h-0">
          <div className="side-list space-y-3">
          {groups.map(({ section, items }) => (
            <div key={section} className="side-group">
              <SectionHeading>{navSectionLabel(section)}</SectionHeading>
              {items.map((item) => renderItem(item))}
            </div>
          ))}
          {isSuperAdmin && (
            <div className="side-group">
              <SectionHeading>Platform</SectionHeading>
              {renderItem({ to: "/admin", label: t("nav.adminDashboard"), icon: ShieldAlert })}
            </div>
          )}
          </div>
        </nav>

        {/* Icons only: the footer's links as the same growing circles. */}
        <div className="side-rail-only px-[11px] py-3 border-t border-sidebar-border">
          {isPro && role === "owner" && (
            <div className="side-slot">
              <Link to="/billing" className="side-item" {...sideItemGrow}>
                <SideItemBody icon={Sparkles} label={`${t("layout.subscriptionActive")} · ${t("common.daysLeft", { count: daysLeft })}`} />
              </Link>
            </div>
          )}
          <div className="side-slot">
            <button type="button" onClick={signOut} className="side-item" {...sideItemGrow}>
              <SideItemBody icon={LogOut} label={t("common.signOut")} />
            </button>
          </div>
        </div>
        <div className="side-open-only p-3 border-t border-sidebar-border space-y-2">
          {/* The two shortcuts worth learning first, where the eye already goes. */}
          <div className="flex items-center justify-between gap-2 px-3 text-[11px] text-sidebar-foreground/60">
            <button type="button" onClick={() => openShortcutPopup("goTo")} className="flex items-center gap-1.5 hover:text-sidebar-foreground">
              <kbd className="font-mono rounded border border-sidebar-border px-1">{appShortcutLabel("goTo", isMac)}</kbd> Go to
            </button>
            <button type="button" onClick={() => openShortcutPopup("addNew")} className="flex items-center gap-1.5 hover:text-sidebar-foreground">
              <kbd className="font-mono rounded border border-sidebar-border px-1">{appShortcutLabel("addNew", isMac)}</kbd> Add new
            </button>
          </div>
          {isPro && role === "owner" && (
            <Link to="/billing" className="flex items-center gap-2 rounded-xl px-3 py-1.5 bg-primary/10 border border-primary/20 hover:bg-primary/15 transition-colors">
              <Sparkles className="size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 leading-tight">
                <span className="block text-xs font-semibold text-primary truncate">{t("layout.subscriptionActive")}</span>
                <span className="block text-[11px] text-sidebar-foreground/60 truncate">{t("common.daysLeft", { count: daysLeft })}</span>
              </span>
            </Link>
          )}
          <div className="flex items-center gap-2 rounded-xl bg-sidebar-accent px-3 py-2">
            <div className="min-w-0 flex-1 text-xs">
              <div className="text-sidebar-foreground/55">{t("layout.signedInAs")}</div>
              <div className="font-medium truncate">{user?.email}</div>
            </div>
            <Button
              variant="ghost" size="icon" onClick={signOut}
              className="size-8 shrink-0 text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent"
              title={t("common.signOut")} aria-label={t("common.signOut")}
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        {/* Platform notices sit above the subscription warning: one is from us,
            the other is about their own account. */}
        <AnnouncementBanner />

        {isPro && daysLeft > 0 && daysLeft <= 10 && (
          <div className="shrink-0">
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-sm flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 shrink-0" />
                <span>Your subscription expires in <b>{daysLeft} day{daysLeft === 1 ? "" : "s"}</b>. Please contact <b>Tech Town Swat</b> to renew.</span>
              </div>
              <Link to="/support" className="text-xs font-semibold underline underline-offset-2 hover:opacity-80">Contact support</Link>
            </div>
          </div>
        )}
        <main className="flex-1 min-w-0 px-1 lg:px-4 pt-1 pb-24 lg:pb-6">
          <PrivateGate pathname={loc.pathname}>
            {pageModule && !hasPerm(pageModule, "view") ? (
              <div className="mx-auto max-w-md mt-16 rounded-xl border bg-card p-6 text-center space-y-2">
                <h2 className="text-lg font-semibold">Your role can&apos;t open this page</h2>
                <p className="text-sm text-muted-foreground">Ask the owner to allow it under Staff → Roles.</p>
              </div>
            ) : children}
          </PrivateGate>
        </main>
      </div>
      </div>

      {/* Mobile bottom navigation */}
      <AppearanceSync userId={user?.id} />
      <MobileBottomNav />

      <AppShortcuts
        pages={nav}
        actions={actions}
        onToggleSidebar={toggleSidebar}
        onToggleCalculator={() => setCalcOpen((o) => !o)}
        onToggleTheme={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        calculatorOpen={calcOpen}
        platform="desktop"
      />

      <FloatingCalculator
        open={calcOpen}
        onMinimize={() => setCalcOpen(false)}
        state={calcState}
        setState={setCalcState}
      />
    </div>
    </PrivacyProvider>
  );
};
