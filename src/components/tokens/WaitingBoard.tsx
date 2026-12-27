"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { boardOf, type TokenDeskDto } from "@/lib/tokens";

/**
 * The waiting room's screen: who is in now and who is next, per doctor.
 * ⚠️ Numbers only. Everyone in the room reads it, so never a patient's name.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function WaitingBoard({ desk, name, onClose }: { desk: TokenDeskDto | null; name: string; onClose: () => void }) {
  const [sound, setSound] = useState(false);
  const called = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const columns = desk ? boardOf(desk) : [];

  // Say each number once, when it is first called. What was already in when the
  // screen opened stays silent.
  useEffect(() => {
    if (!desk) return;
    const inNow = desk.rows.filter((r) => r.state === "in");
    const keys = new Set(inNow.map((r) => `${r.id}:${r.called_at}`));
    const before = called.current;
    called.current = keys;
    if (!before || !sound || typeof speechSynthesis === "undefined") return;
    for (const r of inNow.filter((x) => !before.has(`${x.id}:${x.called_at}`))) {
      const room = desk.doctors.find((d) => d.id === r.doctor_id)?.room;
      const words = [`Token number ${r.number}`, r.doctor_name, room && (/room/i.test(room) ? room : `room ${room}`)].filter(Boolean).join(", ");
      const u = new SpeechSynthesisUtterance(words);
      u.rate = 0.85;
      speechSynthesis.speak(u);
    }
  }, [desk, sound]);

  return (
    <div ref={box} className="fixed inset-0 z-50 flex flex-col overflow-auto bg-background p-6 lg:p-10">
      <header className="flex items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate text-2xl font-bold lg:text-4xl">{name}</h1>
        <Button variant="ghost" size="icon" onClick={() => setSound((s) => !s)} aria-pressed={sound} aria-label={sound ? "Stop calling numbers out loud" : "Call numbers out loud"} title={sound ? "Stop calling numbers out loud" : "Call numbers out loud"}>
          {sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
        <Button variant="ghost" size="icon" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())} aria-label="Full screen" title="Full screen"><Maximize className="size-5" /></Button>
        <Button variant="ghost" size="icon" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); onClose(); }} aria-label="Close the screen" title="Close"><X className="size-5" /></Button>
      </header>
      {columns.length === 0 ? (
        <p className="m-auto text-2xl text-muted-foreground lg:text-4xl">{desk ? "Nobody is waiting" : "Loading…"}</p>
      ) : (
        <div className="mt-6 grid flex-1 gap-6 lg:mt-10" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, 22rem), 1fr))` }}>
          {columns.map((c) => (
            <section key={c.key} className="flex flex-col rounded-2xl border bg-card p-6 text-center">
              <h2 className="text-2xl font-semibold lg:text-3xl">{c.doctor}</h2>
              {c.room && <p className="text-lg text-muted-foreground lg:text-xl">{/room/i.test(c.room) ? c.room : `Room ${c.room}`}</p>}
              <p className="mt-6 text-lg text-muted-foreground lg:text-xl">Now</p>
              <p className="my-auto py-2 font-bold leading-none tabular-nums text-primary" style={{ fontSize: "clamp(5rem, 14vw, 13rem)" }}>{c.now.join(", ") || "–"}</p>
              <p className="border-t pt-4 text-lg text-muted-foreground lg:text-xl">Next</p>
              <p className="flex min-h-12 justify-center gap-8 text-4xl font-semibold tabular-nums lg:gap-12 lg:text-5xl">
                {c.next.length ? c.next.slice(0, 5).map((n, i) => <span key={i}>{n}</span>) : "–"}
              </p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
