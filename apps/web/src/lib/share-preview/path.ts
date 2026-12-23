const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATTERNS = {
  site: /^(?:inicio|buscar|landing)$/,
  jogo: new RegExp(`^${UUID}$`),
  lista: new RegExp(`^${UUID}$`),
  perfil: new RegExp(`^${UUID}$`),
  clube: /^[a-z0-9][a-z0-9-]{2,63}$/,
} as const;
const VERSION = /^[0-9a-z]{1,32}$/;
const PREFIX = "/api/og/";

export type ShareKind = keyof typeof PATTERNS;

export interface ShareTarget {
  kind: ShareKind;
  id: string;
}

export function shareTarget(kind: string, id: string): ShareTarget | null {
  if (!Object.hasOwn(PATTERNS, kind)) return null;
  const known = kind as ShareKind;
  const clean = known === "clube" || known === "site" ? id : id.toLowerCase();
  return PATTERNS[known].test(clean) ? { kind: known, id: clean } : null;
}

export function shareImagePath({ kind, id }: ShareTarget, version: string): string {
  return `${PREFIX}${kind}/${id}/${version}.jpg`;
}

export function parseShareImage(parts: readonly string[]): (ShareTarget & { version: string }) | null {
  const [kind, id, file, ...rest] = parts;
  if (rest.length || !kind || !id || !file?.endsWith(".jpg")) return null;
  const version = file.slice(0, -4);
  const target = shareTarget(kind, id);
  return target && VERSION.test(version) ? { ...target, version } : null;
}

export function isShareImageApi(method: string, pathname: string): boolean {
  return (method === "GET" || method === "HEAD") && pathname.startsWith(PREFIX) && parseShareImage(pathname.slice(PREFIX.length).split("/")) !== null;
}
