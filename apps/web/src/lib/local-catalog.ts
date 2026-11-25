import "server-only";
import { resolve } from "node:path";
import { createSnapshotReader, fileCatalogId } from "./file-catalog";
import { localDevelopment } from "./local-preview";

export const localCatalogEnabled = () =>
  localDevelopment() &&
  (process.env.LOCAL_CATALOG_MVP === "true" ||
    process.env.CATALOG_SOURCE === "local-file");
export const localCatalogDirectory = () =>
  resolve(process.env.CATALOG_LOCAL_DIR || "../../.local/catalog-mvp");
export const localGameId = fileCatalogId;
let reader: ReturnType<typeof createSnapshotReader> | undefined;
// The writer replaces snapshots atomically. No Supabase/projecting RPCs in this adapter.
export async function readLocalCatalog() {
  if (!localCatalogEnabled()) throw new Error("Local catalog disabled");
  reader ||= createSnapshotReader(localCatalogDirectory());
  return reader();
}
