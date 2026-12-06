import { removeTestData } from "./cleanup";

const BASE = process.env.CLUBE_E2E_URL || "http://127.0.0.1:43122";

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
    "/inicio",
    "/biblioteca",
    "/biblioteca/jogos",
    "/biblioteca/diario",
    "/atividade",
    "/perfil",
    `/perfil/${id}`,
    `/perfil/${id}/seguidores`,
    `/listas/${id}`,
    "/convite/warm-up",
    "/c/warm-up",
    "/c/warm-up/conversa",
    "/c/warm-up/convites",
    "/c/warm-up/configuracoes",
    "/c/warm-up/ciclos/2026-01",
    "/recuperar-senha",
    "/conta/seguranca",
  ];
  for (const route of routes)
    await fetch(`${BASE}${route}`, {
      signal: AbortSignal.timeout(180000),
    }).catch(() => undefined);
}

export default async function globalSetup() {
  await removeTestData("e2e-", 120);
  await warmUp();
}
