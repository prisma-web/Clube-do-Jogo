import Link from "next/link";
import styles from "./studio.module.css";
import { decisionLabels, type DecisionState } from "./studio-model";

export type Section = "dashboard" | "games" | "llm" | "game" | "covers" | "requests";

export const formatNumber = (value: number) => value.toLocaleString("pt-BR");
export function formatDate(value: unknown) {
  const date = new Date(String(value || ""));
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "short",
      });
}

export function StudioShell({
  section,
  updatedAt,
  children,
}: {
  section: Section;
  updatedAt?: unknown;
  children: React.ReactNode;
}) {
  const current = (name: Section) =>
    name === section ? ("page" as const) : undefined;
  return (
    <div className={styles.root}>
      <a className={styles.skipLink} href="#studio-content">
        Pular para o conteúdo
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href="/mvp/catalog">
            Catálogo <span>· Estúdio local</span>
          </Link>
          <nav className={styles.nav} aria-label="Estúdio">
            <Link href="/mvp/catalog" aria-current={current("dashboard")}>
              Visão geral
            </Link>
            <Link href="/mvp/games" aria-current={current("games")}>
              Jogos
            </Link>
            <Link href="/mvp/games?llm=reviewed" aria-current={current("llm")}>
              Refino LLM
            </Link>
            <Link href="/mvp/covers" aria-current={current("covers")}>
              Capas no app
            </Link>
            <Link href="/mvp/requests" aria-current={current("requests")}>
              Pedidos dos clubes
            </Link>
          </nav>
          {updatedAt ? (
            <span className={styles.headerMeta}>
              Snapshot {formatDate(updatedAt)}
            </span>
          ) : null}
        </div>
      </header>
      <main className={styles.main} id="studio-content">
        {children}
      </main>
    </div>
  );
}

const readinessLabels: Record<string, string> = {
  ready: "Pronto",
  review: "Revisão",
  collected: "Vazio",
  legacy: "Legado",
};
export function ReadinessBadge({ value }: { value: string }) {
  const tone =
    value === "ready" ? styles.good : value === "review" ? styles.warn : "";
  return (
    <span className={`${styles.badge} ${tone}`}>
      {readinessLabels[value] || value}
    </span>
  );
}

export const decisionTone = (status: string) =>
  status === "approved"
    ? styles.good
    : status === "proposed"
      ? styles.info
      : status === "incomplete"
        ? styles.warn
        : "";

export function DecisionBadge({ state }: { state: DecisionState | null }) {
  if (!state) return <span className={styles.badge}>Sem revisão</span>;
  return (
    <span className={styles.chips}>
      <span className={`${styles.badge} ${decisionTone(state.status)}`}>
        {decisionLabels[state.status] || state.status}
      </span>
      {state.applied && (
        <span className={`${styles.badge} ${styles.good}`}>Aplicada</span>
      )}
      {state.stale && (
        <span className={`${styles.badge} ${styles.bad}`}>Obsoleta</span>
      )}
    </span>
  );
}

export function Unavailable({ error }: { error: unknown }) {
  console.error(
    "Local catalog studio unavailable:",
    error instanceof Error ? error.message : "unknown error",
  );
  return (
    <div className={styles.card}>
      <h2>Catálogo local indisponível</h2>
      <p className={styles.muted}>
        Não foi possível ler <code>catalog.json</code>. Confira{" "}
        <code>CATALOG_LOCAL_DIR</code> ou rode{" "}
        <code>npm run catalog:mvp -- status</code>.
      </p>
    </div>
  );
}
