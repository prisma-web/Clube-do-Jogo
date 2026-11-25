import type { Json } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type { BackdropFraming } from "@clube-do-jogo/domain";

export interface ProfileShowcase {
  gameIds: string[] | null;
  tone: string | null;
  framing: Record<string, BackdropFraming> | null;
  intensity: number | null;
}

export const DEFAULT_SHOWCASE: ProfileShowcase = { gameIds: null, tone: null, framing: null, intensity: null };

export const showcaseKey = (userId: string) => `profile:showcase:${userId}`;

export async function fetchProfileShowcase(supabase: DataSupabaseClient, userId: string): Promise<ProfileShowcase> {
  const publicProfile = await supabase.rpc("public_profile", { target_user: userId });
  if (!publicProfile.error) return showcaseOf(publicProfile.data);
  const read = (columns: string) => supabase.from("profiles").select(columns).eq("id", userId).maybeSingle();
  let { data, error } = await read("backdrop_game_ids,backdrop_tone,backdrop_framing,backdrop_intensity");
  if (error) ({ data, error } = await read("backdrop_game_ids,backdrop_tone,backdrop_framing"));
  if (error) return DEFAULT_SHOWCASE;
  return showcaseOf(data);
}

function showcaseOf(data: unknown): ProfileShowcase {
  if (!data) return DEFAULT_SHOWCASE;
  const row = data as unknown as {
    backdrop_game_ids: string[] | null;
    backdrop_tone: string | null;
    backdrop_framing: Record<string, BackdropFraming> | null;
    backdrop_intensity?: number | null;
  };
  return {
    gameIds: row.backdrop_game_ids?.length ? row.backdrop_game_ids : null,
    tone: row.backdrop_tone,
    framing: row.backdrop_framing && typeof row.backdrop_framing === "object" ? row.backdrop_framing : null,
    intensity: typeof row.backdrop_intensity === "number" ? row.backdrop_intensity : null,
  };
}

export async function saveProfileShowcase(supabase: DataSupabaseClient, userId: string, showcase: ProfileShowcase) {
  const { error } = await supabase
    .from("profiles")
    .update({
      backdrop_game_ids: showcase.gameIds?.length ? showcase.gameIds.slice(0, 5) : null,
      backdrop_tone: showcase.tone,
      backdrop_framing: showcase.framing as Json,
      backdrop_intensity: showcase.intensity,
    })
    .eq("id", userId);
  if (error) throw error;
}
