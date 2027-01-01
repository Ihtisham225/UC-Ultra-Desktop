import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { getSession, subscribe, signIn as sessionSignIn, signOut as sessionSignOut } from "@/lib/deviceSession";
import type { DeviceUser } from "@/lib/apiClient";
import { saveRememberedLogin } from "@/lib/rememberedAuth";
import { isOnline } from "@/lib/connectivity";

interface AuthContextValue {
  user: DeviceUser | null;
  loading: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<DeviceUser | null>(() => getSession()?.user ?? null);
  const [loading, setLoading] = useState(false);

  // Restore the cached session on mount (works fully offline) and stay in sync.
  useEffect(() => {
    setUser(getSession()?.user ?? null);
    return subscribe(() => setUser(getSession()?.user ?? null));
  }, []);

  const signIn = useCallback(async (identifier: string, password: string) => {
    setLoading(true);
    try {
      await sessionSignIn(identifier, password);
      // Only what was typed (email or username), to fill the box next time.
      saveRememberedLogin(identifier, "password");
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    // Signing in again needs the server, so a till signed out during an outage
    // can't be opened until the line is back.
    if (!isOnline() && !window.confirm("There is no internet right now. If you sign out, nobody can sign in on this computer until it is back. Sign out anyway?")) return;
    sessionSignOut();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
