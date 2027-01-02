"use client";

/**
 * Keeps this computer's copy of the person's look in step with their account.
 *
 * The local copy is applied before the first paint (no flash); once the page
 * is up, the account's copy is fetched and, if it differs — they changed it on
 * another computer — applied and stored. Switching branch does the same for
 * that branch's colours. Renders nothing.
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/components/appearance/`).
 */
import { useEffect } from "react";
import {
  applyAppearance,
  normalizeAppearance,
  readBranchAppearance,
  readStoredAppearance,
  sameAppearance,
  setAppearanceScope,
  storeAppearance,
} from "@/lib/appearance";
import { appearanceApi } from "@/components/appearance/appearance-api";

export function AppearanceSync({ userId, shopId }: { userId: string | null | undefined; shopId?: string | null }) {
  useEffect(() => {
    // Apply the local copy at once (the desktop has no pre-paint script).
    setAppearanceScope(userId, shopId);
    const local = readBranchAppearance();
    if (local && !sameAppearance(local, readStoredAppearance())) storeAppearance(local);
    const shown = readStoredAppearance();
    applyAppearance(shown);
    if (!userId) return;
    let cancelled = false;
    appearanceApi
      .load()
      .then((remote) => {
        if (cancelled) return;
        const next = normalizeAppearance(remote);
        // Someone picked a colour while this was on its way: theirs stands.
        if (!sameAppearance(shown, readStoredAppearance())) return;
        storeAppearance(next);
        applyAppearance(next);
      })
      // Offline or signed out: the local copy stands.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, shopId]);
  return null;
}
