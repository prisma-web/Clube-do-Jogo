import type { Json } from "@clube-do-jogo/data";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type { BackdropFraming } from "@clube-do-jogo/domain";

/** The profile backdrop's settings (profiles.backdrop_game_ids, profiles.backdrop_tone). */
export interface ProfileShowcase {
  /** Favorites shown in the backdrop, in order; null shows the highlights. */
  gameIds: string[] | null;
  /** A key of BACKDROP_TONES; null is the app's accent. */
  tone: string | null;
  /** Per game id, how its cover sits in its panel; missing games use the automatic framing. */
  framing: Record<string, BackdropFraming> | null;
  /** 0–100, how strongly the covers take the tone; null is the default. */
  intensity: number | null;
}

export const DEFAULT_SHOWCASE: ProfileShowcase = { gameIds: null, tone: null, framing: null, intensity: null };

export const showcaseKey = (userId: string) => `profile:showcase:${userId}`;

/**
 * A profile's backdrop settings. Read apart from the profile row so a database that does not have
 * the columns yet (deploy before migration) only loses the customization, never the profile.
 */
export async function fetchProfileShowcase(supabase: DataSupabaseClient, userId: string): Promise<ProfileShowcase> {
  // Public to everyone, signed in or not (public_profile, 20261130060000_public_profiles.sql).
  const publicProfile = await supabase.rpc("public_profile", { target_user: userId });
  if (!publicProfile.error) return showcaseOf(publicProfile.data);
  // A database without public_profile yet: the profile row, as the reader may see it.
  const read = (columns: string) => supabase.from("profiles").select(columns).eq("id", userId).maybeSingle();
  let { data, error } = await read("backdrop_game_ids,backdrop_tone,backdrop_framing,backdrop_intensity");
  // A database still without the intensity column (20261129040000) keeps the rest.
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
