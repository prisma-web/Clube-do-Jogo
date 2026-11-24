// The app database as service_role, for the custom game pipeline (docs/custom-games.md).
//
// Default: the isolated local Supabase (infra/local-supabase), whatever the shell exports.
// Production only with --production plus SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the
// environment: nothing here ever reads an .env file. Never print the key.
import { createClient } from "@supabase/supabase-js";
import { localEnvironment } from "../../infra/local-supabase/environment.mjs";

export function serviceClient(args) {
  if (args.includes("--production")) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("--production needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.");
    return { client: createClient(url, key, { auth: { persistSession: false } }), target: new URL(url).host };
  }
  const env = localEnvironment();
  return {
    client: createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
    target: "local",
  };
}

/** `--name value` from argv, or undefined. */
export function option(args, name) {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
}
