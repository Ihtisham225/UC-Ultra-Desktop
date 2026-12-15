import { useEffect, useMemo, useState } from "react";
import { rpc } from "@/lib/apiClient";
import { useShop } from "@/contexts/ShopContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Search } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { format } from "date-fns";
import { DateInput } from "@/components/DateInput";
import { ALL_DATES, startRange } from "@/lib/default-range";
import { fmtDateTime } from "@/lib/date-format";

type MovementType =
  | "sale" | "sale_delete"
  | "purchase" | "purchase_delete"
  | "sale_edit" | "purchase_edit"
  | "return" | "return_delete"
  | "supplier_return" | "supplier_return_delete"
  | "production" | "production_delete"
  | "write_off" | "write_off_delete"
  | "adjustment" | "initial";

interface Movement {
  id: string;
  created_at: string;
  product_id: string | null;
  variant_id: string | null;
  movement_type: MovementType;
  /** The server's name for the row — the reversal half of an edit comes back as
   *  `purchase_edit` / `sale_edit`. Absent from an older server. */
  display_type?: MovementType;
  quantity: number;
  stock_after: number | null;
  reason: string | null;
  notes: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_by: string | null;
  product_name?: string;
  variant_name?: string;
  user_name?: string;
}

const TYPE_LABEL: Record<MovementType, string> = {
  sale: "Sale",
  sale_delete: "Sale deleted",
  purchase: "Purchase",
  purchase_delete: "Purchase deleted",
  sale_edit: "Sale edited",
  purchase_edit: "Purchase edited",
  return: "Customer return",
  return_delete: "Customer return deleted",
  supplier_return: "Return to supplier",
  supplier_return_delete: "Supplier return deleted",
  production: "Batch made",
  production_delete: "Batch deleted",
  write_off: "Used / wasted",
  write_off_delete: "Write-off deleted",
  adjustment: "Adjustment",
  initial: "Initial",
};

const TYPE_VARIANT: Record<MovementType, "default" | "secondary" | "destructive" | "outline"> = {
  sale: "secondary",
  sale_delete: "outline",
  purchase: "default",
  purchase_delete: "outline",
  sale_edit: "outline",
  purchase_edit: "outline",
  return: "default",
  return_delete: "outline",
  supplier_return: "secondary",
  supplier_return_delete: "outline",
  production: "default",
  production_delete: "outline",
  write_off: "destructive",
  write_off_delete: "outline",
  adjustment: "secondary",
  initial: "outline",
};

/** Editing a purchase or bill takes the old lines out and books the new ones;
 *  the "take out" rows are named as an edit, not a deletion. */
const typeOf = (r: Movement): MovementType => r.display_type ?? r.movement_type;
/** Marker the server writes on those rows — the badge already says it. */
const EDIT_REASON = "edit";

interface Props {
  productId?: string;
  variantId?: string;
  compact?: boolean;
}

export function MovementHistoryTable({ productId, variantId, compact }: Props) {
  const { currentShop } = useShop();
  const [rows, setRows] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  // One product's own history (compact) has no date boxes, so it is never narrowed.
  const [opening] = useState(() => (compact ? ALL_DATES : startRange(ALL_DATES)));
  const [from, setFrom] = useState(opening.from);
  const [to, setTo] = useState(opening.to);

  useEffect(() => {
    if (!currentShop) return;
    const load = async () => {
      setLoading(true);
      try {
        // listMovementsAction returns rows with product/variant/user names resolved.
        const data = await rpc<Movement[]>("listMovementsAction", {
          productId: productId || undefined,
          variantId: variantId || undefined,
          from: from || undefined,
          to: to || undefined,
        });
        setRows(data ?? []);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [currentShop, productId, variantId, from, to]);

  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (typeFilter !== "all" && typeOf(r) !== typeFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        const hay = `${r.product_name || ""} ${r.variant_name || ""} ${r.notes || ""} ${r.reason || ""}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [rows, search, typeFilter]);

  const exportCsv = () => {
    downloadCsv(`inventory-movements-${format(new Date(), "yyyy-MM-dd")}`, filtered, [
      { header: "Date", value: (r) => format(new Date(r.created_at), "yyyy-MM-dd HH:mm") },
      { header: "Product", value: (r) => r.product_name || "" },
      { header: "Variant", value: (r) => r.variant_name || "" },
      { header: "Type", value: (r) => TYPE_LABEL[typeOf(r)] ?? r.movement_type },
      { header: "Quantity", value: (r) => r.quantity },
      { header: "Stock After", value: (r) => r.stock_after ?? "" },
      { header: "Reason", value: (r) => r.reason || "" },
      { header: "Notes", value: (r) => r.notes || "" },
      { header: "User", value: (r) => r.user_name || "" },
    ]);
  };

  return (
    <div className="space-y-3">
      {!compact && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input className="ps-9 h-9" placeholder="Search product, notes…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {(Object.keys(TYPE_LABEL) as MovementType[]).map(t => (
                <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="text-xs text-muted-foreground flex flex-col gap-1">From
            <DateInput value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-[140px]" />
          </label>
          <label className="text-xs text-muted-foreground flex flex-col gap-1">To
            <DateInput value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-[140px]" />
          </label>
          <Button variant="outline" size="sm" onClick={exportCsv} className="h-9">
            <Download className="size-4 me-1" /> CSV
          </Button>
        </div>
      )}

      <div className="rounded-lg border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              {!productId && <TableHead>Product</TableHead>}
              <TableHead>Type</TableHead>
              <TableHead className="text-end">Qty</TableHead>
              <TableHead className="text-end">Stock After</TableHead>
              <TableHead>Reason / Notes</TableHead>
              <TableHead>User</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading…</TableCell></TableRow>
            ) : filtered.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No movements yet.</TableCell></TableRow>
            ) : filtered.map(r => (
              <TableRow key={r.id}>
                <TableCell className="text-xs whitespace-nowrap">{fmtDateTime(r.created_at)}</TableCell>
                {!productId && (
                  <TableCell>
                    <div className="font-medium text-sm">{r.product_name || "—"}</div>
                    {r.variant_name && <div className="text-xs text-muted-foreground">{r.variant_name}</div>}
                  </TableCell>
                )}
                <TableCell><Badge variant={TYPE_VARIANT[typeOf(r)] ?? "outline"}>{TYPE_LABEL[typeOf(r)] ?? r.movement_type}</Badge></TableCell>
                <TableCell className={`text-end font-semibold tabular-nums ${Number(r.quantity) >= 0 ? "text-success" : "text-destructive"}`}>
                  {Number(r.quantity) >= 0 ? "+" : ""}{r.quantity}
                </TableCell>
                <TableCell className="text-end tabular-nums">{r.stock_after ?? "—"}</TableCell>
                <TableCell className="text-xs max-w-[260px]">
                  {r.reason && r.reason !== EDIT_REASON && <div className="font-medium capitalize">{r.reason}</div>}
                  {r.notes && <div className="text-muted-foreground truncate">{r.notes}</div>}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.user_name || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
