"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import styles from "./studio.module.css";

type Action = "approve" | "reject" | "edit";

const errors: Record<string, string> = {
  catalog_worker_busy:
    "O coletor está gravando o catálogo (worker.lock). Tente de novo quando ele terminar.",
  synopsis_changed_meanwhile:
    "Esta sinopse mudou desde que a página abriu. Recarregue e revise de novo.",
  reference_changed_regenerate:
    "O texto original mudou depois da geração. Gere a sinopse de novo antes de aprovar.",
  original_text_is_reviewed_by_the_collector:
    "O texto original é tratado pelo coletor (collect --reject-synopsis).",
  edit_text_must_have_1_to_2000_chars: "O texto precisa ter de 1 a 2.000 caracteres.",
  edit_without_change: "O texto não mudou.",
  already_approved: "Já está aprovada.",
  already_rejected: "Já está rejeitada.",
};

/** Approve / reject / edit a generated synopsis. Local studio only (POST to /api/local-catalog). */
export function SynopsisActions({
  gameId,
  language,
  status,
  text,
  updatedAt,
}: {
  gameId: string;
  language: "pt-BR" | "en";
  status: string;
  text: string;
  updatedAt: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  async function send(action: Action) {
    setError("");
    const response = await fetch(`/api/local-catalog/${gameId}/synopsis`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language,
        action,
        expected: updatedAt,
        note: note.trim() || undefined,
        ...(action === "edit" ? { text: draft } : {}),
      }),
    }).catch(() => null);
    const payload = (await response?.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (!response?.ok || !payload?.ok) {
      const code = payload?.error || "";
      setError(errors[code] || `Não foi possível salvar (${code || response?.status || "rede"}).`);
      return;
    }
    setEditing(false);
    setNote("");
    startTransition(() => router.refresh());
  }
  const run = (action: Action) => startTransition(() => send(action));

  return (
    <div className={styles.compare}>
      {editing && (
        <textarea
          className={styles.editor}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label={`Editar sinopse (${language})`}
          maxLength={2000}
        />
      )}
      <input
        className={styles.editor}
        style={{ minHeight: 0 }}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Nota da revisão (opcional)"
        aria-label="Nota da revisão"
        maxLength={500}
      />
      <div className={styles.actions}>
        {editing ? (
          <>
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              disabled={pending}
              onClick={() => run("edit")}
            >
              Salvar como rascunho
            </button>
            <button
              type="button"
              className={styles.button}
              disabled={pending}
              onClick={() => {
                setDraft(text);
                setEditing(false);
              }}
            >
              Cancelar
            </button>
          </>
        ) : (
          <>
            {status !== "approved" && (
              <button
                type="button"
                className={`${styles.button} ${styles.primary}`}
                disabled={pending}
                onClick={() => run("approve")}
              >
                Aprovar
              </button>
            )}
            {status !== "rejected" && (
              <button
                type="button"
                className={`${styles.button} ${styles.danger}`}
                disabled={pending}
                onClick={() => run("reject")}
              >
                {status === "approved" ? "Revogar" : "Rejeitar"}
              </button>
            )}
            <button
              type="button"
              className={styles.button}
              disabled={pending}
              onClick={() => setEditing(true)}
            >
              Editar
            </button>
          </>
        )}
        {pending && <span className={styles.small}>Salvando…</span>}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
