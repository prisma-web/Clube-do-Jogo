import "server-only";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import Link from "next/link";
import { localCatalogDirectory, readLocalCatalog } from "@/lib/local-catalog";
import {
  matchRequest,
  mergeCommand,
  parseClubRequests,
  type CatalogIdentity,
  type ClubRequestsFile,
} from "./club-requests-model";
import { StudioShell, formatDate, formatNumber } from "./studio-shell";
import styles from "./studio.module.css";

const MAX_BYTES = 16_000_000;

async function readJsonFile(path: string): Promise<unknown | null> {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > MAX_BYTES) return null;
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

const identity = (row: Record<string, unknown>): CatalogIdentity | null =>
  typeof row.id === "string" && typeof row.title === "string"
    ? {
        id: row.id,
        title: row.title,
        aliases: Array.isArray(row.aliases) ? row.aliases.filter((a): a is string => typeof a === "string") : [],
        releaseYear: Number.isInteger(row.release_year) ? (row.release_year as number) : null,
      }
    : null;

/**
 * "Pedidos dos clubes": club custom games the catalog does not have yet, by demand, each with the
 * catalog records that may be it (merge candidates) or the priority index entries to collect.
 * Reads club-requests.json (npm run custom-games:export); never the app database.
 */
export async function StudioRequests() {
  const directory = localCatalogDirectory();
  const [raw, snapshot, priority] = await Promise.all([
    readJsonFile(resolve(directory, "club-requests.json")),
    readLocalCatalog(),
    readJsonFile(resolve(directory, "priority-index.json")),
  ]);
  const file: ClubRequestsFile = parseClubRequests(raw);
  const published = new Set(snapshot.games.map((game) => game.id));
  const catalog = snapshot.games.flatMap((game) => identity(game) || []);
  const priorityRows = Array.isArray(priority)
    ? priority
    : priority && typeof priority === "object" && Array.isArray((priority as { games?: unknown }).games)
      ? (priority as { games: unknown[] }).games
      : [];
  const index = priorityRows.flatMap((row) =>
    row && typeof row === "object" && !published.has(String((row as { id?: unknown }).id)) ? identity(row as Record<string, unknown>) || [] : [],
  );
  const total = file.requests.reduce((sum, request) => sum + request.customGameIds.length, 0);

  return (
    <StudioShell section="requests" updatedAt={snapshot.stats.updatedAt}>
      <div className={styles.pageTitle}>
        <h1>Pedidos dos clubes</h1>
        <p className={styles.small}>
          Jogos personalizados que os clubes criaram porque o catálogo não tinha. Mais clubes, ciclos e pessoas
          = mais prioridade. Quando a ficha oficial existir, o merge troca o jogo personalizado por ela em
          votos, ciclos e diários (docs/custom-games.md).
          {file.exportedAt
            ? ` Exportado em ${formatDate(file.exportedAt)}: ${formatNumber(file.requests.length)} títulos, ${formatNumber(total)} jogos personalizados.`
            : ""}
        </p>
      </div>
      {!raw ? (
        <div className={styles.card}>
          <h2>Nenhuma exportação ainda</h2>
          <p className={styles.muted}>
            Rode <code>npm run custom-games:export</code> para ler os pedidos do banco local do app.
          </p>
        </div>
      ) : !file.requests.length ? (
        <div className={styles.card}>
          <h2>Nenhum pedido</h2>
          <p className={styles.muted}>Nenhum clube criou jogo personalizado.</p>
        </div>
      ) : (
        <div className={`${styles.card} ${styles.scroll}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Demanda</th>
                <th scope="col">Pedido</th>
                <th scope="col">Clubes · pessoas · votos · ciclos</th>
                <th scope="col">No catálogo</th>
              </tr>
            </thead>
            <tbody>
              {file.requests.map((request) => {
                const matches = matchRequest(request, catalog, index);
                return (
                  <tr key={request.titleKey}>
                    <td>
                      <strong>{formatNumber(request.demand)}</strong>
                    </td>
                    <td>
                      <strong>{request.title}</strong>
                      <div className={styles.small}>
                        {[request.releaseYear, request.platforms.join(", ")].filter(Boolean).join(" · ") || "sem ano e plataforma"}
                        {request.firstRequestedAt ? ` · desde ${formatDate(request.firstRequestedAt)}` : ""}
                      </div>
                      {request.description && <div className={styles.muted}>{request.description}</div>}
                    </td>
                    <td>
                      {formatNumber(request.clubs)} · {formatNumber(request.people)} · {formatNumber(request.votes)} ·{" "}
                      {formatNumber(request.cycles)}
                    </td>
                    <td>
                      {matches.length ? (
                        <ul style={{ display: "grid", gap: "0.75rem" }}>
                          {matches.map((match) => (
                            <li key={match.id}>
                              <span className={styles.chips}>
                                <span className={`${styles.badge} ${match.source === "catalog" ? styles.good : styles.info}`}>
                                  {match.source === "catalog" ? "Ficha" : "Só no índice"}
                                </span>
                                <span className={styles.badge}>{match.kind === "exact" ? "nome igual" : "nome parecido"}</span>
                              </span>{" "}
                              {match.source === "catalog" ? (
                                <Link href={`/mvp/game/${match.id}`}>{match.title}</Link>
                              ) : (
                                match.title
                              )}
                              {match.releaseYear ? ` (${match.releaseYear})` : ""}
                              {match.source === "catalog" &&
                                request.customGameIds.map((customId) => (
                                  <div key={customId}>
                                    <code className={styles.small}>{mergeCommand(customId, match.id)}</code>
                                  </div>
                                ))}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className={styles.muted}>Nada parecido: verificar se o jogo existe</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </StudioShell>
  );
}
