import { useEffect, useState } from "react";
import { isWeak, onConnectionChange } from "@/lib/connectivity";

/**
 * True while the line has just proved too slow (lib/connectivity). A weak mark
 * expires on its own rather than with an event, so it is re-read now and then.
 */
export function useWeakLine(): boolean {
  const [weak, setWeak] = useState(false);
  useEffect(() => {
    setWeak(isWeak());
    const stop = onConnectionChange(setWeak);
    const timer = setInterval(() => setWeak(isWeak()), 10_000);
    return () => { stop(); clearInterval(timer); };
  }, []);
  return weak;
}
