import Link from "next/link";
import styles from "./studio.module.css";
import { dashboardData, readStudio, type RunSummary } from "./studio-data";
import {
  decisionLabels,
  filterHref,
  percent,
  type synopsisCoverage,
} from "./studio-model";
import {
  DecisionBadge,
  formatDate,
  formatNumber,
  StudioShell,
} from "./studio-shell";

const readinessMeta = {
  ready: { label: "Pronto (mínimo completo)", color: "var(--good)" },
  review: { label: "Em revisão (parcial)", color: "var(--warn)" },
  collected: { label: "Vazio (só identidade)", color: "var(--muted)" },
  legacy: { label: "Legado (só referências de produção)", color: "var(--line)" },
} as const;
const mediaColors: Record<number, string> = {
  3: "var(--accent)",
  2: "color-mix(in srgb, var(--accent) 65%, transparent)",
  1: "color-mix(in srgb, var(--accent) 35%, transparent)",
  0: "var(--line)",
};
const statusColors: Record<string, string> = {
  approved: "var(--good)",
  proposed: "var(--accent)",
  incomplete: "var(--warn)",
  dismissed: "var(--muted)",
};
const jobLabels: Record<string, string> = {
  ready: "Concluído",
  queued: "Na fila",
  review: "Revisão",
  retry: "Nova tentativa",
};

function SynopsisCoverage({ data }: { data: ReturnType<typeof synopsisCoverage> }) {
  const withText = data.withSynopsis;
  const rows = [
    { language: "pt-BR", label: "Português (Brasil)", value: data.languages["pt-BR"], draftGap: "synopsis_ptbr_draft", missingGap: "synopsis_not_ptbr" },
    { language: "en", label: "English", value: data.languages.en, draftGap: "", missingGap: "synopsis_en_missing" },
  ] as const;
  return (
    <section className={`${styles.card} ${styles.wide}`} aria-labelledby="synopsis-coverage">
      <div className={styles.cardHead}>
        <h2 id="synopsis-coverage">Sinopses por idioma</h2>
        <span>
          {formatNumber(withText)} fichas com sinopse · app exibe pt-BR em{" "}
          {formatNumber(data.display["pt-BR"])} ({percent(data.display["pt-BR"], withText)}%)
        </span>
      </div>
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.coverageTable}`}>
          <thead>
            <tr>
              <th>Idioma</th>
              <th>Com texto</th>
              <th>Original coletado</th>
              <th>Reescrita aprovada</th>
              <th>Rascunho</th>
              <th>Rejeitada</th>
              <th>Falta</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.language}>
                <td>{row.label}</td>
                <td>
                  {formatNumber(row.value.collected + row.value.approvedRewrite + row.value.draft)} ·{" "}
                  {percent(row.value.collected + row.value.approvedRewrite + row.value.draft, withText)}%
                </td>
                <td>{formatNumber(row.value.collected)}</td>
                <td>{formatNumber(row.value.approvedRewrite)}</td>
                <td>
                  {row.draftGap && row.value.draft ? (
                    <Link href={filterHref({ gap: row.draftGap })}>{formatNumber(row.value.draft)}</Link>
                  ) : (
                    formatNumber(row.value.draft)
                  )}
                  {row.value.flagged ? ` (${formatNumber(row.value.flagged)} com alerta)` : ""}
                </td>
                <td>{formatNumber(row.value.rejected)}</td>
                <td>
                  <Link href={filterHref({ gap: row.missingGap })}>{formatNumber(row.value.missing)}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`${styles.small} ${styles.muted}`}>
        O app mostra a pt-BR só depois de aprovada; até lá mostra o texto original
        coletado. Rascunhos e textos em inglês gerados nunca aparecem no app.
        {data.lowConfidenceDetection
          ? ` ${formatNumber(data.lowConfidenceDetection)} originais têm idioma de baixa confiança.`
          : ""}
        {data.legacy ? ` ${formatNumber(data.legacy)} fichas ainda sem migração.` : ""}
      </p>
    </section>
  );
}

function Stack({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className={styles.stack} aria-hidden>
      {parts.map((part, index) => (
        <span
          key={index}
          style={{ width: `${percent(part.value, total)}%`, background: part.color }}
        />
      ))}
    </div>
  );
}

function runGroups(runs: RunSummary[]) {
  const groups = new Map<
    string,
    { label: string; runs: number; games: number; input: number; output: number; minutes: number[]; cost: number | null }
  >();
  for (const run of runs) {
    const label = [run.provider || "importado", run.model || "—", run.effort]
      .filter(Boolean)
      .join(" · ");
    const group = groups.get(label) || {
      label,
      runs: 0,
      games: 0,
      input: 0,
      output: 0,
      minutes: [],
      cost: null,
    };
    group.runs++;
    group.games += run.games;
    group.input += run.inputTokens;
    group.output += run.outputTokens;
    if (run.costUsd !== null) group.cost = (group.cost || 0) + run.costUsd;
    const duration = Date.parse(run.finishedAt) - Date.parse(run.startedAt);
    if (Number.isFinite(duration) && duration > 0) group.minutes.push(duration / 60000);
    groups.set(label, group);
  }
  return [...groups.values()].map((group) => {
    const sorted = [...group.minutes].sort((a, b) => a - b);
    return { ...group, median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null };
  });
}

export async function StudioDashboard() {
  const data = await dashboardData();
  const { rows } = await readStudio();
  const total = data.total;
  const ready = data.readiness.find(([state]) => state === "ready")?.[1] || 0;
  const reviewedPct = percent(data.llm.reviewed, total);
  const pilotIds = new Set(data.pilots.flatMap((pilot) => [...pilot.decisions.keys(), ...pilot.synopses.keys()]));
  const pilotRows = rows.filter((row) => pilotIds.has(row.id));
  return (
    <StudioShell section="dashboard" updatedAt={data.stats.updatedAt}>
      <div className={styles.pageTitle}>
        <h1>Visão geral</h1>
        <p className={styles.small}>
          Leitura direta de <code>.local/catalog-mvp</code>. A única escrita é a
          revisão de sinopses geradas, na ficha do jogo, com trilha em{" "}
          <code>synopses/audit.jsonl</code>.
        </p>
      </div>

      <section className={styles.kpis} aria-label="Resumo">
        {data.indexSize !== null && (
          <div className={styles.kpi}>
            <strong>{formatNumber(data.indexSize)}</strong>
            <span>identidades no índice de prioridade</span>
          </div>
        )}
        <Link className={styles.kpi} href="/mvp/games">
          <strong>{formatNumber(total)}</strong>
          <span>admitidas no catálogo</span>
        </Link>
        <Link className={styles.kpi} href={filterHref({ readiness: "ready" })}>
          <strong>{formatNumber(ready)}</strong>
          <span>prontas ({percent(ready, total)}%)</span>
        </Link>
        <Link className={styles.kpi} href={filterHref({ llm: "reviewed" })}>
          <strong>{formatNumber(data.llm.reviewed)}</strong>
          <span>com Refino LLM ({reviewedPct}%)</span>
        </Link>
        <div className={styles.kpi}>
          <strong>{formatNumber(data.llm.appliedEver)}</strong>
          <span>fichas com mídia do Refino LLM aplicada</span>
        </div>
      </section>

      <div className={styles.grid}>
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2>Estado das fichas</h2>
            <span>{formatNumber(total)}</span>
          </div>
          <Stack
            parts={data.readiness.map(([state, value]) => ({
              value,
              color: readinessMeta[state].color,
            }))}
          />
          <ul className={styles.legend}>
            {data.readiness.map(([state, value]) => (
              <li key={state}>
                <i className={styles.dot} style={{ background: readinessMeta[state].color }} />
                <Link href={filterHref({ readiness: state })}>{readinessMeta[state].label}</Link>
                <b>{formatNumber(value)}</b>
              </li>
            ))}
          </ul>
          <p className={`${styles.small} ${styles.muted}`}>
            Fila do coletor:{" "}
            {data.jobs
              .map(([status, value]) => `${jobLabels[status] || status} ${formatNumber(value)}`)
              .join(" · ")}
          </p>
        </section>

        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2>Refino automático de mídia</h2>
            <span>versão atual V3</span>
          </div>
          <Stack
            parts={data.media.map(([version, value]) => ({
              value,
              color: mediaColors[version],
            }))}
          />
          <ul className={styles.legend}>
            {data.media.map(([version, value]) => (
              <li key={version}>
                <i className={styles.dot} style={{ background: mediaColors[version] }} />
                <Link href={filterHref({ media: String(version) })}>
                  {version ? `V${version}` : "Sem refino"}
                </Link>
                <b>{formatNumber(value)}</b>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2>Refino LLM — última decisão</h2>
            <span>{formatNumber(data.llm.reviewed)} jogos</span>
          </div>
          <Stack
            parts={data.llm.byStatus.map(([status, value]) => ({
              value,
              color: statusColors[status],
            }))}
          />
          <ul className={styles.legend}>
            {data.llm.byStatus.map(([status, value]) => (
              <li key={status}>
                <i className={styles.dot} style={{ background: statusColors[status] }} />
                <Link href={filterHref({ llm: status })}>{decisionLabels[status]}</Link>
                <b>{formatNumber(value)}</b>
              </li>
            ))}
          </ul>
          <ul className={styles.legend}>
            <li>
              <Link href={filterHref({ llm: "applied" })}>Aplicadas (decisão atual)</Link>
              <b>{formatNumber(data.llm.applied)}</b>
            </li>
            <li>
              <span>Aplicação com falha registrada</span>
              <b>{formatNumber(data.llm.applicationFailed)}</b>
            </li>
            <li>
              <Link href={filterHref({ llm: "stale" })}>Obsoletas (ficha mudou depois)</Link>
              <b>{formatNumber(data.llm.stale)}</b>
            </li>
            <li>
              <Link href={filterHref({ llm: "none" })}>Sem revisão (fichas preenchidas)</Link>
              <b>{formatNumber(data.llm.pendingPopulated)}</b>
            </li>
          </ul>
        </section>

        <section className={`${styles.card} ${styles.wide}`}>
          <div className={styles.cardHead}>
            <h2>Cobertura dos campos</h2>
            <span>sobre {formatNumber(total)} fichas · clique para ver as lacunas</span>
          </div>
          <div className={styles.bars}>
            {data.coverage.map((item) => (
              <div className={styles.bar} key={item.key}>
                {item.gap || item.filter ? (
                  <Link href={filterHref(item.filter || { gap: item.gap })}>{item.label}</Link>
                ) : (
                  <span>{item.label}</span>
                )}
                <div className={styles.track}>
                  <span style={{ width: `${item.percent}%` }} />
                </div>
                <span>
                  {formatNumber(item.value)} · {item.percent}%
                </span>
              </div>
            ))}
          </div>
          <p className={`${styles.small} ${styles.muted}`}>
            O idioma do texto coletado foi decidido por heurística de palavras
            frequentes na migração; os casos de baixa confiança estão marcados na
            ficha. “Pronto” significa apenas campos mínimos preenchidos, não
            aprovação editorial nem direitos de imagem resolvidos.
          </p>
        </section>

        <SynopsisCoverage data={data.synopses} />

        {(
          [
            ["Fontes da sinopse", data.sources.synopsis],
            ["Origem da capa", data.sources.cover],
            ["Fontes da galeria (imagens)", data.sources.gallery],
          ] as const
        ).map(([title, items]) => (
          <section className={styles.card} key={title}>
            <h2>{title}</h2>
            <ul className={styles.legend}>
              {items.map(([label, value]) => (
                <li key={label}>
                  <span>{label}</span>
                  <b>{formatNumber(value)}</b>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className={`${styles.card} ${styles.wide}`}>
          <div className={styles.cardHead}>
            <h2>Execuções de Refino LLM</h2>
            <span>{data.llm.runs.length} arquivos de decisão</span>
          </div>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Executor</th>
                  <th>Execuções</th>
                  <th>Decisões</th>
                  <th>Tokens entrada</th>
                  <th>Tokens saída</th>
                  <th>Mediana por execução</th>
                  <th>Custo informado</th>
                </tr>
              </thead>
              <tbody>
                {runGroups(data.llm.runs).map((group) => (
                  <tr key={group.label}>
                    <td>{group.label}</td>
                    <td>{formatNumber(group.runs)}</td>
                    <td>{formatNumber(group.games)}</td>
                    <td>{formatNumber(group.input)}</td>
                    <td>{formatNumber(group.output)}</td>
                    <td>{group.median === null ? "—" : `${group.median.toFixed(1)} min`}</td>
                    <td>{group.cost === null ? "—" : `US$ ${group.cost.toFixed(2)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={`${styles.small} ${styles.muted}`}>
            Auditoria <code>review/audit.json</code> gerada em{" "}
            {formatDate(data.auditCreatedAt)}. Tokens de entrada incluem contexto
            em cache.
          </p>
        </section>

        {data.pilots.length > 0 && (
          <section className={`${styles.card} ${styles.wide}`}>
            <div className={styles.cardHead}>
              <h2>Piloto de modelos (fora do catálogo)</h2>
              <span>{pilotRows.length} jogos</span>
            </div>
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Jogo</th>
                    <th>Decisão registrada</th>
                    {data.pilots.map((pilot) => (
                      <th key={pilot.label}>{pilot.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pilotRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={`/mvp/game/${row.id}`}>{row.title}</Link>
                      </td>
                      <td>
                        <DecisionBadge state={row.llm} />
                      </td>
                      {data.pilots.map((pilot) => {
                        const decision = pilot.decisions.get(row.id);
                        return (
                          <td key={pilot.label}>
                            {decision ? decisionLabels[decision.status] || decision.status : "—"}
                            {pilot.synopses.has(row.id) ? " · sinopse" : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
      <p className={`${styles.small} ${styles.muted}`}>
        {formatNumber(Number(data.stats.requests || 0))} requisições às fontes ·{" "}
        {(Number(data.stats.bytes || 0) / 1e9).toFixed(2)} GB recebidos no total.
      </p>
    </StudioShell>
  );
}
