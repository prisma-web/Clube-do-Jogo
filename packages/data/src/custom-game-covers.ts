import type { DatabasePort } from './port';

export interface InlineCustomCover {
  id: string;
  image_url: string;
}

export async function readInlineCustomCovers(supabase: DatabasePort, afterId: string, limit: number): Promise<InlineCustomCover[]> {
  const { data, error } = await supabase
    .from('games')
    .select('id, image_url')
    .not('custom_club_id', 'is', null)
    .like('image_url', 'data:%')
    .gt('id', afterId)
    .order('id')
    .limit(limit);
  if (error) throw error;
  return (data ?? []).flatMap(({ id, image_url }) => (image_url ? [{ id, image_url }] : []));
}

export async function linkCustomGameCover(supabase: DatabasePort, gameId: string, inlineMd5: string, coverUrl: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('link_custom_game_cover', { target_game: gameId, inline_md5: inlineMd5, cover_url: coverUrl });
  if (error) throw error;
  return data === true;
}
