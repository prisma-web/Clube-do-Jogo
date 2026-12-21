import { localEnvironment } from "../../infra/local-supabase/environment.mjs";

export const PASSWORD = "local-test-not-production1!";

export function supabaseKeys(lab) {
  process.env.CLUBE_SUPABASE_WORKDIR = lab.workdir;
  const env = localEnvironment();
  return { url: env.NEXT_PUBLIC_SUPABASE_URL, anon: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, service: env.SUPABASE_SERVICE_ROLE_KEY };
}

async function call(url, init, what) {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Error(`${what} answered ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

export function accountEmail(runId, name) {
  return `e2e-${runId}-${name}-${Date.now().toString(36)}@local.test`;
}

export async function createAccount(keys, runId, name) {
  const email = accountEmail(runId, name.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const user = await call(
    `${keys.url}/auth/v1/admin/users`,
    {
      method: "POST",
      headers: { apikey: keys.service, authorization: `Bearer ${keys.service}`, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD, email_confirm: true, user_metadata: { name } }),
    },
    "Auth admin createUser",
  );
  return { id: user.id, email, name };
}

export async function accessToken(keys, email) {
  const session = await call(
    `${keys.url}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: keys.anon, "content-type": "application/json" },
      body: JSON.stringify({ email, password: PASSWORD }),
    },
    "Auth password sign-in",
  );
  return session.access_token;
}

export async function rpc(keys, token, name, args) {
  return call(
    `${keys.url}/rest/v1/rpc/${name}`,
    {
      method: "POST",
      headers: { apikey: keys.anon, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
    },
    `RPC ${name}`,
  );
}
