import { createHash } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "./studio.module.css";
import { readPilots, readStudio } from "./studio-data";
import { GameCover } from "@/components/game-cover";
import {
  compressionLabel,
  contactSheetUrl,
  coverShape,
  coverShapeLabels,
  decisionLabels,
  editionList,
  displaySynopsis,
  filterHref,
  filterRows,
  gapLabels,
  hostOf,
  minorGaps,
  originalLanguage,
  portableSource,
  storedCover,
  SYNOPSIS_LANGUAGES,
  synopsisEntry,
  type Candidate,
  type Decision,
  type LlmApplication,
  type RawGame,
  type StudioFilters as Filters,
  type SynopsisLanguageCode,
} from "./studio-model";
import { SynopsisActions } from "./studio-synopsis-actions";
import type { PilotOutput } from "./studio-data";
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

const languageTitles: Record<SynopsisLanguageCode, string> = {
  "pt-BR": "Português (Brasil)",
  en: "English",
};
const statusLabels: Record<string, [string, string]> = {
  approved: ["Aprovada", styles.good],
  draft: ["Rascunho", styles.warn],
  rejected: ["Rejeitada", styles.bad],
};
const approvers: Record<string, string> = {
  collector: "política do coletor (sem revisão humana)",
  "catalog-pilot-review": "revisão adversarial do piloto de 08/09",
  studio: "Estúdio",
  cli: "linha de comando",
};
const flagLabels: Record<string, string> = {
  high_overlap: "Sobreposição alta com a fonte",
  length_out_of_range: "Tamanho fora de 40–140 palavras",
  language_mismatch: "Idioma não confere",
  low_confidence: "Modelo com baixa confiança",
};
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Both languages side by side, with provenance and the review actions for generated texts. */
function Synopses({ game, pilots }: { game: RawGame; pilots: PilotOutput[] }) {
  const shown = displaySynopsis(game);
  const original = originalLanguage(game);
  const pilotRewrites = pilots.filter((pilot) => pilot.synopses.has(game.id));
  return (
    <section className={styles.card} aria-labelledby="synopses-title">
      <div className={styles.cardHead}>
        <h2 id="synopses-title">Sinopses</h2>
        <span>
          App exibe:{" "}
          {shown.language
            ? `${languageTitles[shown.language]}${shown.reason === "approved_pt_br" ? " (pt-BR aprovada)" : " (original)"}`
            : shown.reason === "legacy"
              ? "descrição sem idioma registrado"
              : "nenhuma"}
        </span>
      </div>
      {shown.reason === "legacy" ? (
        <p className={styles.synopsis}>{game.description?.trim() || "Sem sinopse."}</p>
      ) : (
        <div className={styles.bilingual}>
          {SYNOPSIS_LANGUAGES.map((language) => {
            const entry = synopsisEntry(game, language);
            const isOriginal = language === original;
            const isShown = shown.language === language;
            const reference = original ? synopsisEntry(game, original) : null;
            const referenceChanged =
              !isOriginal &&
              Boolean(entry?.basedOn?.textSha256) &&
              entry?.basedOn?.textSha256 !== sha256(reference?.text || "");
            const [label, tone] = statusLabels[entry?.status || ""] || ["—", ""];
            return (
              <article
                key={language}
                className={`${styles.language} ${isShown ? styles.languageShown : ""}`}
                lang={language}
                aria-label={languageTitles[language]}
              >
                <div className={styles.cardHead}>
                  <h3>{languageTitles[language]}</h3>
                  <span className={styles.chips}>
                    {isShown && <span className={`${styles.badge} ${styles.info}`}>Exibida no app</span>}
                    {entry && (
                      <span className={`${styles.badge} ${tone}`}>
                        {isOriginal && entry.status !== "rejected" ? "Original" : label}
                      </span>
                    )}
                  </span>
                </div>
                {entry?.text ? (
                  <p className={styles.synopsis}>{entry.text}</p>
                ) : (
                  <p className={styles.muted} lang="pt-BR">
                    Sem texto neste idioma.
                    {original
                      ? " Gere um rascunho com synopsis-i18n.mjs generate."
                      : ""}
                  </p>
                )}
                {entry && (
                  <dl className={styles.provenance} lang="pt-BR">
                    <dt>Tipo</dt>
                    <dd>
                      {entry.kind === "original_rewrite" ? "Reescrita original" : "Extrato literal da fonte"}
                      {entry.edited ? " · editada no Estúdio" : ""}
                    </dd>
                    <dt>Fonte</dt>
                    <dd>
                      <External url={entry.source?.url} />
                      {entry.source?.license ? ` · ${entry.source.license}` : " · licença não registrada"}
                      {entry.source?.attribution ? ` · ${entry.source.attribution}` : ""}
                    </dd>
                    {entry.source?.method && (
                      <>
                        <dt>Método</dt>
                        <dd>{entry.source.method}</dd>
                      </>
                    )}
                    {entry.basedOn && (
                      <>
                        <dt>Base</dt>
                        <dd>
                          texto em {entry.basedOn.language}
                          {referenceChanged ? " · a referência mudou depois" : " · referência atual"}
                        </dd>
                      </>
                    )}
                    {entry.llm && (
                      <>
                        <dt>Modelo</dt>
                        <dd>
                          {[entry.llm.provider, entry.llm.model, entry.llm.effort && `effort ${entry.llm.effort}`]
                            .filter(Boolean)
                            .join(" · ")}
                          {entry.llm.runId ? (
                            <>
                              {" "}
                              · <code>{entry.llm.runId}</code>
                            </>
                          ) : null}
                          {entry.llm.generatedAt ? ` · ${formatDate(entry.llm.generatedAt)}` : ""}
                        </dd>
                        {entry.llm.confidence && (
                          <>
                            <dt>Confiança</dt>
                            <dd>
                              {entry.llm.confidence}
                              {typeof entry.llm.words === "number" ? ` · ${entry.llm.words} palavras` : ""}
                              {typeof entry.llm.trigramOverlap === "number"
                                ? ` · sobreposição com a fonte ${Math.round(entry.llm.trigramOverlap * 100)}%`
                                : ""}
                            </dd>
                          </>
                        )}
                        {entry.llm.notes && (
                          <>
                            <dt>Notas</dt>
                            <dd>{entry.llm.notes}</dd>
                          </>
                        )}
                      </>
                    )}
                    {entry.detection && (
                      <>
                        <dt>Idioma</dt>
                        <dd>
                          heurística ({entry.detection.result})
                          {entry.detection.confidence === "low" ? " · baixa confiança, conferir" : ""}
                        </dd>
                      </>
                    )}
                    <dt>Revisão</dt>
                    <dd>
                      {entry.status === "approved"
                        ? `aprovada por ${approvers[entry.approvedBy || ""] || entry.approvedBy || "—"}`
                        : label.toLowerCase()}
                      {entry.review?.at ? ` · ${formatDate(entry.review.at)}` : ""}
                      {entry.review?.note ? ` · “${entry.review.note}”` : ""}
                    </dd>
                  </dl>
                )}
                {Boolean(entry?.llm?.flags?.length) && (
                  <div className={styles.chips} lang="pt-BR">
                    {entry!.llm!.flags!.map((flag) => (
                      <span key={flag} className={`${styles.badge} ${styles.warn}`}>
                        {flagLabels[flag] || flag}
                      </span>
                    ))}
                  </div>
                )}
                {entry && !isOriginal && entry.kind === "original_rewrite" && (
                  <SynopsisActions
                    gameId={game.id}
                    language={language}
                    status={entry.status || "draft"}
                    text={entry.text || ""}
                    updatedAt={entry.updatedAt || ""}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
      {pilotRewrites.length > 0 && (
        <details className={styles.details}>
          <summary>Reescritas do piloto ({pilotRewrites.length}) · referência, fora do catálogo</summary>
          {pilotRewrites.map((pilot) => {
            const synopsis = pilot.synopses.get(game.id)!;
            return (
              <div key={pilot.label} className={styles.compare}>
                <span className={`${styles.badge} ${styles.info}`}>Reescrita pt-BR · {pilot.label}</span>
                <p className={styles.synopsis}>{synopsis.text}</p>
              </div>
            );
          })}
        </details>
      )}
    </section>
  );
}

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
  const editions = editionList(game);
  const shape = coverShape(game);
  const gallery = p.gallery || [];
  const stored = storedCover(game);
  const galleryFiles = Object.values(p.galleryFiles || {});
  // Local review sidecars are cited by path; only web sources become links.
  const trailerSource = [p.trailer?.discoverySource, p.trailer?.source].find((source) => /^https:\/\//.test(source || ""));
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
          // Rendered by the app's own component, in the app's 3:4 card frame.
          <GameCover
            className={`${styles.cover} ${styles.coverFrame}`}
            src={row.coverSrc}
            alt={`Capa de ${row.title}`}
            loading="eager"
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
            {editions.length >= 2 && (
              <>
                <dt>Edições</dt>
                <dd>{editions.map((edition) => edition.title).join(" · ")}</dd>
              </>
            )}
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

      <Synopses game={game} pilots={pilotEntries} />

      <div className={styles.columns}>
        <div className={styles.compare}>
          <section className={styles.card}>
            <h2>Capa e trailer</h2>
            <dl className={styles.facts}>
              <dt>Capa</dt>
              <dd>
                {game.image_url ? (
                  <>
                    {p.cover?.kind || "—"} · <External url={p.cover?.source} /> ·{" "}
                    {p.cover?.width ? `origem ${p.cover.width}×${p.cover.height}` : "dimensões desconhecidas"}
                    {stored.width ? ` · guardada ${stored.width}×${stored.height}` : ""}
                    {stored.bytes ? ` · ${formatNumber(Math.round(stored.bytes / 1024))} KB` : ""}
                  </>
                ) : (
                  "Sem capa"
                )}
              </dd>
              <dt>Orientação</dt>
              <dd>
                <Link href={filterHref({ cover: shape === "missing" || shape === "unknown" ? "without-vertical" : shape })}>
                  {coverShapeLabels[shape]}
                </Link>
                {editions.length >= 2
                  ? " · o app mostra o pacote de edições"
                  : shape === "horizontal" || shape === "square"
                    ? " · o app mostra a arte inteira sobre uma cópia desfocada"
                    : ""}
              </dd>
              <dt>Direitos</dt>
              <dd>
                {p.cover?.license || "licença não registrada"}
                {p.cover?.review ? ` · ${p.cover.review}` : ""}
              </dd>
              <dt>Compressão</dt>
              <dd>
                {game.image_url ? compressionLabel(stored.compression) : "—"}
                {gallery.length
                  ? ` · galeria: ${galleryFiles.length} de ${gallery.length} imagens medidas${
                      galleryFiles.length
                        ? `, ${galleryFiles.filter((file) => file.compression?.status === "oversize").length} acima de 1280 px`
                        : ""
                    }`
                  : ""}
              </dd>
              <dt>Trailer</dt>
              <dd>
                {game.trailer_url ? (
                  <>
                    <External url={game.trailer_url}>{p.trailer?.title || game.trailer_url}</External>
                    {p.trailer?.channel ? ` · ${p.trailer.channel}` : ""}
                    {p.trailer?.kind ? ` · ${p.trailer.kind}` : ""}
                    {p.trailer?.reviewedBy ? ` · proposto por ${p.trailer.reviewedBy}` : ""}
                    {p.trailer?.score ? ` · nota do validador ${p.trailer.score}` : ""}
                    {p.trailer?.oembedVia ? ` · título conferido via ${p.trailer.oembedVia}` : ""}
                    {p.trailer?.playbackTested ? " · reprodução testada" : " · reprodução não testada"}
                    {trailerSource ? (
                      <>
                        {" · achado em "}
                        <External url={trailerSource} />
                      </>
                    ) : null}
                  </>
                ) : (
                  "Sem trailer"
                )}
              </dd>
            </dl>
            {editions.length >= 2 && (
              <div className={styles.editions} aria-label="Edições desta ficha">
                {editions.map((edition) => {
                  const source = (p.editions || []).find((entry) => entry.sha256 === edition.hash);
                  return (
                    <figure key={edition.hash}>
                      <img src={edition.cover} alt={`Capa de ${edition.title}`} loading="lazy" decoding="async" />
                      <figcaption>
                        <strong>{edition.title}</strong>
                        <span>
                          {source?.kind || "origem não registrada"}
                          {source?.width ? ` · ${source.width}×${source.height}` : ""}
                        </span>
                        {source?.source ? <External url={source.source} /> : null}
                      </figcaption>
                    </figure>
                  );
                })}
                {Boolean(p.editionsMissing?.length) && (
                  <p className={`${styles.small} ${styles.muted}`}>
                    Sem capa encontrada: {p.editionsMissing!.join(", ")}.
                  </p>
                )}
              </div>
            )}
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
