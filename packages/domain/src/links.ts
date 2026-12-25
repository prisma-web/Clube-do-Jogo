export type LinkKind = 'jogo' | 'perfil' | 'lista';

export interface LinkTarget {
  id: string;
  slug?: string | null;
}

export type LinkSegment = { id: string } | { slug: string };

export const LINK_SLUG_MAX = 60;
const FALLBACK: Record<LinkKind, string> = { jogo: 'jogo', perfil: 'perfil', lista: 'lista' };
const BASE: Record<LinkKind, string> = { jogo: '/jogos', perfil: '/perfil', lista: '/listas' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,198}[a-z0-9])?$/;
const SUFFIX = /^(?:\/[a-z0-9-]+)*$/;

export function slugify(text: string | null | undefined): string {
  const plain = (text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (plain.length <= LINK_SLUG_MAX) return plain;
  const cut = plain.slice(0, LINK_SLUG_MAX + 1);
  const boundary = cut.lastIndexOf('-');
  return (boundary > 0 ? cut.slice(0, boundary) : cut.slice(0, LINK_SLUG_MAX)).replace(/-+$/, '');
}

export const isLinkSlug = (value: string) => SLUG.test(value) && !UUID.test(value);

export function linkBase(kind: LinkKind, record: { id: string; title?: string | null; name?: string | null }): string {
  return slugify(kind === 'perfil' ? record.name : record.title) || `${FALLBACK[kind]}-${record.id.replace(/-/g, '').slice(0, 8)}`;
}

export function linkCandidates(base: string, year?: number | null): (attempt: number) => string {
  const dated = year && year > 0 ? [`${base}-${year}`] : [];
  return (attempt) => (attempt === 0 ? base : (dated[attempt - 1] ?? `${base}-${attempt - dated.length + 1}`));
}

export interface SluggedRecord {
  id: string;
  title?: string | null;
  name?: string | null;
  release_year?: number | null;
  created_at?: string | null;
}

export function assignLinkSlugs(kind: LinkKind, records: readonly SluggedRecord[], taken: Iterable<string> = []): Map<string, string> {
  const used = new Set(taken);
  const year = (record: SluggedRecord) => (kind === 'jogo' && record.release_year && record.release_year > 0 ? record.release_year : Infinity);
  const order = [...records].sort((a, b) =>
    (a.created_at ?? '\uffff').localeCompare(b.created_at ?? '\uffff') || year(a) - year(b) || a.id.localeCompare(b.id));
  const slugs = new Map<string, string>();
  for (const record of order) {
    const candidate = linkCandidates(linkBase(kind, record), kind === 'jogo' ? record.release_year : null);
    let attempt = 0;
    while (used.has(candidate(attempt))) attempt += 1;
    used.add(candidate(attempt));
    slugs.set(record.id, candidate(attempt));
  }
  return slugs;
}

export function parseLinkSegment(raw: string | null | undefined): LinkSegment | null {
  if (!raw) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw).trim().toLowerCase();
  } catch {
    return null;
  }
  if (UUID.test(decoded)) return { id: decoded };
  return SLUG.test(decoded) ? { slug: decoded } : null;
}

export function linkSegment(target: LinkTarget): string {
  return target.slug && isLinkSlug(target.slug) ? target.slug : encodeURIComponent(target.id);
}

const REMEMBERED_LINKS = 2000;
const idBySlug = new Map<string, string>();
const slugById = new Map<string, string>();

function keep(map: Map<string, string>, key: string, value: string) {
  map.delete(key);
  map.set(key, value);
  if (map.size > REMEMBERED_LINKS) map.delete(map.keys().next().value ?? key);
}

export function rememberLink(kind: LinkKind, target: LinkTarget): void {
  const id = target.id.toLowerCase();
  if (!('window' in globalThis) || !target.slug || !isLinkSlug(target.slug) || !UUID.test(id)) return;
  keep(idBySlug, `${kind}:${target.slug}`, id);
  keep(slugById, `${kind}:${id}`, target.slug);
}

export function rememberedLink(kind: LinkKind, segment: LinkSegment): Required<LinkTarget> | null {
  if ('slug' in segment) {
    const id = idBySlug.get(`${kind}:${segment.slug}`);
    return id ? { id, slug: segment.slug } : null;
  }
  const slug = slugById.get(`${kind}:${segment.id}`);
  return slug ? { id: segment.id, slug } : null;
}

export function linkPath(kind: LinkKind, target: LinkTarget, suffix = ''): string {
  rememberLink(kind, target);
  return `${BASE[kind]}/${linkSegment(target)}${SUFFIX.test(suffix) ? suffix : ''}`;
}

export const gameHref = (game: LinkTarget) => linkPath('jogo', game);
export const listPath = (list: LinkTarget) => linkPath('lista', list);
export const notesHref = (game: LinkTarget) => linkPath('jogo', game, '/anotacoes');
export const registrosHref = (game: LinkTarget) => linkPath('jogo', game, '/registros');

export function profilePath(person: LinkTarget, me?: string | null): string {
  return person.id === me ? '/perfil' : linkPath('perfil', person);
}

export function linkSuffix(kind: LinkKind, pathname: string): string | null {
  const match = new RegExp(`^${BASE[kind]}/[^/]+((?:/[^/]+)*)/?$`).exec(pathname);
  return match && SUFFIX.test(match[1]) ? match[1] : null;
}

export function isCanonicalSegment(raw: string, target: LinkTarget): boolean {
  return raw === linkSegment(target);
}
