import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { formatMoney, formatQty } from "@/lib/format";
import { suggestQuantity, type VisitChoice, type VisitItemKind } from "@/lib/visits";

/** A line as it is being written. `quantity` is text, so a half-typed number is left alone. */
export interface DraftLine {
  key: string;
  id: string | null;
  kind: VisitItemKind;
  product_id: string | null;
  variant_id: string | null;
  name: string;
  unit: string | null;
  dose: string;
  days: string;
  instructions: string;
  quantity: string;
  /** Someone typed the quantity, so the dose no longer decides it. */
  own_quantity: boolean;
  given: number;
}

const DOSES = ["1+0+1", "1+1+1", "1+0+0", "0+0+1", "0+1+0", "1+1+1+1", "When needed"];
const HOW = ["After food", "Before food", "At bedtime", "With water", "Apply at night", "Apply twice a day"];

const ADD: Record<VisitItemKind, string> = { medicine: "Add medicine", test: "Add test", procedure: "Add procedure" };
const OUTSIDE: Record<VisitItemKind, string> = { medicine: "buy outside", test: "done outside", procedure: "done outside" };

/** How many matches a list shows: a pharmacy has thousands, and typing narrows them. */
const SHOWN = 40;

/**
 * The medicines, tests or procedures on a visit. Type to pick one of the
 * hospital's own, or write any other name to print as bought outside. Enter
 * walks dose, days, quantity, instructions, then back to adding.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function OrderLines({ kind, lines, choices, written, currency, readOnly, onAdd, onChange, onRemove }: {
  kind: VisitItemKind;
  lines: DraftLine[];
  choices: VisitChoice[];
  written: string[];
  currency: string;
  readOnly: boolean;
  onAdd: (c: { product_id: string | null; variant_id: string | null; name: string; unit: string | null }) => void;
  onChange: (key: string, patch: Partial<DraftLine>) => void;
  onRemove: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const added = useRef(false);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (name: string) => words.every((w) => name.toLowerCase().includes(w));
  const own = choices.filter((c) => hit(c.name)).slice(0, SHOWN);
  const before = written.filter((n) => hit(n) && !choices.some((c) => c.name.toLowerCase() === n.toLowerCase())).slice(0, 10);
  const typed = q.trim();
  const isNew = typed && ![...choices.map((c) => c.name), ...written].some((n) => n.toLowerCase() === typed.toLowerCase());

  const add = (c: Parameters<typeof onAdd>[0]) => {
    onAdd(c);
    added.current = true;
    setOpen(false);
    setQ("");
  };
  const next = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>("[data-line-step]") ?? [])];
    all[all.indexOf(e.currentTarget) + 1]?.focus();
  };
  /** The dose and days set the quantity until someone types their own. */
  const setDose = (l: DraftLine, patch: { dose?: string; days?: string }) => {
    const dose = patch.dose ?? l.dose, days = patch.days ?? l.days;
    const n = l.own_quantity ? null : suggestQuantity(dose, Number(days) || null);
    onChange(l.key, { ...patch, ...(n ? { quantity: String(n) } : {}) });
  };

  const choiceOf = (l: DraftLine) => choices.find((c) => c.product_id === l.product_id && c.variant_id === l.variant_id);

  return (
    <div ref={box} className="space-y-2">
      {lines.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {lines.map((l, n) => {
            const c = l.product_id ? choiceOf(l) : undefined;
            const short = c?.stock != null && c.stock < (Number(l.quantity) || 0);
            return (
              <li key={l.key} className="space-y-2 p-2.5">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-5 shrink-0 text-xs text-muted-foreground tabular-nums">{n + 1}</span>
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{l.name}</span>
                    <span className="ms-2 inline-flex flex-wrap gap-1 align-middle">
                      {!l.product_id && <Badge variant="outline">{OUTSIDE[kind]}</Badge>}
                      {l.given > 0 && <Badge variant="secondary">{formatQty(l.given)} billed</Badge>}
                      {c?.stock != null && l.given === 0 && (
                        <span className={`text-xs ${short ? "text-destructive" : "text-muted-foreground"}`}>
                          {c.stock > 0 ? `${formatQty(c.stock)}${c.unit ? ` ${c.unit}` : ""} in stock` : "Out of stock"}
                        </span>
                      )}
                    </span>
                  </div>
                  {!readOnly && l.given === 0 && (
                    <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" onClick={() => onRemove(l.key)} aria-label={`Remove ${l.name}`}>
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 ps-7">
                  {kind === "medicine" && (
                    <>
                      <Input className="h-8 w-36" placeholder="Dose, 1+0+1" aria-label={`Dose of ${l.name}`} list="visit-doses" data-line-step data-line-first={l.key}
                        value={l.dose} disabled={readOnly} onKeyDown={next} onChange={(e) => setDose(l, { dose: e.target.value })} />
                      <Input className="h-8 w-20" placeholder="Days" aria-label={`Days of ${l.name}`} inputMode="numeric" data-line-step
                        value={l.days} disabled={readOnly} onKeyDown={next} onChange={(e) => setDose(l, { days: e.target.value.replace(/\D/g, "") })} />
                    </>
                  )}
                  {kind !== "test" && (
                    <div className="flex items-center gap-1.5">
                      <Input className="h-8 w-20" placeholder="Qty" aria-label={`Quantity of ${l.name}`} inputMode="decimal" data-line-step
                        {...(kind === "procedure" ? { "data-line-first": l.key } : {})}
                        value={l.quantity} disabled={readOnly} onKeyDown={next}
                        onChange={(e) => onChange(l.key, { quantity: e.target.value.replace(/[^\d.]/g, ""), own_quantity: e.target.value !== "" })} />
                      {l.unit && <span className="text-xs text-muted-foreground">{l.unit}</span>}
                    </div>
                  )}
                  <Input className="h-8 min-w-40 flex-1" placeholder={kind === "medicine" ? "How to take it" : "Note"} aria-label={`Instructions for ${l.name}`} data-line-step
                    {...(kind === "medicine" ? { list: "visit-how" } : {})} {...(kind === "test" ? { "data-line-first": l.key } : {})}
                    value={l.instructions} disabled={readOnly} onKeyDown={next} onChange={(e) => onChange(l.key, { instructions: e.target.value })} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="sm" data-line-step
              // Arriving here with Enter from the last line is ready to add the next.
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setOpen(true); } }}>
              <Plus className="me-1 size-4" /> {ADD[kind]}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-96 max-w-[calc(100vw-2rem)] p-0" align="start"
            onCloseAutoFocus={(e) => {
              if (!added.current) return;
              added.current = false;
              e.preventDefault();
              // The newest line's first box.
              const firsts = box.current?.querySelectorAll<HTMLElement>("[data-line-first]");
              firsts?.[firsts.length - 1]?.focus();
            }}>
            <Command shouldFilter={false}>
              <CommandInput placeholder={choices.length ? "Search, or write any name" : "Write a name"} value={q} onValueChange={setQ} />
              <CommandList>
                {own.length > 0 && (
                  <CommandGroup heading="Here">
                    {own.map((c) => (
                      <CommandItem key={`${c.name}:${c.product_id}:${c.variant_id}`} value={`${c.name}:${c.product_id}:${c.variant_id}`} onSelect={() => add(c)}>
                        <span className="flex-1">{c.name}</span>
                        <span className="ms-2 shrink-0 text-xs tabular-nums opacity-80">
                          {c.stock != null && <span>{c.stock > 0 ? `${formatQty(c.stock)} left` : "Out"} · </span>}
                          {formatMoney(c.price, currency)}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {(isNew || before.length > 0) && (
                  <CommandGroup heading={kind === "medicine" ? "Buy outside" : "Outside"}>
                    {before.map((n) => (
                      <CommandItem key={n} value={`outside:${n}`} onSelect={() => add({ product_id: null, variant_id: null, name: n, unit: null })}>{n}</CommandItem>
                    ))}
                    {isNew && (
                      <CommandItem value={`new:${typed}`} onSelect={() => add({ product_id: null, variant_id: null, name: typed, unit: null })}>
                        Write “{typed}”
                      </CommandItem>
                    )}
                  </CommandGroup>
                )}
                {!own.length && !before.length && !isNew && <p className="p-4 text-center text-sm text-muted-foreground">Type a name.</p>}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
      {kind === "medicine" && (
        <>
          <datalist id="visit-doses">{DOSES.map((d) => <option key={d} value={d} />)}</datalist>
          <datalist id="visit-how">{HOW.map((d) => <option key={d} value={d} />)}</datalist>
        </>
      )}
    </div>
  );
}
