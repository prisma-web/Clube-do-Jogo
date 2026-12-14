import pg from "pg";

export const CATALOG_APP_ROLE = "catalog_app";
const CATALOG_WEB_LOGIN = "catalog_web";
const NEON_POOLER_HOST = /^ep-[a-z0-9-]+-pooler\.(?:c-\d+\.)?[a-z]+-[a-z]+-\d+\.aws\.neon\.tech$/;

function startupOptions(connectionString: string) {
  const { host, user } = new pg.Client({ connectionString });
  if (!NEON_POOLER_HOST.test(host.toLowerCase())) return `-c role=${CATALOG_APP_ROLE}`;
  if (user !== CATALOG_WEB_LOGIN)
    throw new Error(`The Neon pooler serves the catalog only to the ${CATALOG_WEB_LOGIN} login`);
  return undefined;
}

export function catalogPoolConfig(connectionString: string) {
  return {
    connectionString,
    options: startupOptions(connectionString),
    max: 4,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  };
}
