"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { normalizeSearch, safeSource, statusLabels, youtubeId } from "./types";
import type { CollectionStats, LibraryStatus, LocalGame } from "./types";
import { useLocalLibrary } from "./use-local-library";
import styles from "./catalog-mvp.module.css";

type View = "catalog" | "library" | "club" | "game";
const gameHref = (id: string) => `/jogos/${id}`;

function Cover({ game, eager = false }: { game: LocalGame; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [landscape, setLandscape] = useState(
    Boolean(
      game.provenance.cover &&
        game.provenance.cover.width > game.provenance.cover.height,
    ),
  );
  const src = game.image_url;
  return (
    <div className={styles.cover}>
      {src && !failed ? (
        <>
          {landscape && (
            <img
              src={src}
              alt=""
              aria-hidden="true"
              className={styles.coverBackdrop}
              loading={eager ? "eager" : "lazy"}
            />
          )}
          <img
            src={src}
            alt={`Capa de ${game.title}`}
            className={landscape ? styles.landscape : styles.portrait}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            onLoad={(event) =>
              setLandscape(
                event.currentTarget.naturalWidth >
                  event.currentTarget.naturalHeight,
              )
            }
            onError={() => setFailed(true)}
          />
        </>
      ) : (
        <span className={styles.coverMissing}>
          <span>{game.title}</span>
          <small>Capa ainda indisponível</small>
        </span>
      )}
    </div>
  );
}

function SourceLink({ url, label }: { url?: string; label: string }) {
  const href = safeSource(url);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {label} ↗
    </a>
  ) : (
    <span>{label}</span>
  );
}

function GameDetails({
  game,
  state,
  announce,
  compact = false,
}: {
  game: LocalGame;
  state: ReturnType<typeof useLocalLibrary>;
  announce: (message: string) => void;
  compact?: boolean;
}) {
  const [play, setPlay] = useState(false);
  const video = youtubeId(game.trailer_url);
  const status = state.library[game.id];
  const disabled = !state.hydrated || Boolean(state.error);
  const synopsis = game.description?.trim();
  return (
    <article className={styles.detail}>
      <div className={styles.detailPoster}>
        <Cover game={game} eager />
      </div>
      <div className={styles.detailBody}>
        <div className={styles.eyebrow}>
          {compact ? "Escolha atual do clube" : "Ficha do jogo"}
        </div>
        {compact ? (
          <h2>
            <Link href={gameHref(game.id)} prefetch={false}>
              {game.title}
            </Link>
          </h2>
        ) : (
          <h1>{game.title}</h1>
        )}
        {game.release_year && (
          <p className={styles.year}>{game.release_year}</p>
        )}
        <p className={styles.synopsis}>
          {synopsis || "A sinopse ainda não foi coletada."}
        </p>
        <dl className={styles.metadata}>
          <div>
            <dt>Plataformas</dt>
            <dd>
              {game.platforms?.length
                ? game.platforms.join(" · ")
                : "Ainda não informadas"}
            </dd>
          </div>
          {game.genres?.length > 0 && (
            <div>
              <dt>Gêneros</dt>
              <dd>{game.genres.join(" · ")}</dd>
            </div>
          )}
        </dl>
        {!compact && (
          <>
            <section
              className={styles.mediaSection}
              aria-label={video ? "Trailer" : "Imagem do jogo"}
            >
              <h2>{video ? "Trailer" : "Imagem do jogo"}</h2>
              <div className={styles.video}>
                {video && play ? (
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1`}
                    title={`Trailer de ${game.title}`}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : (
                  <>
                    {game.image_url && (
                      <img
                        src={game.image_url}
                        alt={video ? "" : `Arte de ${game.title}`}
                        loading="lazy"
                      />
                    )}
                    {video ? (
                      <button
                        type="button"
                        className={styles.play}
                        onClick={() => setPlay(true)}
                      >
                        ▶ Assistir ao trailer
                      </button>
                    ) : (
                      <span className={styles.videoLabel}>
                        Trailer ainda não disponível
                      </span>
                    )}
                  </>
                )}
              </div>
              {video && (
                <a
                  className={styles.secondaryLink}
                  href={`https://www.youtube.com/watch?v=${video}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir no YouTube ↗
                </a>
              )}
            </section>
            {Boolean(game.screenshot_urls?.length) && (
              <section className={styles.mediaSection} aria-label="Galeria">
                <h2>Galeria</h2>
                <div className={styles.gallery}>
                  {game.screenshot_urls.map((url, index) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Ampliar imagem ${index + 1} de ${game.title} em nova aba`}
                    >
                      <img
                        src={url}
                        alt={`Imagem ${index + 1} de ${game.title}`}
                        loading="lazy"
                        decoding="async"
                        width={1280}
                        height={960}
                      />
                    </a>
                  ))}
                </div>
              </section>
            )}
            <details className={styles.sources}>
              <summary>Fontes e lançamentos</summary>
              {Boolean(game.releases?.length) && (
                <ul className={styles.releaseList}>
                  {game.releases!.map((release, index) => (
                    <li key={index}>
                      <strong>{release.display}</strong>
                      <span>
                        {[release.event, release.platform, release.region]
                          .filter(Boolean)
                          .join(" · ") || "Contexto não informado pela fonte"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <ul>
                {game.provenance.wikidata && (
                  <li>
                    <SourceLink
                      url={
                        game.provenance.wikidata.startsWith("Q")
                          ? `https://www.wikidata.org/wiki/${game.provenance.wikidata}`
                          : game.provenance.wikidata
                      }
                      label="Metadados no Wikidata"
                    />
                  </li>
                )}
                {game.provenance.cover && (
                  <li>
                    <SourceLink
                      url={game.provenance.cover.source}
                      label="Origem da capa"
                    />
                  </li>
                )}
                {game.provenance.synopsis && (
                  <li>
                    <SourceLink
                      url={game.provenance.synopsis.source}
                      label="Origem da sinopse"
                    />
                  </li>
                )}
              </ul>
              {game.provenance.metadataCheckedAt && (
                <p>
                  Metadados consultados em{" "}
                  {new Date(
                    game.provenance.metadataCheckedAt,
                  ).toLocaleDateString("pt-BR")}
                  .
                </p>
              )}
              {game.issues?.length > 0 && (
                <div className={styles.pending}>
                  <strong>Pendências desta ficha</strong>
                  <ul>
                    {game.issues.map((issue, index) => (
                      <li key={index}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
            </details>
          </>
        )}
      </div>
      <aside className={styles.actions} aria-label="Sua relação com este jogo">
        <h2>Sua biblioteca</h2>
        {status ? (
          <>
            <label htmlFor={`status-${game.id}`}>Seu progresso</label>
            <select
              id={`status-${game.id}`}
              value={status}
              disabled={disabled}
              onChange={(event) => {
                if (
                  state.updateLibrary(
                    game.id,
                    event.target.value as LibraryStatus,
                  )
                )
                  announce(`Progresso de ${game.title} atualizado.`);
              }}
            >
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={styles.quietButton}
              disabled={disabled}
              onClick={() => {
                if (state.updateLibrary(game.id, null))
                  announce(`${game.title} removido da sua biblioteca.`);
              }}
            >
              Remover da biblioteca
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.primaryButton}
            disabled={disabled}
            onClick={() => {
              if (state.updateLibrary(game.id, "want"))
                announce(`${game.title} adicionado à sua biblioteca.`);
            }}
          >
            + Quero jogar
          </button>
        )}
        <div className={styles.clubAction}>
          <h2>Clube do Jogo</h2>
          {state.clubGame === game.id ? (
            <>
              <p>Jogo escolhido para este teste.</p>
              <Link href="/c/clube-do-jogo/jogo-do-mes" prefetch={false}>
                Ver no clube →
              </Link>
            </>
          ) : (
            <button
              type="button"
              className={styles.outlineButton}
              disabled={disabled}
              onClick={() => {
                if (state.updateClub(game.id))
                  announce(`${game.title} escolhido para o clube local.`);
              }}
            >
              Escolher para o clube
            </button>
          )}
        </div>
        <p className={styles.localNotice}>
          Salvo somente neste navegador. Biblioteca pessoal e escolha do clube
          são independentes.
        </p>
      </aside>
    </article>
  );
}

export function CatalogMvp({ view, gameId }: { view: View; gameId?: string }) {
  const state = useLocalLibrary();
  const [games, setGames] = useState<LocalGame[]>([]);
  const [stats, setStats] = useState<CollectionStats | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Each request is identified by its inputs; loading/error are derived from the last settled one,
  // so starting a new request needs no synchronous state reset inside the effect.
  const requestKey = `${view}:${gameId ?? ""}:${attempt}`;
  const [settled, setSettled] = useState<{ key: string; error: string } | null>(null);
    const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [visible, setVisible] = useState(24);
  const [announcement, announce] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let cancelled = false;
    let failure = "";
    const endpoint =
      view === "game"
        ? `/api/local-catalog/${encodeURIComponent(gameId || "")}`
        : "/api/local-catalog";
    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(
            response.status === 404
              ? "Este jogo não está no catálogo local."
              : "O catálogo local não respondeu.",
          );
        const data = await response.json();
        if (view === "game") setGames([data]);
        else {
          if (!Array.isArray(data.games))
            throw new Error("A resposta do catálogo está incompleta.");
          setGames(data.games);
          setStats(data.stats);
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          failure =
            reason instanceof Error
              ? reason.message
              : "Não foi possível abrir o catálogo.";
        else if (!cancelled)
          failure = "A consulta demorou mais que o esperado. Tente novamente.";
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!cancelled) setSettled({ key: requestKey, error: failure });
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [view, gameId, requestKey]);
  const loading = settled?.key !== requestKey;
  const error = loading ? "" : (settled?.error ?? "");

  const platforms = useMemo(
    () =>
      [...new Set(games.flatMap((game) => game.platforms || []))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [games],
  );
  const filtered = useMemo(
    () =>
      games.filter((game) => {
        if (view === "library" && !state.library[game.id]) return false;
        if (statusFilter && state.library[game.id] !== statusFilter)
          return false;
        return (
          (!query ||
            normalizeSearch(
              [game.title, ...(game.aliases || [])].join(" "),
            ).includes(normalizeSearch(query))) &&
          (!platform || game.platforms?.includes(platform))
        );
      }),
    [games, view, state.library, statusFilter, query, platform],
  );
  const current = games.find((game) => game.id === state.clubGame);
  const selected = view === "game" ? games[0] : current;
  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setVisible(24);
  };

  return (
    <div className={styles.root}>
      <a className={styles.skipLink} href="#catalog-content">
        Pular para o conteúdo
      </a>
      <header className={styles.header}>
        <Link className={styles.brand} href="/jogos" prefetch={false}>
          Clube do Jogo<span>CATÁLOGO LOCAL · V0</span>
        </Link>
        <nav aria-label="Navegação principal">
          <Link href="/mvp/review" prefetch={false}>
            Refino LLM
          </Link>
          <Link
            href="/jogos"
            prefetch={false}
            aria-current={
              view === "catalog" || view === "game" ? "page" : undefined
            }
          >
            Explorar
          </Link>
          <Link
            href="/seus-jogos"
            prefetch={false}
            aria-current={view === "library" ? "page" : undefined}
          >
            Sua biblioteca
          </Link>
          <Link
            href="/c/clube-do-jogo/jogo-do-mes"
            prefetch={false}
            aria-current={view === "club" ? "page" : undefined}
          >
            Seu clube
          </Link>
        </nav>
      </header>
      <main id="catalog-content" className={styles.main}>
        {state.error && (
          <p role="alert" className={styles.error}>
            {state.error}
          </p>
        )}
        <div className={styles.announcement} role="status">
          {announcement}
        </div>
        {view === "game" && (
          <Link className={styles.back} href="/jogos" prefetch={false}>
            ← Explorar jogos
          </Link>
        )}
        {view !== "game" && (
          <div className={styles.heading}>
            <div>
              <div className={styles.eyebrow}>
                {view === "club"
                  ? "Clube do Jogo"
                  : "Seu próximo jogo começa aqui"}
              </div>
              <h1>
                {view === "catalog"
                  ? "Explore o catálogo"
                  : view === "library"
                    ? "Sua biblioteca"
                    : "Jogo do clube"}
              </h1>
              {view === "library" && (
                <p>Seus jogos, independentemente de qualquer clube.</p>
              )}
              {view === "club" && (
                <p>
                  Escolha local para experimentar o catálogo. Sem votação ou
                  sincronização entre membros nesta v0.
                </p>
              )}
            </div>
            {stats && view === "catalog" && (
              <span className={styles.total}>
                {stats.total}
                <small>jogos no catálogo</small>
              </span>
            )}
          </div>
        )}
        {loading || (view !== "catalog" && !state.hydrated) ? (
          <div className={styles.loading} role="status">
            Carregando {view === "game" ? "jogo" : "catálogo"}…
          </div>
        ) : error ? (
          <div className={styles.empty} role="alert">
            <h2>Não foi possível abrir</h2>
            <p>{error}</p>
            <button
              type="button"
              className={styles.outlineButton}
              onClick={() => setAttempt((value) => value + 1)}
            >
              Tentar novamente
            </button>
          </div>
        ) : view === "game" || view === "club" ? (
          <>
            {selected ? (
              <GameDetails
                key={selected.id}
                game={selected}
                state={state}
                announce={announce}
                compact={view === "club"}
              />
            ) : (
              <div className={styles.empty}>
                <h2>
                  {view === "club"
                    ? "Qual será o próximo jogo?"
                    : "Jogo não encontrado"}
                </h2>
                <p>
                  {view === "club"
                    ? "Abra uma ficha no catálogo e escolha um jogo para o clube."
                    : "Esta ficha não está disponível no catálogo local."}
                </p>
                <Link
                  href="/jogos"
                  className={styles.primaryButton}
                  prefetch={false}
                >
                  Explorar jogos
                </Link>
              </div>
            )}
            {view === "club" && selected && (
              <button
                type="button"
                className={styles.quietButton}
                disabled={!state.hydrated || Boolean(state.error)}
                onClick={() => {
                  if (state.updateClub(null))
                    announce("A escolha do clube foi removida.");
                }}
              >
                Remover escolha do clube
              </button>
            )}
          </>
        ) : (
          <>
            <div className={styles.filters}>
              <label className={styles.search}>
                Buscar jogo
                <input
                  type="search"
                  placeholder="Nome do jogo…"
                  value={query}
                  onChange={(event) =>
                    updateFilter(setQuery, event.target.value)
                  }
                />
              </label>
              <label>
                Plataforma
                <select
                  value={platform}
                  onChange={(event) =>
                    updateFilter(setPlatform, event.target.value)
                  }
                >
                  <option value="">Todas as plataformas</option>
                  {platforms.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              {view === "library" && (
                <label>
                  Progresso
                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      updateFilter(setStatusFilter, event.target.value)
                    }
                  >
                    <option value="">Todos os estados</option>
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <p className={styles.results} role="status">
              {filtered.length} {filtered.length === 1 ? "jogo" : "jogos"}
              {query || platform || statusFilter ? " encontrados" : ""}
            </p>
            {filtered.length ? (
              <>
                <ul className={styles.grid}>
                  {filtered.slice(0, visible).map((game) => (
                    <li key={game.id}>
                      <Link
                        className={styles.gameCard}
                        href={gameHref(game.id)}
                        prefetch={false}
                      >
                        <Cover game={game} />
                        <h2>{game.title}</h2>
                        <p>
                          {state.library[game.id]
                            ? statusLabels[state.library[game.id]]
                            : game.release_year ||
                              game.platforms?.slice(0, 2).join(" · ") ||
                              "Ver ficha"}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
                {visible < filtered.length && (
                  <div className={styles.loadMore}>
                    <button
                      type="button"
                      className={styles.outlineButton}
                      onClick={() => setVisible((count) => count + 24)}
                    >
                      Mostrar mais jogos
                    </button>
                    <span>
                      {Math.min(visible, filtered.length)} de {filtered.length}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className={styles.empty}>
                <h2>
                  {view === "library" && !Object.keys(state.library).length
                    ? "Uma biblioteca só sua"
                    : "Nenhum jogo encontrado"}
                </h2>
                <p>
                  {view === "library" && !Object.keys(state.library).length
                    ? "Adicione os jogos que você quer jogar a partir das fichas do catálogo."
                    : "Experimente outro nome ou remova os filtros."}
                </p>
                {view === "library" && !Object.keys(state.library).length ? (
                  <Link
                    href="/jogos"
                    className={styles.primaryButton}
                    prefetch={false}
                  >
                    Explorar jogos
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={styles.outlineButton}
                    onClick={() => {
                      setQuery("");
                      setPlatform("");
                      setStatusFilter("");
                    }}
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {stats && (
          <details className={styles.collection}>
            <summary>Sobre este catálogo de teste</summary>
            <dl>
              <div>
                <dt>Mínimo preenchido</dt>
                <dd>{stats.ready}</dd>
              </div>
              <div>
                <dt>Para revisão</dt>
                <dd>{stats.review}</dd>
              </div>
              <div>
                <dt>Coletados, incompletos</dt>
                <dd>{stats.collected}</dd>
              </div>
              <div>
                <dt>Consultas registradas</dt>
                <dd>{stats.requests}</dd>
              </div>
              <div>
                <dt>Transferência registrada</dt>
                <dd>
                  {(stats.bytes / 1024 / 1024).toLocaleString("pt-BR", {
                    maximumFractionDigits: 1,
                  })}{" "}
                  MB
                </dd>
              </div>
            </dl>
            <p>
              Base própria, sem consultas externas durante a navegação. Capas e
              sinopses podem ter lacunas; mídia ainda não foi liberada para
              publicação comercial.
            </p>
          </details>
        )}
      </main>
      <footer className={styles.footer}>
        Clube do Jogo · Experimento local · Tema padrão
      </footer>
    </div>
  );
}
