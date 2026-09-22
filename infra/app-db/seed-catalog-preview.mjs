import { createClient } from "@supabase/supabase-js";
import { localEnvironment } from "../local-supabase/environment.mjs";
const env = localEnvironment();
const admin = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const email = "catalogo@local.test",
  password = "Catalogo-local-2026!";
const users = await admin.auth.admin.listUsers({ perPage: 1000 });
if (users.error) throw users.error;
if (!users.data.users.some((u) => u.email === email)) {
  const result = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: "Explorador do catálogo" },
  });
  if (result.error) throw result.error;
}
const client = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false } },
);
const login = await client.auth.signInWithPassword({ email, password });
if (login.error) throw login.error;
for (const [slug, name] of [
  ["catalogo-local", "Clube do catálogo"],
  ["retro-local", "Clube retrô"],
]) {
  const existing = await client.from("clubs").select("id").eq("slug", slug);
  if (existing.error) throw existing.error;
  if (!existing.data.length) {
    const created = await client.rpc("create_club", {
      club_name: name,
      club_slug: slug,
    });
    if (created.error) throw created.error;
  }
}
await client.auth.signOut();
console.log(
  "Local preview account and two clubs ready. No production data accessed.",
);
