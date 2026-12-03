import { DataError } from './errors';
import type { DataSupabaseClient } from './supabase';

export interface NotedGame {
  game: {
    id: string;
    title: string;
    image_url: string | null;
    release_year: number | null;
    platforms: string[] | null;
    custom_club_id: string | null;
  };
  count: number;
  latest: string;
}

const PAGE_SIZE = 1000;

export async function readNotedGames(supabase: DataSupabaseClient, userId: string): Promise<NotedGame[]> {
  const games = new Map<string, NotedGame>();
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('game_notes')
      .select('created_at,game:games(id,title,image_url,release_year,platforms,custom_club_id)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(start, start + PAGE_SIZE - 1);
    if (error) throw new DataError('listar anotações', 'Não foi possível carregar suas anotações.', error);
    for (const { game, created_at } of data) {
      if (!game) continue;
      const known = games.get(game.id);
      if (known) known.count += 1;
      else games.set(game.id, { game, count: 1, latest: created_at });
    }
    if (data.length < PAGE_SIZE) return [...games.values()];
  }
}
