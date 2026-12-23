import { createSupabaseDataPort, type DataPort } from "@clube-do-jogo/data/port";
import { clubClient, createClient } from "./browser";

export function supabasePort(clubId: string | null): DataPort {
  return createSupabaseDataPort(clubId ? clubClient(clubId) : createClient());
}

export async function signOutOfSupabase(): Promise<{ error: unknown }> {
  return createClient().auth.signOut();
}
