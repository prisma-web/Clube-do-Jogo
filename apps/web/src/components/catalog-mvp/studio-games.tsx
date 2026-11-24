import Link from "next/link";
import styles from "./studio.module.css";
import { GameCover } from "@/components/game-cover";
import { readStudio } from "./studio-data";
import {
  decisionLabels,
  filterGaps,
  coverShapeLabels,
  filterHref,
  filterRows,
  gapLabels,
  minorGaps,
  type StudioFilters as Filters,
  type StudioRow,
} from "./studio-model";
import { StudioFilters, type FilterField } from "./studio-filters";
import {
  DecisionBadge,
  formatNumber,
  ReadinessBadge,
  StudioShell,
} from "./studio-shell";

export const PAGE_SIZE = 50;
const languageLabels = { pt: "PT", en: "EN", other: "?", none: "—" } as const;

export function filterFields(filters: Filters): FilterField[] {
  return [
    {
      name: "readiness",
      label: "Estado",
      value: filters.readiness,
      options: [
        ["ready", "Pronto"],
        ["review", "Revisão"],
        ["collected", "Vazio"],
        ["legacy", "Legado"],
      ],
    },
    {
      name: "llm",
      label: "Refino LLM",
      value: filters.llm,
      options: [
        ["reviewed", "Com revisão"],
        ["none", "Sem revisão"],
        ["approved", decisionLabels.approved],
        ["proposed", decisionLabels.proposed],
        ["incomplete", decisionLabels.incomplete],
        ["dismissed", decisionLabels.dismissed],
        ["applied", "Aplicada"],
        ["stale", "Obsoleta"],
      ],
    },
    {
      name: "gap",
      label: "Lacuna",
      value: filters.gap,
      options: filterGaps.map((gap) => [gap, gapLabels[gap]] as const),
    },
    {
      name: "media",
      label: "Refino de mídia",
      value: filters.media,
      options: [
        ["3", "V3"],
        ["2", "V2"],
        ["1", "V1"],
        ["0", "Sem refino"],
      ],
    },
    {
      name: "cover",
      label: "Orientação da capa",
      value: filters.cover,
      options: [
        ["horizontal", "Capa horizontal"],
        ["without-vertical", "Sem capa vertical"],
        ["square", "Capa quadrada"],
        ["vertical", "Capa vertical"],
      ],
    },
    {
      name: "trailer",
      label: "Trailer",
      value: filters.trailer,
      options: [["present", "Com trailer"], ["missing", "Sem trailer"]],
    },
    {
      name: "bundle",
      label: "Edições",
      value: filters.bundle,
      options: [["yes", "Pacote de edições"], ["no", "Edição única"]],
    },
    {
      name: "compression",
      label: "Compressão",
      value: filters.compression,
      options: [["compressed", "Capa com registro"], ["pending", "Capa sem registro"]],
    },
  ];
}

/** Game links carry the active filters so the detail view can step through them. */
export const gameHref = (id: string, filters: Partial<Filters>) =>
  filterHref({ ...filters, page: undefined }, `/mvp/game/${id}`);

function Marks({ row }: { row: StudioRow }) {
  const tone = (ok: boolean) =>
    `${styles.mark} ${ok ? styles.markOk : styles.markMissing}`;
  return (
    <span className={styles.marks}>
      <span
        className={tone(row.language === "pt")}
        title="Idioma da sinopse exibida no app"
      >
        Sinopse {languageLabels[row.language]}
      </span>
      {row.synopses["pt-BR"] === "draft" && (
        <span className={tone(false)} title="Sinopse pt-BR gerada aguardando revisão">
          pt-BR rascunho
        </span>
      )}
      {row.language !== "none" && (
        <span
          className={tone(row.synopses.en !== null && row.synopses.en !== "rejected")}
          title="Sinopse em inglês"
        >
          {row.synopses.en === null || row.synopses.en === "rejected"
            ? "Sem EN"
            : row.synopses.en === "draft"
              ? "EN rascunho"
              : "EN"}
        </span>
      )}
      <span className={tone(row.galleryCount >= 5)} title="Screenshots">
        {row.galleryCount}/5
      </span>
      <span className={tone(row.hasTrailer)}>
        {row.hasTrailer ? "Trailer" : "Sem trailer"}
      </span>
      {row.editionCount >= 2 ? (
        <span className={tone(true)} title="Lançamento em par: uma ficha, uma capa por edição">
          {row.editionCount} edições
        </span>
      ) : (
        row.hasCover && (
          <span
            className={tone(row.coverOrientation === "vertical")}
            title="Formato da capa guardada"
          >
            {coverShapeLabels[row.coverOrientation]}
          </span>
        )
      )}
      {row.hasCover && !row.compressed && (
        <span className={tone(false)} title="A passada de mídia ainda não mediu esta capa">
          Compressão sem registro
        </span>
      )}
      <span className={tone(row.year !== null)}>{row.year ?? "Sem ano"}</span>
    </span>
  );
}

export async function StudioGames({ filters }: { filters: Filters }) {
  const { rows, snapshot } = await readStudio();
  const matches = filterRows(rows, filters);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);
  const visible = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const section = filters.llm === "reviewed" ? "llm" : "games";
  return (
    <StudioShell section={section} updatedAt={snapshot.stats.updatedAt}>
      <div className={styles.pageTitle}>
        <h1>{section === "llm" ? "Refino LLM" : "Jogos"}</h1>
        <p className={styles.small}>
          {formatNumber(matches.length)} de {formatNumber(rows.length)} fichas ·
          ordem de prioridade
        </p>
      </div>
      <StudioFilters query={filters.q} fields={filterFields(filters)} />
      <div className={styles.list} role="list" aria-label="Fichas">
        <div className={`${styles.row} ${styles.listHead}`} aria-hidden>
          <span />
          <span>Jogo</span>
          <span>Estado</span>
          <span>Cobertura</span>
          <span>Refino LLM</span>
        </div>
        {visible.map((row) => {
          const href = gameHref(row.id, filters);
          const gaps = row.gaps.filter((gap) => !minorGaps.has(gap));
          return (
            <div className={styles.row} role="listitem" key={row.id}>
              <Link href={href} aria-hidden tabIndex={-1}>
{row.hasCover ? (
                  // Same component and hints as the app: packs and contained art show here too.
                  <GameCover className={styles.thumb} src={row.coverSrc} alt="" />
                ) : (
                  <span className={styles.thumbEmpty} />
                )}
              </Link>
              <div className={styles.rowTitle}>
                <Link href={href}>{row.title}</Link>
                <span>
                  #{row.index + 1} · {row.qid || "sem QID"}
                  {row.platforms.length
                    ? ` · ${row.platforms.slice(0, 3).join(", ")}${row.platforms.length > 3 ? "…" : ""}`
                    : ""}
                </span>
              </div>
              <span className={styles.chips}>
                <ReadinessBadge value={row.readiness} />
                <span className={styles.badge}>
                  {row.mediaVersion ? `V${row.mediaVersion}` : "Sem refino"}
                </span>
              </span>
              <span title={gaps.map((gap) => gapLabels[gap] || gap).join(" · ")}>
                <Marks row={row} />
              </span>
              <DecisionBadge state={row.llm} />
            </div>
          );
        })}
        {!visible.length && (
          <p className={styles.empty}>Nenhuma ficha com esses filtros.</p>
        )}
      </div>
      <nav className={styles.pagination} aria-label="Páginas">
        <span>
          Página {page} de {pageCount}
        </span>
        <div>
          {page > 1 && (
            <Link className={styles.button} href={filterHref({ ...filters, page: page - 1 })}>
              Anterior
            </Link>
          )}
          {page < pageCount && (
            <Link className={styles.button} href={filterHref({ ...filters, page: page + 1 })}>
              Próxima
            </Link>
          )}
        </div>
      </nav>
    </StudioShell>
  );
}
