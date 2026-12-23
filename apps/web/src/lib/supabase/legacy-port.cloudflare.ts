import type * as legacy from "./legacy-port";

const unavailable = () => {
  throw new Error("The Supabase client is not part of a Cloudflare build");
};

export const supabasePort: typeof legacy.supabasePort = unavailable;
export const signOutOfSupabase: typeof legacy.signOutOfSupabase = unavailable;
