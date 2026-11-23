"use client";
import { use, useEffect, useState } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { readJsonResponse } from "@/lib/user-errors";
export default function Invite({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { user, isDemo } = useApp();
  const { refresh } = useClub();
  const router = useRouter();
  const [info, setInfo] = useState<{
    club: { name: string };
    sender: string;
    memberCount: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void readJsonResponse<{
      club: { name: string };
      sender: string;
      memberCount: number;
    }>(fetch(`/api/invites/${token}`), "Não foi possível abrir o convite.")
      .then((value) => {
        if (alive) setInfo(value);
      })
      .catch((e: unknown) => {
        if (alive)
          setError(
            e instanceof Error
              ? e.message
              : "Não foi possível abrir o convite.",
          );
      });
    return () => {
      alive = false;
    };
  }, [token]);
  return (
    <main className="mx-auto max-w-lg px-5 py-16">
      <h1 className="text-3xl font-bold">
        {info ? `Convite para ${info.club.name}` : "Convite para um clube"}
      </h1>
      {info && (
        <p className="my-5 text-zinc-400">
          {info.sender} convidou você. {info.memberCount} pessoas já participam.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!info && !error && <p role="status">Abrindo convite…</p>}
      {info &&
        (!user || isDemo ? (
          <Link
            href={`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`}
            className="inline-block rounded-xl bg-violet-600 px-5 py-3"
          >
            Entrar para aceitar
          </Link>
        ) : (
          <button
            disabled={busy}
            className="rounded-xl bg-violet-600 px-5 py-3"
            onClick={async () => {
              setBusy(true);
              try {
                setError("");
                const data = await readJsonResponse<{ slug: string }>(
                  fetch(`/api/invites/${token}`, { method: "POST" }),
                  "Não foi possível aceitar o convite. Tente novamente.",
                );
                refresh();
                router.push(`/c/${data.slug}/jogo-do-mes`);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Tente novamente.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Aceitar convite
          </button>
        ))}
    </main>
  );
}
