import { afterEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_PREPAINT,
  THEME_PRESETS,
  appearanceStyle,
  branchAppearance,
  luminance,
  normalizeAppearance,
  readBranchAppearance,
  readStoredAppearance,
  setAppearanceScope,
  storeAppearance,
  type Appearance,
} from "@/lib/appearance";

/**
 * The web app applies a person's look from an inline <head> script before the
 * first paint; that script can't import anything, so it carries its own copy
 * of the preset table and colour maths. These tests run it and check it lands
 * on exactly what `appearanceStyle` would set.
 */
function runPrepaint(a: Appearance) {
  localStorage.setItem("ucu.appearance", JSON.stringify(a));
  new Function(APPEARANCE_PREPAINT)();
  const root = document.documentElement;
  const vars = ["--brand-h", "--brand-s", "--brand-l", "--brand-l-dark", "--chrome-h", "--chrome-s"];
  return {
    vars: Object.fromEntries(vars.map((v) => [v, root.style.getPropertyValue(v)])),
    attrs: { "data-chrome-tone": root.getAttribute("data-chrome-tone"), "data-glass": root.getAttribute("data-glass") },
  };
}

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});

describe("appearance pre-paint script", () => {
  const cases: Appearance[] = [
    ...THEME_PRESETS.map((p) => ({ theme: p.id, accent: null, chrome: "dark" as const, glass: true, checkout: "popup" as const, returnCheckout: "inline" as const })),
    { theme: "custom", accent: "#ff8800", chrome: "light", glass: false, checkout: "inline", returnCheckout: "popup" },
    { theme: "custom", accent: "#0a0a0a", chrome: "dark", glass: true, checkout: "popup", returnCheckout: "inline" },
    { theme: "custom", accent: "#f5f5ff", chrome: "light", glass: true, checkout: "popup", returnCheckout: "inline" },
  ];
  for (const a of cases) {
    it(`matches appearanceStyle for ${a.theme}${a.accent ? ` ${a.accent}` : ""}`, () => {
      const expected = appearanceStyle(a);
      const got = runPrepaint(a);
      expect(got.attrs).toEqual(expected.attrs);
      for (const [k, v] of Object.entries(expected.vars)) expect(got.vars[k]).toBe(v);
    });
  }
});

describe("normalizeAppearance", () => {
  it("falls back to the default for nonsense", () => {
    expect(normalizeAppearance(null)).toEqual({ theme: "emerald", accent: null, chrome: "dark", glass: true, checkout: "popup", returnCheckout: "inline" });
    expect(normalizeAppearance({ theme: "nope", chrome: "purple", glass: "yes" })).toEqual({
      theme: "emerald", accent: null, chrome: "dark", glass: true, checkout: "popup", returnCheckout: "inline",
    });
  });
  it("keeps the till checkout only when it is on-screen; anything else is the pop-up", () => {
    expect(normalizeAppearance({ checkout: "inline" }).checkout).toBe("inline");
    expect(normalizeAppearance({ checkout: "sideways" }).checkout).toBe("popup");
  });
  it("keeps a custom colour only when it is a real hex", () => {
    expect(normalizeAppearance({ theme: "custom", accent: "#ABCDEF" }).accent).toBe("#abcdef");
    expect(normalizeAppearance({ theme: "custom", accent: "red" }).theme).toBe("emerald");
  });
});

describe("colours people can read", () => {
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const ink = luminance(222, 47, 8);
  const looks: Appearance[] = [
    ...THEME_PRESETS.map((p) => normalizeAppearance({ theme: p.id })),
    ...["#ffff00", "#00ff66", "#ff8800", "#f5f5ff", "#0a0a0a", "#0000ff", "#888888"].map((accent) => normalizeAppearance({ theme: "custom", accent })),
  ];
  for (const a of looks) {
    it(`button text stands out at 4.5:1, light and dark: ${a.theme} ${a.accent ?? ""}`, () => {
      const v = appearanceStyle(a).vars;
      const [h, s, l, d] = ["--brand-h", "--brand-s", "--brand-l", "--brand-l-dark"].map((k) => parseFloat(v[k]));
      // Plain buttons, then the far end of the gradient (globals.css).
      expect(ratio(1, luminance(h, s, l))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(1, luminance(h + 12, s, l - 6))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, luminance(h, s, d))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(ink, luminance(h + 12, s, d + 6))).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("each branch has its own colours", () => {
  const look = (theme: string, checkout: "inline" | "popup" = "popup") => normalizeAppearance({ theme, checkout });
  afterEach(() => setAppearanceScope(null, null));

  it("a branch nobody has coloured shows the account's look", () => {
    expect(branchAppearance(look("ocean"), null)).toEqual(look("ocean"));
  });
  it("takes colours from the branch and the till layout from the person", () => {
    expect(branchAppearance(look("ocean", "inline"), look("rose"))).toEqual(look("rose", "inline"));
  });
  it("keeps this computer's copies apart, by branch and by person", () => {
    setAppearanceScope("u1", "swat");
    storeAppearance(look("ocean"));
    setAppearanceScope("u1", "karachi");
    expect(readBranchAppearance()).toBeNull();
    storeAppearance(look("rose", "inline"));
    setAppearanceScope("u2", "swat");
    expect(readBranchAppearance()).toBeNull();
    setAppearanceScope("u1", "swat");
    expect(readBranchAppearance()).toEqual(look("ocean", "inline"));
    expect(readStoredAppearance().theme).toBe("rose");
  });
});
