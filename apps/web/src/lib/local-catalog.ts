import "server-only";
import { resolve } from "node:path";
import { createSnapshotReader, fileCatalogId } from "./file-catalog";
import { localDevelopment } from "./local-preview";

export const localCatalogEnabled = () =>
  localDevelopment() &&
  (process.env.LOCAL_CATALOG_MVP === "true" ||
    process.env.CATALOG_SOURCE === "local-file");
// A runtime path (the local preview build keeps this code in production bundles): the hint keeps
// Turbopack from tracing the whole project into the route's serverless function.
export const localCatalogDirectory = () =>
  resolve(/*turbopackIgnore: true*/ process.env.CATALOG_LOCAL_DIR || "../../.local/catalog-mvp");
export const localGameId = fileCatalogId;
let reader: ReturnType<typeof createSnapshotReader> | undefined;
// The writer replaces snapshots atomically. No Supabase/projecting RPCs in this adapter.
export async function readLocalCatalog() {
  if (!localCatalogEnabled()) throw new Error("Local catalog disabled");
  reader ||= createSnapshotReader(localCatalogDirectory());
  return reader();
}
