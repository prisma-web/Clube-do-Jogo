export const CATALOG_APP_ROLE = "catalog_app";

export function catalogPoolConfig(connectionString: string) {
  return {
    connectionString,
    options: `-c role=${CATALOG_APP_ROLE}`,
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  };
}
