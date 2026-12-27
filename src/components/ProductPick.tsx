
/**
 * "Add a product…": a searchable list over whatever rows it is given.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export function ProductPick<T extends { key: string; name: string }>({ products, onPick, detail, label = "Add a product…" }: {
  products: T[];
  onPick: (p: T) => void;
  detail?: (p: T) => ReactNode;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Only what can be seen is drawn: a few thousand rows would freeze the list.
  const shown = products.filter((p) => { const n = p.name.toLowerCase(); return words.every((w) => n.includes(w)); }).slice(0, 80);
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="w-full justify-start text-muted-foreground font-normal"><Search className="size-4 me-2" /> {label}</Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)]" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search products" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>No products</CommandEmpty>
            <CommandGroup>
              {shown.map((p) => (
                <CommandItem key={p.key} value={p.key} onSelect={() => { onPick(p); setOpen(false); setQ(""); }}>
                  <span>{p.name}</span>{detail && <span className="ms-auto ps-3 text-xs text-muted-foreground tabular-nums whitespace-nowrap">{detail(p)}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
