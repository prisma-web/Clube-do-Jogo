import type { SupabaseClient } from '@supabase/supabase-js';
import type { Game } from '@clube-do-jogo/domain';
import type { Database, Tables } from './database.types';

export type { Database, Json, Tables, TablesInsert, TablesUpdate } from './database.types';

export type DataSupabaseClient = SupabaseClient<Database>;

export const REALTIME_OPTIONS = {
  timeout: 20_000,
  reconnectAfterMs: (tries: number) => Math.min(60_000, 2_000 * 2 ** Math.max(0, tries - 1)) + Math.round(Math.random() * 3_000),
};

let topics = 0;

export function uniqueTopic(name: string): string {
  return `${name}:${++topics}`;
}

type DatabaseFunctions = Database['public']['Functions'];
type RpcArgs<Fn extends keyof DatabaseFunctions> = DatabaseFunctions[Fn]['Args'];

export type RpcArgsAcceptingNull<
  Fn extends keyof DatabaseFunctions,
  Nullable extends keyof RpcArgs<Fn>,
> = {
  [P in keyof RpcArgs<Fn>]: P extends Nullable ? RpcArgs<Fn>[P] | null : RpcArgs<Fn>[P];
};

export function rpcArgsAcceptingNull<
  Fn extends keyof DatabaseFunctions,
  Nullable extends keyof RpcArgs<Fn>,
>(args: RpcArgsAcceptingNull<Fn, Nullable>): RpcArgs<Fn> {
  return args as RpcArgs<Fn>;
}

export type RpcArgsWithNulls<Fn extends keyof DatabaseFunctions> = {
  [P in keyof RpcArgs<Fn>]: RpcArgs<Fn>[P] | null;
};

export function rpcArgsWithNulls<Fn extends keyof DatabaseFunctions>(args: RpcArgsWithNulls<Fn>): RpcArgs<Fn> {
  return args as RpcArgs<Fn>;
}

export function gameRowAsDomain(row: Tables<'games'>): Game {
  return row as Game;
}

export function gameRowsAsDomain(rows: Tables<'games'>[]): Game[] {
  return rows as Game[];
}

export function untypedClient(client: DataSupabaseClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}
