import { createCfRequest, type CfRequestOptions } from './cf-request';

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

export interface CfAccountOptions extends CfRequestOptions {
  platform: 'web' | 'mobile';
}

const OUTCOMES: ReadonlySet<unknown> = new Set(['deleted', 'anonymized', 'absent']);

export async function deleteCfAccount(options: CfAccountOptions): Promise<CfAccountDeletion> {
  const response = await createCfRequest(options)('/v1/auth/delete-account', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    ...(options.platform === 'web' ? { credentials: 'include' as const } : {}),
  });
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
