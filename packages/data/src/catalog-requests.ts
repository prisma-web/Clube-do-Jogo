import { readApiJson, type ApiTransport } from './api';
import { apiRoutes, type CatalogPendingGame, type CatalogRequestResponse } from './api-contracts';
import { DataError } from './errors';

export type CatalogRequestOutcome = { ok: true; state: CatalogRequestResponse['state'] } | { ok: false; status: number };

export class CatalogRequestsClient {
  constructor(private readonly api: ApiTransport | null) {}

  private transport(operation: string): ApiTransport {
    if (!this.api) throw new DataError(operation, 'Configure a URL da API para explorar jogos.');
    return this.api;
  }

  async pending(query: string): Promise<CatalogPendingGame[]> {
    return readApiJson<CatalogPendingGame[]>(this.transport('buscar jogos em catalogação'), apiRoutes.catalogPending.path({ q: query }));
  }

  async status(id: string): Promise<CatalogPendingGame> {
    return readApiJson<CatalogPendingGame>(this.transport('acompanhar pedido de catálogo'), apiRoutes.catalogRequestStatus.path(id));
  }

  async request(id: string): Promise<CatalogRequestOutcome> {
    const response = await this.transport('solicitar jogo ao catálogo').request(apiRoutes.catalogRequest.path, {
      method: apiRoutes.catalogRequest.method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const body = (await response.json().catch(() => null)) as CatalogRequestResponse | null;
    return { ok: true, state: body?.state ?? 'queued' };
  }
}
