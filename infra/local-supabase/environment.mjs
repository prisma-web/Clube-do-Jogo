import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
export function localEnvironment() {
  // Never load app .env here: it may point at production. Do not log this result.
  const status = JSON.parse(
    execFileSync(
      resolve("node_modules/.bin/supabase"),
      [
        "status",
        "--workdir",
        resolve("infra/local-supabase"),
        "--output",
        "json",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20000 },
    ),
  );
  if (
    status.API_URL !== "http://127.0.0.1:54381" ||
    !status.ANON_KEY ||
    !status.SERVICE_ROLE_KEY
  )
    throw new Error(
      "Expected isolated local Supabase on 54381 with legacy local JWT keys",
    );
  return {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  };
}
