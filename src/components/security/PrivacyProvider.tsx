/**
 * Private pages and figures, and what is unlocked right now.
 *
 * A correct authenticator code unlocks ONE thing — the page you're on, or the
 * figure you tapped — and only for as long as you stay on this page. Moving
 * to another page locks everything again, so a screen left open on the
 * counter never stays unlocked.
 *
 * What is private is chosen in each store on its own, and cached locally per
 * person and store, so a computer that goes
 * offline doesn't simply show everything (and can't unlock either — codes are
 * checked on the server).
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/components/security/`).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { normalizePrivacy, type PrivacySettings } from "@/lib/privacy";
import { securityApi } from "@/components/security/security-api";
import { MfaDialog } from "@/components/security/MfaDialog";

interface PrivacyContextValue {
  /** Null until known. */
  mfaEnabled: boolean | null;
  privacy: PrivacySettings;
  isPrivate: (key: string) => boolean;
  /** Private and not unlocked on this page. */
  isLocked: (key: string) => boolean;
  /** Ask for a code; resolves to the unlock token, or null if cancelled. */
  unlock: (key: string, label?: string) => Promise<string | null>;
  /** The token from the last unlock on this page (for server-side figures). */
  token: string | null;
  /** An owner's code has opened this store's locked reports, on this page. */
  isStoreOpen: (shopId: string) => boolean;
  /**
   * Ask for an OWNER's code (lib/store-locks). `keep` leaves the store's locked
   * reports open until this page is left; otherwise it buys one look.
   */
  unlockStore: (shopId: string, label: string, keep: boolean) => Promise<string | null>;
  /** Re-read after Settings → Security changes. */
  refresh: () => Promise<void>;
}

/** `store` = the shop whose locked reports an owner's code has opened. */
type Unlocked = { keys: string[]; token: string | null; store: string | null };
const NOTHING: Unlocked = { keys: [], token: null, store: null };

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

/** A little under the server's 30 minutes, so the screen locks first. */
const STORE_OPEN_MS = 29 * 60_000;

const cacheKey = (userId: string, shopId: string) => `ucu.privacy.${userId}.${shopId}`;

function readCache(userId: string, shopId: string): { mfa: boolean; privacy: PrivacySettings } | null {
  try {
    const raw = localStorage.getItem(cacheKey(userId, shopId));
    if (!raw) return null;
    const p = JSON.parse(raw) as { mfa?: boolean; privacy?: unknown };
    return { mfa: !!p.mfa, privacy: normalizePrivacy(p.privacy) };
  } catch {
    return null;
  }
}

export function PrivacyProvider({
  userId,
  shopId,
  pathname,
  children,
}: {
  userId: string | null | undefined;
  /** The open store: each has its own authenticator and its own private list. */
  shopId: string | null | undefined;
  /** The current route — leaving it locks everything again. */
  pathname: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<{ mfa: boolean | null; privacy: PrivacySettings }>({ mfa: null, privacy: { items: [] } });
  const [unlocked, setUnlocked] = useState<Unlocked>(NOTHING);
  // Any change of page throws every unlock away — including coming BACK to the
  // page that was unlocked, which is why this tracks the change itself rather
  // than remembering which path the unlock was made on. (Adjusting state while
  // rendering is React's pattern for "reset when a prop changes".)
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setUnlocked(NOTHING);
  }
  // Another store: its list isn't known yet, and nothing here is unlocked there.
  const [seenShop, setSeenShop] = useState(shopId);
  if (seenShop !== shopId) {
    setSeenShop(shopId);
    setUnlocked(NOTHING);
    setState({ mfa: null, privacy: { items: [] } });
  }
  const openShop = useRef(shopId);
  useEffect(() => { openShop.current = shopId; }, [shopId]);
  const [ask, setAsk] = useState<{ key: string; label?: string; store?: { shopId: string; keep: boolean } } | null>(null);
  const resolver = useRef<((token: string | null) => void) | null>(null);

  const refresh = useCallback(async () => {
    if (!userId || !shopId) return;
    try {
      const s = await securityApi.status();
      // The store was changed while this was on its way.
      if (openShop.current !== shopId) return;
      const next = { mfa: s.mfa_enabled, privacy: normalizePrivacy(s.privacy) };
      setState(next);
      try {
        localStorage.setItem(cacheKey(userId, shopId), JSON.stringify(next));
      } catch {
        // Storage blocked — the server copy still holds it.
      }
    } catch {
      // Offline: keep the cached choice rather than dropping every lock. With
      // nothing cached this person never made anything private here.
      if (openShop.current !== shopId) return;
      setState(readCache(userId, shopId) ?? { mfa: false, privacy: { items: [] } });
    }
  }, [userId, shopId]);

  // Until the answer lands, pages that could be private wait (PrivateGate).
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const here = seenPath === pathname ? unlocked : NOTHING;
  const isPrivate = useCallback((key: string) => state.privacy.items.includes(key), [state.privacy.items]);
  const isLocked = (key: string) => isPrivate(key) && !here.keys.includes(key);

  const unlock = (key: string, label?: string) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setAsk({ key, label });
    });

  const unlockStore = (shopId: string, label: string, keep: boolean) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setAsk({ key: "store", label, store: { shopId, keep } });
    });

  // The server stops honouring the code after half an hour; lock the screen
  // just before, or the next change of dates would quietly come back empty.
  const storeOpen = here.store;
  useEffect(() => {
    if (!storeOpen) return;
    const timer = setTimeout(() => setUnlocked((u) => ({ ...u, store: null })), STORE_OPEN_MS);
    return () => clearTimeout(timer);
  }, [storeOpen]);

  const finish = (token: string | null) => {
    if (token && ask?.store) {
      // ⚠️ A store token is not a personal one: it never goes into `token`.
      if (ask.store.keep) setUnlocked({ ...here, store: ask.store.shopId });
    } else if (token && ask) {
      setUnlocked({ ...here, keys: [...here.keys, ask.key], token });
    }
    setAsk(null);
    resolver.current?.(token);
    resolver.current = null;
  };

  return (
    <PrivacyContext.Provider
      value={{
        mfaEnabled: state.mfa, privacy: state.privacy, isPrivate, isLocked, unlock, token: here.token, refresh,
        isStoreOpen: (shopId) => here.store === shopId,
        unlockStore,
      }}
    >
      {children}
      <MfaDialog open={!!ask} label={ask?.label} store={ask?.store} onDone={finish} />
    </PrivacyContext.Provider>
  );
}

export function usePrivacy(): PrivacyContextValue {
  const ctx = useContext(PrivacyContext);
  if (ctx) return ctx;
  // Outside the app shell (sign-in, onboarding): nothing is private.
  return {
    mfaEnabled: null,
    privacy: { items: [] },
    isPrivate: () => false,
    isLocked: () => false,
    unlock: async () => null,
    token: null,
    isStoreOpen: () => false,
    unlockStore: async () => null,
    refresh: async () => {},
  };
}
