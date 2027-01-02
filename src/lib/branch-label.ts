/**
 * The short name and dot colour a branch goes by in the top bar.
 *
 * Branches of one business usually differ only in their LAST word ("NIAZ OIL
 * TRADING COMPANY SWAT" / "… KARACHI"), which is exactly the part a narrow
 * button cuts off. So the bar shows what differs, not the whole name.
 *
 * Pure. COPIED verbatim to the desktop, pinned by its `branch-label.test.ts`.
 */
export interface BranchLike {
  id: string;
  name: string;
  /** Settings → Shop → Short branch name; null = worked out from the names. */
  branch_label?: string | null;
  /** A key of BRANCH_COLORS; null = given by its place in the list. */
  branch_color?: string | null;
}

export const BRANCH_LABEL_MAX = 18;

/** Mid tones, so a dot shows on the dark and the light top bar alike. */
export const BRANCH_COLORS = [
  { key: "green", label: "Green", hex: "#10B77A" },
  { key: "orange", label: "Orange", hex: "#F2762E" },
  { key: "blue", label: "Blue", hex: "#3B8EEA" },
  { key: "purple", label: "Purple", hex: "#9B7BEA" },
  { key: "pink", label: "Pink", hex: "#E75A93" },
  { key: "yellow", label: "Yellow", hex: "#D9A514" },
] as const;

export type BranchColorKey = (typeof BRANCH_COLORS)[number]["key"];

export const branchColorOf = (raw: unknown): BranchColorKey | null =>
  BRANCH_COLORS.find((c) => c.key === raw)?.key ?? null;

const fold = (s: string) => s.trim().toLocaleLowerCase();
const wordsOf = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** "KARACHI" → "Karachi". Short all-capital words (KPK, II) are left alone. */
const calm = (word: string) =>
  word.length > 3 && /^[A-Z]+$/.test(word) ? word[0] + word.slice(1).toLowerCase() : word;

/** What is left of a name once the words it shares with its closest sibling are off. */
function differingPart(name: string, others: string[]): string {
  const mine = wordsOf(name);
  const key = mine.map(fold);
  let best = { shared: 0, start: 0, end: mine.length };
  for (const other of others) {
    const theirs = wordsOf(other).map(fold);
    const max = Math.min(key.length, theirs.length);
    let start = 0;
    while (start < max && key[start] === theirs[start]) start++;
    let tail = 0;
    while (tail < max - start && key[key.length - 1 - tail] === theirs[theirs.length - 1 - tail]) tail++;
    if (start + tail > best.shared) best = { shared: start + tail, start, end: mine.length - tail };
  }
  const left = mine.slice(best.start, best.end).map(calm).join(" ").replace(/^[\s\-–—(,|/:]+|[\s\-–—),|/:]+$/g, "");
  return best.shared && left ? left : name.trim();
}

const savedLabel = (b: BranchLike) => b.branch_label?.trim() || null;

/** The short name for the top bar. Two branches never share a worked-out one. */
export function branchLabel(branch: BranchLike, all: BranchLike[]): string {
  const saved = savedLabel(branch);
  if (saved) return saved;
  const auto = (b: BranchLike) =>
    savedLabel(b) ?? differingPart(b.name, all.filter((o) => o.id !== b.id).map((o) => o.name));
  const mine = auto(branch);
  const taken = all.some((o) => o.id !== branch.id && fold(auto(o)) === fold(mine));
  return taken ? branch.name.trim() : mine;
}

/** The dot's colour, or null when there is nothing to tell apart. */
export function branchDot(branch: BranchLike, all: BranchLike[]): string | null {
  const hex = (key: BranchColorKey) => BRANCH_COLORS.find((c) => c.key === key)!.hex;
  const saved = branchColorOf(branch.branch_color);
  if (saved) return hex(saved);
  if (all.length < 2) return null;
  // The colours nobody chose, in order, to the branches that chose none.
  const chosen = new Set(all.map((b) => branchColorOf(b.branch_color)).filter(Boolean));
  const free = BRANCH_COLORS.filter((c) => !chosen.has(c.key));
  const pool = free.length ? free : BRANCH_COLORS;
  const place = all.filter((b) => !branchColorOf(b.branch_color)).findIndex((b) => b.id === branch.id);
  return pool[Math.max(0, place) % pool.length].hex;
}
