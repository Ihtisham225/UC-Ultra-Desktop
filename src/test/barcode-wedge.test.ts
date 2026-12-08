import { describe, expect, it } from "vitest";
import { WedgeDetector } from "@/lib/barcode-wedge";

/** Feed a string as key presses `gap` ms apart, then the terminator. */
function run(d: WedgeDetector, text: string, gap: number, end = "Enter", start = 1000) {
  let t = start;
  const out = [];
  for (const ch of text) { out.push(d.feed({ key: ch, time: t })); t += gap; }
  return { chars: out, end: d.feed({ key: end, time: t - gap + Math.min(gap, 10) }) };
}

describe("barcode wedge", () => {
  it("hears a scanner: fast characters then Enter", () => {
    const r = run(new WedgeDetector(), "8301234567890", 5);
    expect(r.end).toEqual({ kind: "scan", code: "8301234567890" });
    expect(r.chars[0]).toEqual({ kind: "char", started: true });
    expect(r.chars[1]).toEqual({ kind: "char", started: false });
  });

  it("accepts Tab as the terminator", () => {
    expect(run(new WedgeDetector(), "ABC-123", 8, "Tab").end).toEqual({ kind: "scan", code: "ABC-123" });
  });

  it("is not fooled by a person typing", () => {
    expect(run(new WedgeDetector(), "kheer", 120).end).toEqual({ kind: "other" });
  });

  it("ignores runs shorter than a barcode", () => {
    expect(run(new WedgeDetector(), "12", 5).end).toEqual({ kind: "other" });
  });

  it("Shift for capitals does not break the run", () => {
    const d = new WedgeDetector();
    let t = 0;
    for (const k of ["Shift", "A", "B", "Shift", "C", "1", "2"]) { d.feed({ key: k, time: t }); t += 4; }
    expect(d.feed({ key: "Enter", time: t })).toEqual({ kind: "scan", code: "ABC12" });
  });

  it("a pause starts a new run, so earlier typing isn't counted into the scan", () => {
    const d = new WedgeDetector();
    d.feed({ key: "5", time: 0 });
    const r = run(d, "123456", 5, "Enter", 1000);
    expect(r.chars[0]).toEqual({ kind: "char", started: true });
    expect(r.end).toEqual({ kind: "scan", code: "123456" });
  });

  it("a slow Enter after a fast run is not a scan", () => {
    const d = new WedgeDetector();
    for (let i = 0; i < 6; i++) d.feed({ key: String(i), time: i * 5 });
    expect(d.feed({ key: "Enter", time: 25 + 500 })).toEqual({ kind: "other" });
  });

  it("a shortcut resets the run", () => {
    const d = new WedgeDetector();
    for (let i = 0; i < 6; i++) d.feed({ key: String(i), time: i * 5 });
    d.feed({ key: "v", time: 30, ctrlKey: true });
    expect(d.feed({ key: "Enter", time: 32 })).toEqual({ kind: "other" });
  });
});
