export type RealtimeScope = 'user' | 'club' | 'goty';

export const REALTIME_SCOPES: readonly RealtimeScope[] = ['user', 'club', 'goty'];

export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

export const REALTIME_EVENT_TYPES: readonly RealtimeEventType[] = ['INSERT', 'UPDATE', 'DELETE'];

export type RealtimeRow = Record<string, unknown>;

export interface RealtimeChangeEvent {
  table: string;
  eventType: RealtimeEventType;
  new: RealtimeRow;
  old: RealtimeRow;
  commit_timestamp: string;
}

export type RealtimeServerFrame =
  | { type: 'change'; id?: string; event: RealtimeChangeEvent; message?: RealtimeRow }
  | { type: 'connected'; scope: RealtimeScope; target: string };

export const REALTIME_TABLE_SCOPES = {
  user_notifications: 'user',
  user_reward_grants: 'user',
  club_memberships: 'user',
  club_cycles: 'club',
  club_settings: 'club',
  club_meetings: 'club',
  club_comments: 'club',
  comment_reactions: 'club',
  club_messages: 'club',
  club_message_reactions: 'club',
  goty_events: 'goty',
  goty_categories: 'goty',
} as const satisfies Record<string, RealtimeScope>;

export type RealtimeTable = keyof typeof REALTIME_TABLE_SCOPES;

export const REALTIME_SCOPE_COLUMN: Readonly<Record<RealtimeScope, string>> = {
  user: 'user_id',
  club: 'club_id',
  goty: 'edition_year',
};

export const REALTIME_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GOTY_EDITION_MIN = 2020;
export const GOTY_EDITION_MAX = 2100;

export function isRealtimeScope(value: unknown): value is RealtimeScope {
  return typeof value === 'string' && (REALTIME_SCOPES as readonly string[]).includes(value);
}

export function realtimeTableScope(table: string): RealtimeScope | null {
  return Object.hasOwn(REALTIME_TABLE_SCOPES, table) ? REALTIME_TABLE_SCOPES[table as RealtimeTable] : null;
}

export function isGotyEdition(value: unknown): boolean {
  const year = typeof value === 'string' && /^\d{4}$/.test(value) ? Number(value) : value;
  return typeof year === 'number' && Number.isInteger(year) && year >= GOTY_EDITION_MIN && year <= GOTY_EDITION_MAX;
}

export function isRealtimeTarget(scope: RealtimeScope, target: unknown): target is string {
  if (typeof target !== 'string') return false;
  return scope === 'goty' ? /^\d{4}$/.test(target) && isGotyEdition(target) : REALTIME_UUID.test(target);
}

export function canonicalTarget(scope: RealtimeScope, target: string): string {
  return scope === 'goty' ? target : target.toLowerCase();
}

function scalar(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return null;
}

export function realtimeEventTarget(scope: RealtimeScope, event: Pick<RealtimeChangeEvent, 'eventType' | 'new' | 'old'>): string | null {
  const column = REALTIME_SCOPE_COLUMN[scope];
  const row = event.eventType === 'DELETE' ? event.old : event.new;
  const value = scalar(row[column]) ?? (event.eventType === 'UPDATE' ? scalar(event.old[column]) : null);
  return value === null ? null : canonicalTarget(scope, value);
}

export interface RealtimeBinding {
  event: '*' | RealtimeEventType;
  table: string;
  filter?: string;
}

export function parseEqFilter(filter: string): { column: string; value: string } | null {
  const match = /^([a-z_][a-z0-9_]*)=eq\.(.+)$/.exec(filter);
  return match ? { column: match[1], value: match[2] } : null;
}

function rowMatches(row: RealtimeRow, column: string, value: string): boolean {
  const actual = scalar(row[column]);
  return actual !== null && actual === value;
}

export function matchesChangeBinding(binding: RealtimeBinding, event: RealtimeChangeEvent): boolean {
  if (binding.table !== event.table) return false;
  if (binding.event !== '*' && binding.event !== event.eventType) return false;
  if (!binding.filter) return true;
  const filter = parseEqFilter(binding.filter);
  if (!filter) return false;
  if (event.eventType === 'INSERT') return rowMatches(event.new, filter.column, filter.value);
  if (event.eventType === 'DELETE') return rowMatches(event.old, filter.column, filter.value);
  return rowMatches(event.new, filter.column, filter.value) || rowMatches(event.old, filter.column, filter.value);
}

function isRow(value: unknown): value is RealtimeRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseRealtimeEvent(value: unknown): RealtimeChangeEvent | null {
  if (!isRow(value)) return null;
  const { table, eventType, commit_timestamp: committedAt } = value;
  if (typeof table !== 'string' || !realtimeTableScope(table)) return null;
  if (typeof eventType !== 'string' || !(REALTIME_EVENT_TYPES as readonly string[]).includes(eventType)) return null;
  const next = value.new ?? {};
  const previous = value.old ?? {};
  if (!isRow(next) || !isRow(previous)) return null;
  if (committedAt !== undefined && typeof committedAt !== 'string') return null;
  return {
    table,
    eventType: eventType as RealtimeEventType,
    new: next,
    old: previous,
    commit_timestamp: committedAt ?? new Date(0).toISOString(),
  };
}

export const REALTIME_EVENT_KEYS = {
  club_comments: ['id', 'club_id', 'cycle_id'],
  comment_reactions: ['id', 'club_id', 'cycle_id', 'comment_id'],
  club_messages: ['id', 'club_id', 'thread_id'],
  club_message_reactions: ['id', 'club_id', 'message_id'],
  club_cycles: ['id', 'club_id', 'month'],
  club_settings: ['club_id'],
  club_meetings: ['id', 'club_id'],
  club_memberships: ['club_id', 'user_id'],
  user_notifications: ['id', 'user_id'],
  user_reward_grants: ['id', 'user_id', 'granted_at', 'seen_at', 'updated_at'],
  goty_events: ['edition_year'],
  goty_categories: ['id', 'edition_year'],
} as const satisfies Record<RealtimeTable, readonly string[]>;

function keepKeys(row: RealtimeRow, keys: readonly string[]): RealtimeRow {
  return Object.fromEntries(keys.filter(key => Object.hasOwn(row, key) && scalar(row[key]) !== null).map(key => [key, row[key]]));
}

export function sanitizeRealtimeEvent(event: RealtimeChangeEvent): RealtimeChangeEvent | null {
  if (!realtimeTableScope(event.table)) return null;
  const keys = REALTIME_EVENT_KEYS[event.table as RealtimeTable];
  return { table: event.table, eventType: event.eventType, new: keepKeys(event.new, keys), old: keepKeys(event.old, keys), commit_timestamp: event.commit_timestamp };
}

export function parseRealtimeFrame(raw: string): RealtimeServerFrame | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRow(value)) return null;
  if (value.type === 'change') {
    const event = parseRealtimeEvent(value.event);
    if (!event) return null;
    const id = typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 128 ? value.id : undefined;
    return { type: 'change', ...(id && { id }), event, ...(isRow(value.message) && { message: value.message }) };
  }
  if (value.type === 'connected' && isRealtimeScope(value.scope) && typeof value.target === 'string') {
    return { type: 'connected', scope: value.scope, target: value.target };
  }
  return null;
}
