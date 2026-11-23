import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fileCatalogId } from "@/lib/file-catalog";
import {
  localCatalogDirectory,
  localCatalogEnabled,
} from "@/lib/local-catalog";
import styles from "@/components/catalog-mvp/catalog-mvp.module.css";
import reviewStyles from "./review.module.css";

type ReviewItem = {
  id: string;
  title: string;
  reasons: string[];
  galleryCount: number;
  suggestedStage: string;
  revision: number;
  decision?: {
    status: string;
    stale: boolean;
    visualInspected: boolean;
    note?: string;
    applied?: boolean;
    applicationIssues?: string[];
    reviewer?: {
      kind: string;
      name: string;
      model?: string;
      effort?: string;
      executionId?: string;
    };
  } | null;
};
type Audit = { schema: number; createdAt: string; items: ReviewItem[] };
const reasons: Record<string, string> = {
  missing_cover: "Sem capa",
  cover_dimensions_unknown: "Dimensões da capa não verificadas",
  nonportrait_cover: "Capa horizontal",
  low_resolution_cover: "Capa de baixa resolução",
  gallery_below_five: "Galeria incompleta",
  duplicate_gallery_urls: "Imagens repetidas",
  missing_trailer: "Sem trailer",
  trailer_evidence_incomplete: "Fonte do trailer incompleta",
  trailer_identity_review: "Conferir o jogo do trailer",
  trailer_playback_unverified: "Reprodução ainda não testada",
  missing_synopsis: "Sem sinopse",
  missing_platforms: "Sem plataformas",
  identity_or_edition_issue: "Conferir edição do jogo",
};
const decisions: Record<string, string> = {
  proposed: "Melhoria proposta",
  approved: "Revisão aprovada",
  incomplete: "Revisão incompleta",
  dismissed: "Sem alteração necessária",
};

export default async function LocalReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (
    !localCatalogEnabled() ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
      (await headers()).get("host") || "",
    )
  )
    notFound();
  const isolatedMvp = process.env.LOCAL_CATALOG_MVP === "true";
  const catalogHref = isolatedMvp ? "/mvp/catalog" : "/jogos";
  const gameHref = (id: string) =>
    isolatedMvp ? `/mvp/game/${id}` : `/jogos/${id}`;
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  const stage = typeof params.stage === "string" ? params.stage : "";
  let audit: Audit | null = null,
    error = "";
  try {
    const path = resolve(localCatalogDirectory(), "review", "audit.json");
    if ((await stat(path)).size > 8_000_000)
      throw Error("Review report exceeds local bound");
    const data = JSON.parse(await readFile(path, "utf8")) as Audit;
    if (
      data.schema !== 1 ||
      !Array.isArray(data.items) ||
      data.items.length > 10000 ||
      data.items.some(
        (item) =>
          !item ||
          !fileCatalogId(item.id) ||
          typeof item.title !== "string" ||
          !Array.isArray(item.reasons),
      )
    )
      throw Error("Invalid review report");
    audit = data;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "ENOENT")
      error =
        "Não foi possível ler a auditoria local. Gere o relatório novamente.";
  }
  const items = (audit?.items || []).filter(
    (item) =>
      item.title
        .toLocaleLowerCase("pt-BR")
        .includes(query.toLocaleLowerCase("pt-BR")) &&
      (!stage ||
        (stage === "reviewed"
          ? item.decision?.reviewer?.kind === "llm"
          : item.suggestedStage === stage)),
  );
  const pageCount = Math.max(1, Math.ceil(items.length / 50));
  const rawPage = Number(params.page || 1);
  const page = Math.min(
    pageCount,
    Math.max(1, Number.isInteger(rawPage) ? rawPage : 1),
  );
  const href = (number: number) =>
    `/mvp/review?${new URLSearchParams({ q: query, stage, page: String(number) })}`;
  const date = new Date(audit?.createdAt || "");
  return (
    <div className={styles.root}>
      <a className={styles.skipLink} href="#review-content">
        Pular para o conteúdo
      </a>
      <header className={styles.header}>
        <a className={styles.brand} href={catalogHref}>
          Clube do Jogo<span>CATÁLOGO LOCAL · REVISÃO</span>
        </a>
        <nav aria-label="Navegação do catálogo">
          <a href={catalogHref}>Catálogo</a>
          <Link href="/mvp/review" aria-current="page">
            Refino LLM
          </Link>
        </nav>
      </header>
      <main className={styles.main} id="review-content">
        <div className={styles.heading}>
          <div>
            <h1>Refino LLM</h1>
            <p>
              Auditoria e revisões registradas. As propostas só entram no
              catálogo depois de aplicadas pelo coletor.
            </p>
          </div>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !audit ? (
          <p>
            A auditoria ainda não foi gerada. Execute{" "}
            <code>node scripts/catalog-mvp/review.mjs audit</code> no projeto.
          </p>
        ) : (
          <>
            <p className={styles.results}>
              Auditoria de{" "}
              {Number.isNaN(date.getTime())
                ? "data não informada"
                : date.toLocaleString("pt-BR", {
                    timeZone: "America/Fortaleza",
                  })}{" "}
              · {audit.items.length} jogos ·{" "}
              {
                audit.items.filter(
                  (item) => item.decision?.reviewer?.kind === "llm",
                ).length
              }{" "}
              com revisão LLM registrada
            </p>
            <form className={styles.filters} action="/mvp/review">
              <label className={styles.search}>
                Jogo
                <input
                  type="search"
                  name="q"
                  defaultValue={query}
                  maxLength={120}
                />
              </label>
              <label>
                Etapa
                <select name="stage" defaultValue={stage}>
                  <option value="">Todas</option>
                  <option>Refino automático</option>
                  <option>Refino LLM</option>
                  <option>Verificação técnica</option>
                  <option value="reviewed">Com revisão LLM registrada</option>
                </select>
              </label>
              <button className={reviewStyles.button} type="submit">
                Filtrar
              </button>
              <a className={reviewStyles.button} href={href(page)}>
                Recarregar
              </a>
            </form>
            <p className={styles.results}>
              {items.length} jogos encontrados · Página {page} de {pageCount}
            </p>
            <ol className={reviewStyles.list} start={(page - 1) * 50 + 1}>
              {items.slice((page - 1) * 50, page * 50).map((item) => (
                <li key={item.id} className={reviewStyles.row}>
                  <a
                    href={gameHref(item.id)}
                    className={reviewStyles.coverLink}
                    aria-label={`Ver ${item.title}`}
                  >
                    {item.reasons.includes("missing_cover") ? (
                      <span>Sem capa</span>
                    ) : (
                      <img
                        src={`/api/local-catalog/${item.id}/cover?v=${item.revision}`}
                        alt=""
                        width={72}
                        height={96}
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                  </a>
                  <div className={reviewStyles.content}>
                    <h2>
                      <a href={gameHref(item.id)}>{item.title}</a>
                    </h2>
                    <p>
                      {item.suggestedStage} · {item.galleryCount}/5 imagens
                    </p>
                    <ul className={reviewStyles.reasons}>
                      {item.reasons.map((reason) => (
                        <li key={reason}>{reasons[reason] || reason}</li>
                      ))}
                    </ul>
                    {item.decision ? (
                      <p className={reviewStyles.decision}>
                        {decisions[item.decision.status] ||
                          item.decision.status}
                        {item.decision.applied
                          ? " · Alterações aplicadas"
                          : " · Sem alteração aplicada"}
                        {item.decision.stale
                          ? " · Registro anterior a alterações no jogo"
                          : ""}
                        {item.decision.reviewer?.kind === "llm"
                          ? ` · ${item.decision.reviewer.model || "Modelo não informado"} · effort ${item.decision.reviewer.effort || "não informado"}`
                          : " · Revisão humana"}
                        {item.decision.visualInspected
                          ? " · Imagens inspecionadas"
                          : " · Sem inspeção visual registrada"}
                      </p>
                    ) : (
                      <p className={reviewStyles.decision}>
                        Refino LLM ainda não registrado
                      </p>
                    )}
                    {item.decision?.note && <p>{item.decision.note}</p>}
                    {Boolean(item.decision?.applicationIssues?.length) && (
                      <ul className={reviewStyles.reasons}>
                        {item.decision!.applicationIssues!.map(
                          (issue, index) => (
                            <li key={index}>{issue}</li>
                          ),
                        )}
                      </ul>
                    )}
                    {item.decision?.reviewer?.executionId && (
                      <p className={reviewStyles.decision}>
                        Execução: {item.decision.reviewer.executionId}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {!items.length && <p>Nenhum jogo corresponde a esses filtros.</p>}
            {pageCount > 1 && (
              <nav
                className={reviewStyles.pagination}
                aria-label="Páginas da revisão"
              >
                {page > 1 && (
                  <a className={reviewStyles.button} href={href(page - 1)}>
                    Anterior
                  </a>
                )}
                {page < pageCount && (
                  <a className={reviewStyles.button} href={href(page + 1)}>
                    Próxima
                  </a>
                )}
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
