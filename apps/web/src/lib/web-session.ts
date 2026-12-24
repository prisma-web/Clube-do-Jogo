import { AUTH_MESSAGES, authMessage } from "@clube-do-jogo/domain";
import { createDataPort } from "@/lib/supabase/client";
import { signOutOfSupabase } from "@/lib/supabase/legacy-port";
import { webCf } from "./cf-ports";
import { watchCfSession, type CfSessionChange } from "./cf-session";
import { UserFacingError } from "./user-errors";

export function watchWebSession(listener: (change: CfSessionChange) => void): () => void {
  const cf = webCf();
  if (cf) return watchCfSession(cf.auth, listener);
  return createDataPort().auth.onChange((event, session) => listener({ status: "known", event, session }));
}

export async function retryWebSession(): Promise<void> {
  await webCf()?.auth.retry().catch(() => null);
}

export async function signOutOfWeb(): Promise<{ error: unknown } | void> {
  const cf = webCf();
  if (!cf) return signOutOfSupabase();
  try {
    await cf.auth.signOut();
  } catch (error) {
    throw new UserFacingError(authMessage(error, AUTH_MESSAGES.signOutFailed));
  }
}
