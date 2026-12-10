import * as Linking from 'expo-linking';
import { safeNext } from '@clube-do-jogo/domain';
import { getMobileSiteUrl } from '@/platform';
import { firstParam, type RouteParam } from './params';

export function appCallbackUrl(next?: string): string {
  return Linking.createURL('auth/callback', next === undefined ? undefined : { queryParams: { next } });
}

export function emailRedirectUrl(next: string): string {
  const site = getMobileSiteUrl();
  return site ? `${site}/auth/callback?next=${encodeURIComponent(next)}` : appCallbackUrl(next);
}

export function returnPath(value: RouteParam, fallback = '/inicio'): string {
  const path = safeNext(firstParam(value), fallback);
  return /^\/(entrar|verificar|recuperar-senha|auth\/)/.test(path) ? fallback : path;
}

let pendingNext: string | null = null;

export function rememberNext(next: string) {
  pendingNext = next;
}

export function takeNext(fallback = '/inicio'): string {
  const next = pendingNext ?? fallback;
  pendingNext = null;
  return next;
}
