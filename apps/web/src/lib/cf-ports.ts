import { createCfAuthPort, createCfDataPort, createCfRealtimeHub, type CfAuthPort, type CfDataPort } from "@clube-do-jogo/data";
import type { CloudflareBackend } from "@clube-do-jogo/domain";
import { cfBackend } from "./cf-backend";
import { webPendingSignOut } from "./pending-sign-out";
import { webRenewalCodes } from "./renewal-codes";

export interface WebCfPorts {
  backend: CloudflareBackend;
  auth: CfAuthPort;
  port(clubId: string | null): CfDataPort;
}

export function createWebCfPorts(backend: CloudflareBackend, options: { fetch?: typeof fetch } = {}): WebCfPorts {
  const auth = createCfAuthPort({ baseUrl: backend.apiUrl, platform: "web", renewalCodes: webRenewalCodes, pendingSignOut: webPendingSignOut, fetch: options.fetch });
  const realtime = createCfRealtimeHub({ baseUrl: backend.apiUrl, auth, fetch: options.fetch });
  const ports = new Map<string, CfDataPort>();
  return {
    backend,
    auth,
    port(clubId) {
      const key = clubId ?? "";
      const known = ports.get(key);
      if (known) return known;
      const created = createCfDataPort({ apiBaseUrl: backend.apiUrl, postgrestUrl: backend.dataApiUrl, platform: "web", realtime, clubId, fetch: options.fetch });
      ports.set(key, created);
      return created;
    },
  };
}

let shared: WebCfPorts | undefined;

export function webCf(): WebCfPorts | null {
  if (!cfBackend) return null;
  shared ??= createWebCfPorts(cfBackend);
  return shared;
}
