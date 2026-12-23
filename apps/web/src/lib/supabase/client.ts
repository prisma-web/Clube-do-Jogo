import type { DataPort } from "@clube-do-jogo/data/port";
import { webCf } from "@/lib/cf-ports";
import { supabasePort } from "@/lib/supabase/legacy-port";

export function createDataPort(clubId: string | null = null): DataPort {
  const cf = webCf();
  return cf ? cf.port(clubId) : supabasePort(clubId);
}
