"use client";
import { use, useEffect, useState } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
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
    void fetch(`/api/invites/${token}`)
      .then(async (r) => {
        const value = await r.json();
        if (alive) {
          if (r.ok) setInfo(value);
          else setError(value.error);
        }
      })
      .catch(() => {
        if (alive) setError("Não foi possível abrir o convite.");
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
                const r = await fetch(`/api/invites/${token}`, {
                  method: "POST",
                });
                const data = await r.json();
                if (!r.ok) throw new Error(data.error);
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
