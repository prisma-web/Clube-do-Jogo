import { isLinkSlug, type LinkKind, type LinkSegment } from '@clube-do-jogo/domain';
import type { DatabasePort } from './port';

export interface LinkResolution {
  id: string;
  slug: string | null;
}

const SCHEMA_MISSING = new Set(['PGRST202', '42883', '42703', 'PGRST204']);

export function linkResolution(value: unknown): LinkResolution | null {
  if (!value || typeof value !== 'object') return null;
  const { id, slug } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !id) return null;
  return { id, slug: typeof slug === 'string' && isLinkSlug(slug) ? slug : null };
}

export async function resolveLinkInDatabase(db: DatabasePort, kind: LinkKind, segment: LinkSegment): Promise<LinkResolution | null> {
  const { data, error } = await db.rpc('resolve_link', { link_kind: kind, segment: 'id' in segment ? segment.id : segment.slug });
  if (error && SCHEMA_MISSING.has(error.code ?? '')) return 'id' in segment ? { id: segment.id, slug: null } : null;
  if (error) throw error;
  return linkResolution(data);
}
