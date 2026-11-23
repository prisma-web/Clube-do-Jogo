import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "./studio.module.css";
import { readPilots, readStudio } from "./studio-data";
import {
  contactSheetUrl,
  decisionLabels,
  filterHref,
  filterRows,
  gapLabels,
  hostOf,
  minorGaps,
  portableSource,
  type Candidate,
  type Decision,
  type LlmApplication,
  type RawGame,
  type StudioFilters as Filters,
} from "./studio-model";
import { gameHref, PAGE_SIZE } from "./studio-games";
import {
  DecisionBadge,
  decisionTone,
  formatDate,
  formatNumber,
  ReadinessBadge,
  StudioShell,
} from "./studio-shell";
import { safeSource, youtubeId } from "./types";

const languageNames = {
  pt: "português (heurística)",
  en: "inglês (heurística)",
  other: "idioma indefinido (heurística)",
  none: "sem sinopse",
} as const;

function External({ url, children }: { url?: string; children?: React.ReactNode }) {
  const safe = safeSource(url);
  if (!safe) return <span>{children || url || "—"}</span>;
  return (
    <a href={safe} target="_blank" rel="noreferrer noopener">
      {children || hostOf(safe) || safe}
    </a>
  );
}

function CandidateView({ candidate }: { candidate: Candidate }) {
  return (
    <div>
      <External url={candidate.url}>{candidate.title || candidate.url}</External>
      {candidate.source && candidate.source !== candidate.url && (
        <div className={`${styles.small} ${styles.muted}`}>
          fonte: <External url={candidate.source} />
        </div>
      )}
      {candidate.note && <div className={`${styles.small} ${styles.muted}`}>{candidate.note}</div>}
    </div>
  );
}

function Evidence({ decision }: { decision: Decision }) {
  if (!decision.evidence?.length) return null;
  return (
    <details className={styles.details}>
      <summary>Evidências ({decision.evidence.length})</summary>
      <ul className={styles.evidence}>
        {decision.evidence.map((entry, index) => {
          const sheet = contactSheetUrl(entry.source);
          const source = portableSource(entry.source);
          return (
            <li key={index}>
              <span>
                <span className={styles.badge}>{entry.kind}</span>{" "}
                {safeSource(source) ? <External url={source} /> : <code>{source}</code>}
              </span>
              {entry.note && <span className={styles.muted}>{entry.note}</span>}
              {sheet && (
                 
                <img className={styles.sheet} src={sheet} alt="Contact sheet inspecionada" loading="lazy" />
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** Proposal vs. the current field, row by row. */
function Comparison({ game, decision }: { game: RawGame; decision: Decision }) {
  const proposals = decision.proposals || {};
  const cover = game.provenance?.cover;
  const trailer = game.provenance?.trailer;
  const gallery = game.provenance?.gallery || [];
  const rows = [
    {
      label: "Capa",
      current: game.image_url ? (
        <span>
          {cover?.kind || "Capa"} · <External url={cover?.source} />
          {cover?.width ? ` · ${cover.width}×${cover.height}` : ""}
        </span>
      ) : (
        "Sem capa"
      ),
      proposed: proposals.cover ? <CandidateView candidate={proposals.cover} /> : null,
    },
    {
      label: "Galeria",
      current: `${new Set(game.screenshot_urls || []).size}/5 · ${[...new Set(gallery.map((entry) => hostOf(entry.source)).filter(Boolean))].join(", ") || "—"}`,
      proposed: proposals.gallery?.length ? (
        <div>
          <span className={styles.badge}>{proposals.galleryMode === "replace" ? "substituir" : "acrescentar"}</span>
          {proposals.gallery.map((candidate, index) => (
            <CandidateView key={index} candidate={candidate} />
          ))}
        </div>
      ) : null,
    },
    {
      label: "Trailer",
      current: game.trailer_url ? (
        <span>
          <External url={game.trailer_url}>{trailer?.title || game.trailer_url}</External>
          {trailer?.channel ? ` · ${trailer.channel}` : ""}
        </span>
      ) : (
        "Sem trailer"
      ),
      proposed: proposals.trailer ? <CandidateView candidate={proposals.trailer} /> : null,
    },
  ];
  return (
    <div className={styles.compare}>
      <div className={`${styles.compareRow} ${styles.compareHead}`}>
        <span />
        <span>Atual</span>
        <span>Proposta</span>
      </div>
      {rows.map((row) => (
        <div className={styles.compareRow} key={row.label}>
          <b>{row.label}</b>
          <div>{row.current}</div>
          <div className={row.proposed ? undefined : styles.muted}>{row.proposed || "—"}</div>
        </div>
      ))}
    </div>
  );
}

function DecisionCard({
  title,
  game,
  decision,
  extra,
}: {
  title: string;
  game: RawGame;
  decision: Decision;
  extra?: React.ReactNode;
}) {
  const reviewer = decision.reviewer;
  return (
    <section className={styles.card}>
      <div className={styles.cardHead}>
        <h2>{title}</h2>
        <span className={`${styles.badge} ${decisionTone(decision.status)}`}>
          {decisionLabels[decision.status] || decision.status}
        </span>
      </div>
      {extra}
      <p className={`${styles.small} ${styles.muted}`}>
        {[reviewer?.name, reviewer?.model, reviewer?.effort && `effort ${reviewer.effort}`]
          .filter(Boolean)
          .join(" · ") || "Revisor não informado"}
        {decision.visualInspected ? " · inspeção visual registrada" : " · sem inspeção visual"}
      </p>
      {decision.note && <p className={styles.note}>{decision.note}</p>}
      <Comparison game={game} decision={decision} />
      <Evidence decision={decision} />
      {(reviewer?.executionId || decision.file) && (
        <p className={`${styles.small} ${styles.muted}`}>
          {reviewer?.executionId ? `Execução ${reviewer.executionId}` : null}
          {decision.file ? <> · <code>{decision.file}</code></> : null}
        </p>
      )}
    </section>
  );
}

function Application({ entries }: { entries: LlmApplication[] }) {
  if (!entries.length) return null;
  return (
    <details className={`${styles.card} ${styles.details}`}>
      <summary>Aplicações pelo worker ({entries.length})</summary>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Decisão</th>
            <th>Resultado</th>
            <th>Problemas</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => (
            <tr key={index}>
              <td>{formatDate(entry.at)}</td>
              <td>{decisionLabels[entry.status || ""] || entry.status}</td>
              <td>
                {[
                  entry.coverChanged && "capa",
                  entry.galleryAdded && `+${entry.galleryAdded} imagens`,
                  entry.galleryReplaced && "galeria substituída",
                  entry.trailerChanged && "trailer",
                ]
                  .filter(Boolean)
                  .join(", ") || "nenhuma mudança"}
              </td>
              <td>{entry.issues?.join(" · ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export async function StudioGame({ id, filters }: { id: string; filters: Filters }) {
  const studio = await readStudio();
  const game = studio.byId.get(id);
  const row = studio.rows.find((item) => item.id === id);
  if (!game || !row) notFound();
  const pilots = await readPilots();
  const history = studio.decisions.byGame.get(id) || [];
  const latest = history.at(-1);
  const scoped = filterRows(studio.rows, filters);
  const position = scoped.findIndex((item) => item.id === id);
  const previous = position > 0 ? scoped[position - 1] : null;
  const next = position >= 0 ? scoped[position + 1] : null;
  const listHref = filterHref({
    ...filters,
    page: position >= 0 ? Math.floor(position / PAGE_SIZE) + 1 : 1,
  });
  const p = game.provenance || {};
  const trailerId = youtubeId(game.trailer_url);
  const gaps = row.gaps.filter((gap) => !minorGaps.has(gap));
  const galleryByUrl = new Map((p.gallery || []).map((entry) => [entry.localUrl, entry]));
  const screenshots = [...new Set(game.screenshot_urls || [])].filter((url) =>
    url.startsWith(`/api/local-catalog/${id}/screenshots/`),
  );
  const pilotEntries = pilots.filter(
    (pilot) => pilot.decisions.has(id) || pilot.synopses.has(id),
  );
  return (
    <StudioShell section="game" updatedAt={studio.snapshot.stats.updatedAt}>
      <nav className={styles.pagination} aria-label="Navegação entre fichas">
        <Link href={listHref}>← Voltar à lista</Link>
        <div>
          {position >= 0 && (
            <span className={styles.small}>
              {formatNumber(position + 1)} de {formatNumber(scoped.length)}
            </span>
          )}
          {previous && (
            <Link className={styles.button} href={gameHref(previous.id, filters)} title={previous.title}>
              ← Anterior
            </Link>
          )}
          {next && (
            <Link className={styles.button} href={gameHref(next.id, filters)} title={next.title}>
              Próxima →
            </Link>
          )}
        </div>
      </nav>

      <header className={styles.gameHeader}>
        {game.image_url ? (
           
          <img
            className={styles.cover}
            src={`/api/local-catalog/${id}/cover?v=${row.revision}`}
            alt={`Capa de ${row.title}`}
          />
        ) : (
          <div className={styles.coverEmpty}>Sem capa</div>
        )}
        <div className={styles.compare}>
          <h1>{row.title}</h1>
          <div className={styles.chips}>
            <ReadinessBadge value={row.readiness} />
            <span className={styles.badge}>job {row.job || "—"}</span>
            <span className={styles.badge}>
              {row.mediaVersion ? `Refino V${row.mediaVersion}` : "Sem refino"}
            </span>
            <DecisionBadge state={row.llm} />
          </div>
          <dl className={styles.facts}>
            <dt>Prioridade</dt>
            <dd>#{row.index + 1}</dd>
            <dt>Identidade</dt>
            <dd>
              {p.wikidata ? <External url={p.wikidata}>{row.qid}</External> : row.qid || "—"} ·{" "}
              <code>{id}</code> · revisão {row.revision}
            </dd>
            <dt>Plataformas</dt>
            <dd>{game.platforms?.join(", ") || "—"}</dd>
            <dt>Gêneros</dt>
            <dd>{game.genres?.join(", ") || "—"}</dd>
            <dt>Ano</dt>
            <dd>{game.release_year ?? "—"}</dd>
            {Boolean(game.developers?.length) && (
              <>
                <dt>Desenvolvimento</dt>
                <dd>{game.developers!.join(", ")}</dd>
              </>
            )}
          </dl>
          <div className={styles.chips} aria-label="Lacunas">
            {gaps.length ? (
              gaps.map((gap) => (
                <Link
                  key={gap}
                  className={`${styles.badge} ${styles.warn}`}
                  href={filterHref({ gap })}
                >
                  {gapLabels[gap] || gap}
                </Link>
              ))
            ) : (
              <span className={`${styles.badge} ${styles.good}`}>Sem lacunas</span>
            )}
          </div>
        </div>
      </header>

      <div className={styles.columns}>
        <div className={styles.compare}>
          <section className={styles.card}>
            <div className={styles.cardHead}>
              <h2>Sinopse</h2>
              <span>{languageNames[row.language]}</span>
            </div>
            {game.description?.trim() ? (
              <p className={styles.synopsis}>{game.description}</p>
            ) : (
              <p className={styles.muted}>Sem sinopse.</p>
            )}
            <p className={`${styles.small} ${styles.muted}`}>
              {p.synopsis?.method || "Método não registrado"} · fonte{" "}
              <External url={p.synopsis?.source} />
              {p.synopsis?.license ? ` · ${p.synopsis.license}` : " · licença não registrada"}
            </p>
            {pilotEntries
              .filter((pilot) => pilot.synopses.has(id))
              .map((pilot) => {
                const synopsis = pilot.synopses.get(id)!;
                return (
                  <div key={pilot.label} className={styles.compare}>
                    <span className={`${styles.badge} ${styles.info}`}>
                      Reescrita pt-BR · {pilot.label}
                    </span>
                    <p className={styles.synopsis}>{synopsis.text}</p>
                    {synopsis.note && <p className={`${styles.small} ${styles.muted}`}>{synopsis.note}</p>}
                  </div>
                );
              })}
          </section>

          <section className={styles.card}>
            <h2>Capa e trailer</h2>
            <dl className={styles.facts}>
              <dt>Capa</dt>
              <dd>
                {game.image_url ? (
                  <>
                    {p.cover?.kind || "—"} · <External url={p.cover?.source} /> ·{" "}
                    {p.cover?.width ? `${p.cover.width}×${p.cover.height}` : "dimensões desconhecidas"}
                  </>
                ) : (
                  "Sem capa"
                )}
              </dd>
              <dt>Direitos</dt>
              <dd>
                {p.cover?.license || "licença não registrada"}
                {p.cover?.review ? ` · ${p.cover.review}` : ""}
              </dd>
              <dt>Trailer</dt>
              <dd>
                {game.trailer_url ? (
                  <>
                    <External url={game.trailer_url}>{p.trailer?.title || game.trailer_url}</External>
                    {p.trailer?.channel ? ` · ${p.trailer.channel}` : ""}
                    {p.trailer?.kind ? ` · ${p.trailer.kind}` : ""}
                    {p.trailer?.playbackTested ? " · reprodução testada" : " · reprodução não testada"}
                  </>
                ) : (
                  "Sem trailer"
                )}
              </dd>
            </dl>
            {trailerId && (
              <details className={styles.details}>
                <summary>Assistir aqui</summary>
                <iframe
                  className={styles.video}
                  src={`https://www.youtube-nocookie.com/embed/${trailerId}`}
                  title={`Trailer de ${row.title}`}
                  loading="lazy"
                  allow="encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              </details>
            )}
          </section>
        </div>

        <div className={styles.compare}>
          {latest ? (
            <DecisionCard
              title="Refino LLM — última decisão"
              game={game}
              decision={latest}
              extra={
                <div className={styles.chips}>
                  {row.llm?.applied && (
                    <span className={`${styles.badge} ${styles.good}`}>Aplicada ao catálogo</span>
                  )}
                  {row.llm?.stale && (
                    <span className={`${styles.badge} ${styles.bad}`}>Obsoleta: ficha mudou depois</span>
                  )}
                  {row.llm?.applicationIssues.map((issue, index) => (
                    <span key={index} className={`${styles.badge} ${styles.bad}`}>
                      {issue}
                    </span>
                  ))}
                </div>
              }
            />
          ) : (
            <section className={styles.card}>
              <h2>Refino LLM</h2>
              <p className={styles.muted}>Nenhuma decisão registrada para esta ficha.</p>
            </section>
          )}
          {pilotEntries
            .filter((pilot) => pilot.decisions.has(id))
            .map((pilot) => (
              <DecisionCard
                key={pilot.label}
                title={`Piloto · ${pilot.label}`}
                game={game}
                decision={pilot.decisions.get(id)!}
              />
            ))}
          {history.length > 1 && (
            <details className={`${styles.card} ${styles.details}`}>
              <summary>Decisões anteriores ({history.length - 1})</summary>
              <ul className={styles.evidence}>
                {history
                  .slice(0, -1)
                  .reverse()
                  .map((decision, index) => (
                    <li key={index}>
                      <span>
                        <span className={`${styles.badge} ${decisionTone(decision.status)}`}>
                          {decisionLabels[decision.status] || decision.status}
                        </span>{" "}
                        {decision.reviewer?.model} · <code>{decision.file}</code>
                      </span>
                      <span className={styles.muted}>{decision.note}</span>
                    </li>
                  ))}
              </ul>
            </details>
          )}
          <Application entries={p.llmRefinementHistory || []} />
        </div>
      </div>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2>Galeria</h2>
          <span>{screenshots.length}/5</span>
        </div>
        {screenshots.length ? (
          <div className={styles.gallery}>
            {screenshots.map((url) => {
              const entry = galleryByUrl.get(url);
              return (
                <figure className={styles.shot} key={url}>
                  <a href={url} target="_blank" rel="noreferrer">
                    { }
                    <img src={url} alt="" loading="lazy" decoding="async" />
                  </a>
                  <span>
                    {entry?.kind || "Origem não registrada"}
                    {entry?.platform ? ` · ${entry.platform}` : ""}
                    {entry?.width ? ` · ${entry.width}×${entry.height}` : ""}
                  </span>
                  {entry?.source && (
                    <span>
                      Crédito: <External url={entry.source} />
                      {entry.license ? ` · ${entry.license}` : ""}
                    </span>
                  )}
                </figure>
              );
            })}
          </div>
        ) : (
          <p className={styles.muted}>Sem screenshots locais.</p>
        )}
      </section>

      {Boolean(game.issues?.length) && (
        <details className={`${styles.card} ${styles.details}`}>
          <summary>Ocorrências do coletor ({game.issues!.length})</summary>
          <ul className={styles.issues}>
            {game.issues!.map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
        </details>
      )}
    </StudioShell>
  );
}
