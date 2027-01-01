import { useEffect, useState } from "react";
import type { KhataLock } from "@/lib/khata-requests";

/**
 * Which khatas are shared comes down with every sync and is kept here, so Edit
 * and Delete are hidden with no connection too. The server refuses them anyway.
 */
const KEY = "ucu.khataLocks.", CHANGED = "ucu:khata-locks";
const read = (shopId: string): KhataLock[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY + shopId) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};
export function rememberKhataLocks(shopId: string, locks: KhataLock[]): void {
  const next = JSON.stringify(locks);
  if (next === (localStorage.getItem(KEY + shopId) ?? "[]")) return;
  localStorage.setItem(KEY + shopId, next);
  window.dispatchEvent(new Event(CHANGED));
}

export function useKhataLocks(shopId: string | null | undefined, _again: unknown = 0): KhataLock[] {
  const [locks, setLocks] = useState<KhataLock[]>(() => (shopId ? read(shopId) : []));
  useEffect(() => {
    const load = () => setLocks(shopId ? read(shopId) : []);
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [shopId]);
  return locks;
}
