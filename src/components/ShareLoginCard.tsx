import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { rpc } from "@/lib/apiClient";

/** Off until the phone app that can sign customers, suppliers and patients in is in the stores. */
export function ShareLoginCard() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    rpc<boolean>("adminGetShareLoginAction").then(setOn).catch(() => toast.error("Couldn't load the app login setting"));
  }, []);

  const change = async (next: boolean) => {
    setBusy(true);
    try {
      await rpc("adminSetShareLoginAction", next);
      setOn(next);
      toast.success(next ? "Stores can share app logins now" : "Stores can't share new app logins");
    } catch {
      toast.error("Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-w-2xl items-start justify-between gap-4 rounded-xl border bg-card p-4">
      <div>
        <label htmlFor="share-login" className="flex items-center gap-2 font-semibold">
          <Smartphone className="size-4 text-primary" /> Share app login
        </label>
        <p className="mt-1 text-sm text-muted-foreground">
          Shows the &ldquo;Share app login&rdquo; button on customers, suppliers and patients in every store. Turn it on once the new phone
          app is in the App Store and Google Play. Desktop apps can take up to an hour to follow. Turning it off doesn&apos;t stop
          logins already sent.
        </p>
      </div>
      <Switch id="share-login" checked={on ?? false} disabled={on === null || busy} onCheckedChange={(v) => void change(v)} />
    </div>
  );
}
