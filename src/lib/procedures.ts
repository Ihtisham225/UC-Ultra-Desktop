/**
 * What a hospital does, at one all-in price — an angiography, a stenting.
 *
 * The DTOs and the screen's api live here, away from the server actions, so the
 * screen can be shared with the desktop terminal. ⚠️ They cannot live in
 * `procedures/actions.ts`: Next turns every export of a `"use server"` module
 * into a server reference, and a terminal importing one would be asking the
 * browser to call a function that only exists on the server.
 */

import type { PackageCatalogueApi } from "@/lib/packages";

export interface ProcedureProductDto {
  product_id: string;
  product_name: string;
  quantity: number;
  /** Shown so the form can warn when a bundled item is off the catalogue. */
  is_active: boolean;
}

export interface ProcedureDto {
  id: string;
  name: string;
  cost: number;
  is_archived: boolean;
  products: ProcedureProductDto[];
}

export interface ProcedureInputLine {
  product_id: string;
  quantity: number;
}

export interface ProcedureSaveInput {
  id?: string;
  name: string;
  cost: number;
  products?: ProcedureInputLine[];
}

export interface ProcedureProductOption {
  id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  /** On the shelf now, so the till can say when there isn't enough. */
  stock: number;
}

type Saved = { ok: true; id: string } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface ProceduresApi {
  list: () => Promise<ProcedureDto[]>;
  save: (input: ProcedureSaveInput) => Promise<Saved>;
  setArchived: (id: string, archived: boolean) => Promise<Done>;
  remove: (id: string) => Promise<Done>;
  productOptions: () => Promise<ProcedureProductOption[]>;
  packages: PackageCatalogueApi;
}
