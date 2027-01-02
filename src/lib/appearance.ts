/**
 * How the app looks for one person: a colour theme (a preset or their own
 * colour), whether the sidebar and header are dark or light, and whether they
 * are see-through glass or solid.
 *
 * The colours are saved per person AND branch (shop_members.appearance), so
 * each branch can look different; until someone picks colours in a branch it
 * has the look on their account (users.appearance). The till and return
 * layouts are the person's, the same in every branch.
 *
 * It follows them to any computer, and is kept in localStorage too so it can
 * be applied BEFORE the first paint — otherwise every page load would flash
 * the default green.
 *
 * Applying it only sets CSS variables and two data attributes on <html>;
 * globals.css (index.css on the desktop) does the rest.
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/lib/appearance.ts`).
 */

export type ChromeTone = "dark" | "light";
/** How the till finishes a sale: on the screen beside the cart, or in a pop-up. */
export type CheckoutMode = "inline" | "popup";

export interface Appearance {
  /** A preset id, or "custom" to use `accent`. */
  theme: string;
  /** #rrggbb, for theme = "custom". */
  accent?: string | null;
  /** Sidebar and header: dark ink or light. */
  chrome: ChromeTone;
  /** See-through, blurred sidebar and header (true) or solid (false). */
  glass: boolean;
  /** POS checkout layout. Missing = "popup", which is how the till always worked. */
  checkout: CheckoutMode;
  /** New-return checkout layout. Missing = "inline" — the return page has always laid it out on screen. */
  returnCheckout: CheckoutMode;
}

export interface ThemePreset {
  id: string;
  name: string;
  /** Brand colour: buttons, links, the active nav pill. HSL parts. */
  brand: [number, number, number];
  /** Hue and saturation the dark sidebar/header is tinted with. */
  chrome: [number, number];
}

/** ⚠️ Each brand colour carries white text, at 4.5:1 or better: that is what its lightness is set by. */
export const THEME_PRESETS: ThemePreset[] = [
  { id: "emerald", name: "Emerald", brand: [158, 84, 28], chrome: [168, 42] },
  { id: "ocean", name: "Ocean", brand: [211, 80, 46], chrome: [215, 45] },
  { id: "indigo", name: "Indigo", brand: [243, 65, 56], chrome: [240, 34] },
  { id: "violet", name: "Violet", brand: [271, 62, 52], chrome: [268, 32] },
  { id: "rose", name: "Rose", brand: [346, 75, 50], chrome: [340, 30] },
  { id: "sunset", name: "Sunset", brand: [22, 88, 40], chrome: [18, 34] },
  { id: "teal", name: "Teal", brand: [184, 78, 30], chrome: [188, 45] },
  { id: "graphite", name: "Graphite", brand: [218, 16, 38], chrome: [220, 14] },
];

export const DEFAULT_APPEARANCE: Appearance = { theme: "emerald", accent: null, chrome: "dark", glass: true, checkout: "popup", returnCheckout: "inline" };

const STORAGE_KEY = "ucu.appearance";
/** Fired on window whenever this window stores a new appearance. */
export const APPEARANCE_EVENT = "ucu-appearance";
const HEX = /^#[0-9a-f]{6}$/i;

/** Anything stored or sent → a valid Appearance (unknown bits fall back to the default). */
export function normalizeAppearance(raw: unknown): Appearance {
  const a = (raw && typeof raw === "object" ? raw : {}) as Partial<Appearance>;
  const custom = a.theme === "custom" && typeof a.accent === "string" && HEX.test(a.accent);
  const theme = custom ? "custom" : THEME_PRESETS.some((p) => p.id === a.theme) ? String(a.theme) : DEFAULT_APPEARANCE.theme;
  return {
    theme,
    accent: custom ? String(a.accent).toLowerCase() : null,
    chrome: a.chrome === "light" ? "light" : "dark",
    glass: a.glass === false ? false : true,
    checkout: a.checkout === "inline" ? "inline" : "popup",
    returnCheckout: a.returnCheckout === "popup" ? "popup" : "inline",
  };
}

/** What one branch shows: its own colours once picked there, the person's till layouts always. */
export function branchAppearance(account: unknown, branch: unknown): Appearance {
  const own = normalizeAppearance(account);
  if (!branch) return own;
  return { ...normalizeAppearance(branch), checkout: own.checkout, returnCheckout: own.returnCheckout };
}

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

/** How bright a colour looks (WCAG relative luminance, 0 to 1). ⚠️ Repeated in APPEARANCE_PREPAINT. */
export function luminance(h: number, s: number, l: number): number {
  const lig = l / 100;
  const a = (s / 100) * Math.min(lig, 1 - lig);
  const ch = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = lig - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(0) + 0.7152 * ch(8) + 0.0722 * ch(4);
}

/** The lightest this hue may be with white text still at 4.5:1 on it. A yellow has to go far darker than a blue. */
export function readableLightness(h: number, s: number, l: number): number {
  while (l > 10 && 1.05 / (luminance(h, s, l) + 0.05) < 4.5) l--;
  return l;
}

/** The brand's lightness on a dark page: light enough for the dark button text on it, and to be read as text there. */
export function darkLightness(h: number, s: number, l: number): number {
  const ink = luminance(222, 47, 8) + 0.05;
  let d = Math.min(Math.max(l + 12, 50), 62);
  while (d < 85 && (luminance(h, s, d) + 0.05) / ink < 5) d++;
  return d;
}

/**
 * The brand and chrome colours an appearance stands for. A custom colour is
 * kept readable: white text has to sit on it (buttons), so its lightness is
 * brought down until that text stands out at 4.5:1.
 */
export function resolveColours(a: Appearance): { brand: [number, number, number]; chrome: [number, number] } {
  if (a.theme === "custom" && a.accent && HEX.test(a.accent)) {
    const [h, s, l] = hexToHsl(a.accent);
    const sat = Math.max(s, 25);
    return { brand: [h, sat, readableLightness(h, sat, Math.min(Math.max(l, 28), 52))], chrome: [h, Math.min(Math.max(s * 0.45, 12), 45)] };
  }
  const p = THEME_PRESETS.find((x) => x.id === a.theme) ?? THEME_PRESETS[0];
  return { brand: p.brand, chrome: p.chrome };
}

/** The CSS variables + <html> attributes an appearance sets. */
export function appearanceStyle(a: Appearance): { vars: Record<string, string>; attrs: Record<string, string> } {
  const { brand, chrome } = resolveColours(a);
  const [h, s, l] = brand;
  return {
    vars: {
      "--brand-h": String(h),
      "--brand-s": `${s}%`,
      "--brand-l": `${l}%`,
      // Dark mode lifts the brand so it still reads on the dark page.
      "--brand-l-dark": `${darkLightness(h, s, l)}%`,
      "--chrome-h": String(chrome[0]),
      "--chrome-s": `${chrome[1]}%`,
    },
    attrs: { "data-chrome-tone": a.chrome, "data-glass": a.glass ? "on" : "off" },
  };
}

/** Apply to the page. Safe to call any number of times. */
export function applyAppearance(a: Appearance): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const { vars, attrs } = appearanceStyle(a);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  for (const [k, v] of Object.entries(attrs)) root.setAttribute(k, v);
}

/**
 * Whose look this window shows. Each branch's look is also kept under its own
 * key, so switching branch changes the colours at once, offline too.
 */
let scope: string | null = null;
export function setAppearanceScope(userId: string | null | undefined, shopId: string | null | undefined): void {
  scope = userId && shopId ? `${STORAGE_KEY}.${userId}.${shopId}` : null;
}

/** This computer's copy of the open branch's look; null = not seen here yet. */
export function readBranchAppearance(): Appearance | null {
  try {
    const raw = scope ? localStorage.getItem(scope) : null;
    if (!raw) return null;
    // The layouts are not the branch's: take the ones in use.
    return branchAppearance(readStoredAppearance(), JSON.parse(raw));
  } catch {
    return null;
  }
}

export function readStoredAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeAppearance(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function storeAppearance(a: Appearance): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
    if (scope) localStorage.setItem(scope, JSON.stringify(a));
    // Same-window listeners (the till's layout) — "storage" only fires in OTHER tabs.
    window.dispatchEvent(new Event(APPEARANCE_EVENT));
  } catch {
    // Storage blocked — the account copy still holds it.
  }
}

export function sameAppearance(a: Appearance, b: Appearance): boolean {
  return a.theme === b.theme && (a.accent ?? null) === (b.accent ?? null) && a.chrome === b.chrome && a.glass === b.glass && a.checkout === b.checkout && a.returnCheckout === b.returnCheckout;
}

/**
 * Inline <head> script that applies the stored appearance before the first
 * paint. Self-contained (no imports), so it duplicates the preset table in
 * miniature — `src/test/appearance.test.ts` on the desktop checks the two agree.
 */
export const APPEARANCE_PREPAINT = `(function(){try{
var a=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"null");if(!a)return;
var P=${JSON.stringify(Object.fromEntries(THEME_PRESETS.map((p) => [p.id, [...p.brand, ...p.chrome]])))};
var Y=function(h,s,l){var L=l/100,A=s/100*Math.min(L,1-L),f=function(n){var k=(n+h/30)%12,v=L-A*Math.max(-1,Math.min(k-3,Math.min(9-k,1)));return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(0)+.7152*f(8)+.0722*f(4)};
var c=P[a.theme];
if(a.theme==="custom"&&/^#[0-9a-f]{6}$/i.test(a.accent||"")){
var n=parseInt(a.accent.slice(1),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,h=0,s=0;
if(mx!==mn){var d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60}
h=Math.round(h);s=Math.round(s*100);var S=s;l=Math.round(l*100);
s=Math.max(s,25);l=Math.min(Math.max(l,28),52);
while(l>10&&1.05/(Y(h,s,l)+.05)<4.5)l--;
c=[h,s,l,h,Math.min(Math.max(S*.45,12),45)]}
var R=document.documentElement;
if(c){var D=Math.min(Math.max(c[2]+12,50),62),I=Y(222,47,8)+.05;while(D<85&&(Y(c[0],c[1],D)+.05)/I<5)D++;
R.style.setProperty("--brand-h",c[0]);R.style.setProperty("--brand-s",c[1]+"%");R.style.setProperty("--brand-l",c[2]+"%");
R.style.setProperty("--brand-l-dark",D+"%");R.style.setProperty("--chrome-h",c[3]);R.style.setProperty("--chrome-s",c[4]+"%")}
R.setAttribute("data-chrome-tone",a.chrome==="light"?"light":"dark");R.setAttribute("data-glass",a.glass===false?"off":"on");
}catch(e){}})();`;
