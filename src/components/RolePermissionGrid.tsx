/**
 * The role editor's module × action grid, grouped under headings, showing
 * only the modules this store can use (lib/permissions moduleApplies). A
 * hidden row keeps whatever it had — the shop just has no page for it.
 *
 * ⚠️ COPIED verbatim to the desktop. Change both.
 */
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ACTIONS, ACTION_HINT, ACTION_LABEL, MODULES, MODULE_GROUP, MODULE_HINT, MODULE_LABEL,
  moduleApplies, moduleSupportsAction, type Action, type Module, type ModuleFeatures,
} from "@/lib/permissions";

export function RolePermissionGrid({ matrix, features, onToggleCell, onToggleRow }: {
  matrix: Set<string>;
  features: ModuleFeatures;
  onToggleCell: (m: Module, a: Action) => void;
  onToggleRow: (m: Module) => void;
}) {
  const shown = MODULES.filter((m) => moduleApplies(m, features));
  return (
    <div className="border rounded-lg overflow-x-auto max-h-[55vh] overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 sticky top-0 z-10">
          <tr>
            <th className="text-left px-3 py-2">Page</th>
            {ACTIONS.map((a) => (
              <th key={a} className="px-3 py-2 text-center" title={ACTION_HINT[a]}>{ACTION_LABEL[a]}</th>
            ))}
            <th className="px-3 py-2 text-center">All</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {shown.map((m, i) => (
            <Fragment key={m}>
              {(i === 0 || MODULE_GROUP[shown[i - 1]] !== MODULE_GROUP[m]) && (
                <tr className="bg-muted/20">
                  <td colSpan={ACTIONS.length + 2} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {MODULE_GROUP[m]}
                  </td>
                </tr>
              )}
              <tr>
                <td className="px-3 py-2 font-medium">
                  {MODULE_LABEL[m]}
                  {MODULE_HINT[m] && <span className="block text-xs font-normal text-muted-foreground">{MODULE_HINT[m]}</span>}
                </td>
                {ACTIONS.map((a) => (
                  <td key={a} className="px-3 py-2 text-center">
                    {moduleSupportsAction(m, a) ? (
                      <Checkbox
                        checked={matrix.has(`${m}:${a}`)}
                        onCheckedChange={() => onToggleCell(m, a)}
                        aria-label={`${MODULE_LABEL[m]} — ${ACTION_LABEL[a]}`}
                      />
                    ) : (
                      <span className="text-muted-foreground/40">—</span>
                    )}
                  </td>
                ))}
                <td className="px-3 py-2 text-center">
                  <Button type="button" size="sm" variant="ghost" onClick={() => onToggleRow(m)}>Toggle</Button>
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
