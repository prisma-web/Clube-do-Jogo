import type { CfAuthPort } from './cf-auth';

export type CfAccountDeletion = { userId: string; outcome: 'deleted' | 'anonymized' | 'absent'; keptFor: string[] };

export class CfAccountDeletionError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`cf-api delete-account ${status}`);
    this.name = 'CfAccountDeletionError';
  }
}

export interface CfAccountOptions {
  apiUrl: string;
  auth: Pick<CfAuthPort, 'getAccessToken'>;
  platform: 'web' | 'mobile';
  fetch?: typeof fetch;
}

const OUTCOMES: ReadonlySet<unknown> = new Set(['deleted', 'anonymized', 'absent']);

export async function deleteCfAccount(options: CfAccountOptions): Promise<CfAccountDeletion> {
  const request = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const url = `${options.apiUrl.replace(/\/+$/, '')}/v1/auth/delete-account`;
  const send = (token: string) =>
    request(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}',
      ...(options.platform === 'web' ? { credentials: 'include' as const } : {}),
    });
  const token = await options.auth.getAccessToken();
  if (!token) throw new CfAccountDeletionError(401, null);
  let response = await send(token);
  if (response.status === 401) {
    const fresh = await options.auth.getAccessToken({ forceRefresh: true, rejectedToken: token });
    if (fresh && fresh !== token) response = await send(fresh);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new CfAccountDeletionError(response.status, body);
  const report = (body ?? {}) as { user_id?: unknown; outcome?: unknown; kept_for?: unknown };
  if (typeof report.user_id !== 'string' || !OUTCOMES.has(report.outcome)) throw new CfAccountDeletionError(502, body);
  return {
    userId: report.user_id,
    outcome: report.outcome as CfAccountDeletion['outcome'],
    keptFor: Array.isArray(report.kept_for) ? report.kept_for.filter((item): item is string => typeof item === 'string') : [],
  };
}
