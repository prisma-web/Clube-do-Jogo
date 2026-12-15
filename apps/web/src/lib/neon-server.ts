import { createNeonDatabasePort, type DatabasePort } from "@clube-do-jogo/data";
import { cfBackend } from "./cf-backend";

function backend() {
  if (!cfBackend) throw new Error("The Neon Data API is only reachable in Cloudflare mode");
  return cfBackend;
}

export function requestDatabase(token: string | null): DatabasePort {
  const { apiUrl, dataApiUrl } = backend();
  return createNeonDatabasePort({ postgrestUrl: dataApiUrl, cfApiBaseUrl: apiUrl, getAccessToken: async () => token });
}

export interface ServiceDatabase {
  key: string;
  client: DatabasePort;
}

let service: ServiceDatabase | null = null;
let missingKeyLogged = false;

export function serviceDatabase(): ServiceDatabase | null {
  const { dataApiUrl } = backend();
  const key = process.env.POSTGREST_SERVICE_ROLE_KEY;
  if (!key) {
    if (!missingKeyLogged) console.error("POSTGREST_SERVICE_ROLE_KEY is not set: the server cannot reach the Neon Data API as service_role.");
    missingKeyLogged = true;
    return null;
  }
  if (service?.key !== key)
    service = { key, client: createNeonDatabasePort({ postgrestUrl: dataApiUrl, getAccessToken: async () => key }) };
  return service;
}
