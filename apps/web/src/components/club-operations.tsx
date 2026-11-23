"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
import Link from "./app-link";
/** `revision` changes when the page creates an invite, so the list shows it right away. */
export function ClubOperations({
  revision: externalRevision = 0,
}: {
  revision?: number;
}) {
  const { club, refresh } = useClub();
  const router = useRouter();
  const [items, setItems] = useState<
    {
      id: string;
      uses: number;
      max_uses: number;
      revoked_at: string | null;
      expires_at: string;
    }[]
  >([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const clubId = club?.id;
  const admin = !!club && club.role !== "member";
  useEffect(() => {
    if (!clubId || !admin) return;
    let alive = true;
    void createClient()
      .from("club_invites")
      .select("id,uses,max_uses,revoked_at,expires_at")
      .eq("club_id", clubId)
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (alive) {
          setItems(data || []);
          if (error) setMessage("Não foi possível carregar os convites.");
        }
      });
    return () => {
      alive = false;
    };
  }, [clubId, admin, revision, externalRevision]);
  if (!club) return null;
  return (
    <section className="space-y-4 border-t border-white/10 pt-6">
      <Link href={`/c/${club.slug}/moderacao`} className="text-violet-300">
        Denúncias e histórico administrativo
      </Link>
      {admin && (
        <>
          <h2 className="font-bold">Convites recentes</h2>
          <ul className="space-y-3">
            {items.map((i) => (
              <li
                key={i.id}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-sm">
                  {i.uses}/{i.max_uses} usos · vence{" "}
                  {new Date(i.expires_at).toLocaleDateString("pt-BR")}
                  {i.revoked_at ? " · revogado" : ""}
                </span>
                {!i.revoked_at && (
                  <button
                    disabled={busy}
                    className="rounded border border-white/20 px-3 py-2"
                    onClick={async () => {
                      setBusy(true);
                      const { error } = await createClient().rpc(
                        "revoke_club_invite",
                        { target_invite: i.id },
                      );
                      setMessage(
                        error
                          ? "Não foi possível revogar."
                          : "Convite revogado.",
                      );
                      setRevision((r) => r + 1);
                      setBusy(false);
                    }}
                  >
                    Revogar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {club.role === "owner" && (
        <button
          disabled={busy}
          className="rounded border border-red-300/30 px-4 py-3 text-red-300"
          onClick={async () => {
            if (
              !window.confirm(
                "Arquivar o clube? O acesso será encerrado, sem apagar o histórico nem as bibliotecas pessoais.",
              )
            )
              return;
            setBusy(true);
            const { error } = await createClient().rpc("archive_club", {
              target_club: club.id,
            });
            if (error) {
              setMessage("Não foi possível arquivar.");
              setBusy(false);
              return;
            }
            refresh();
            router.push("/clubes");
          }}
        >
          Arquivar clube
        </button>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
