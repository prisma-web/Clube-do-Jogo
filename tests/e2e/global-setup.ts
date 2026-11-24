import { removeTestData } from "./cleanup";

const BASE = "http://127.0.0.1:43122";

/**
 * Harbor's `next dev` compiles each route on its first hit, which can take longer than a test step waits on a
 * busy machine. One request per route the suite visits compiles them up front (ids that do not exist are fine:
 * the route compiles either way).
 */
async function warmUp() {
  const health = await fetch(`${BASE}/api/health`).catch(() => null);
  if (!health?.ok)
    throw Error(
      `The local app is not answering on ${BASE}. Start it with Harbor (environment "fullstack").`,
    );
  const search = await fetch(`${BASE}/api/search?q=Portal`).then((r) =>
    r.json(),
  );
  const game =
    (search as { id: string }[])[0]?.id ??
    "00000000-0000-0000-0000-000000000000";
  const id = "00000000-0000-0000-0000-000000000000";
  const routes = [
    "/entrar",
    "/clubes",
    "/jogos",
    `/jogos/${game}`,
    `/jogos/${game}/anotacoes`,
    "/diario",
    "/atividade",
    "/perfil",
    `/perfil/${id}`,
    `/perfil/${id}/seguidores`,
    `/listas/${id}`,
    "/convite/warm-up",
    "/c/warm-up",
    "/c/warm-up/ranking",
    "/c/warm-up/conversa",
    "/c/warm-up/convites",
    "/c/warm-up/configuracoes",
    "/c/warm-up/ciclos",
    "/recuperar-senha",
    "/conta/seguranca",
  ];
  for (const route of routes)
    await fetch(`${BASE}${route}`, {
      signal: AbortSignal.timeout(180000),
    }).catch(() => undefined);
}

export default async function globalSetup() {
  // Leftovers of an interrupted run (older than two hours, so a run in progress elsewhere is safe).
  await removeTestData("e2e-", 120);
  await warmUp();
}
