import { authLinkDefaultTarget, authRedirectTarget, isEmailLinkType, type EmailLinkType } from '@clube-do-jogo/domain';
import { firstParam, type RouteParam } from './params';

export type CallbackParams = Partial<Record<'code' | 'type' | 'next' | 'error' | 'error_code' | 'message', RouteParam>>;

export type CallbackStep =
  | { kind: 'exchange'; code: string; target: string; type: EmailLinkType | null }
  | { kind: 'open'; target: string }
  | { kind: 'fail'; reason: string; type: EmailLinkType | null };

export function withParam(path: string, name: string, value: string): string {
  const url = new URL(path, 'https://clube.invalid');
  url.searchParams.set(name, value);
  return url.pathname + url.search + url.hash;
}

export function callbackStep(params: CallbackParams, siteUrl: string | null): CallbackStep {
  const type = firstParam(params.type) ?? null;
  const target = authRedirectTarget(firstParam(params.next), siteUrl ?? 'https://clube.invalid', authLinkDefaultTarget(type));
  const linkType = isEmailLinkType(type) ? type : null;
  const fail = (reason: string): CallbackStep => ({ kind: 'fail', reason, type: linkType });
  const code = firstParam(params.code);
  if (code) return { kind: 'exchange', code, target, type: linkType };
  const errorCode = firstParam(params.error_code) || firstParam(params.error);
  if (errorCode) return fail(errorCode);
  if (firstParam(params.message)) return { kind: 'open', target: withParam(target, 'email', 'pendente') };
  return fail('invalid_link');
}

export function signedOutTarget(target: string): string {
  return `/entrar?next=${encodeURIComponent(target)}`;
}
