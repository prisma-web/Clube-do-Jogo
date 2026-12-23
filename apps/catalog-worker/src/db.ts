import pg from "pg";
import { logLostPoolConnections } from "../../../packages/catalog-core/src/lost-connections.ts";
export function database(mode: boolean | "publisher" = false) {
  const connectionString = process.env.CATALOG_DATABASE_URL;
  if (!connectionString) throw new Error("CATALOG_DATABASE_URL is required");
  const pool = new pg.Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    ...(mode
      ? {
          options: `-c role=${mode === "publisher" ? "catalog_publisher" : "catalog_researcher"}`,
        }
      : {}),
  });
  logLostPoolConnections(pool, "Catalog");
  return pool;
}
