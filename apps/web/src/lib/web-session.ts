import { createClient, createDataPort } from "@/lib/supabase/client";
import { webCf } from "./cf-ports";
import { watchCfSession, type CfSessionChange } from "./cf-session";

export function watchWebSession(listener: (change: CfSessionChange) => void): () => void {
  const cf = webCf();
  if (cf) return watchCfSession(cf.auth, listener);
  return createDataPort().auth.onChange((event, session) => listener({ status: "known", event, session }));
}

export async function signOutOfWeb(): Promise<{ error: unknown } | void> {
  const cf = webCf();
  if (cf) return cf.auth.signOut();
  return createClient().auth.signOut();
}
