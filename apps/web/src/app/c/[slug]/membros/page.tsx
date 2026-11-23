"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
export default function Members() {
  const { club, refresh } = useClub();
  const { user } = useApp();
  const router = useRouter();
  const clubId = club?.id;
  const [members, setMembers] = useState<
    { user_id: string; role: string; name: string }[]
  >([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      const { data, error } = await db
        .from("club_memberships")
        .select("user_id,role")
        .eq("club_id", clubId)
        .eq("status", "active");
      if (error) {
        if (alive) setMessage("Não foi possível carregar os membros.");
        return;
      }
      const { data: profiles } = await db
        .from("profiles")
        .select("id,name")
        .in(
          "id",
          (data || []).map((m) => m.user_id),
        );
      if (alive)
        setMembers(
          (data || []).map((m) => ({
            ...m,
            name: profiles?.find((p) => p.id === m.user_id)?.name || "Membro",
          })),
        );
    })();
    return () => {
      alive = false;
    };
  }, [clubId, revision]);
  async function act(target: string, action: string) {
    setBusy(true);
    const { error } = await createClient().rpc("manage_club_member", {
      target_club: clubId,
      target_user: target,
      action,
    });
    if (!error && action === "leave") {
      // The member is no longer in this club: go to the club list instead of the
      // "Clube indisponível" screen.
      refresh();
      router.replace("/clubes");
      return;
    }
    setMessage(
      error ? "Não foi possível concluir esta ação." : "Membro atualizado.",
    );
    if (!error) {
      setRevision((r) => r + 1);
      refresh();
    }
    setBusy(false);
  }
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold">Membros de {club?.name}</h1>
      <ul className="mt-6 divide-y divide-white/10">
        {members.map((member) => (
          <li
            key={member.user_id}
            className="flex flex-wrap items-center justify-between gap-3 py-4"
          >
            <div>
              <strong>{member.name}</strong>
              <span className="ml-2 text-sm text-zinc-400">{member.role}</span>
            </div>
            <div className="flex flex-wrap gap-3">
              {club?.role === "owner" && member.role !== "owner" && (
                <>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void act(
                        member.user_id,
                        member.role === "admin" ? "member" : "admin",
                      )
                    }
                  >
                    {member.role === "admin" ? "Tornar membro" : "Tornar admin"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Transferir a propriedade do clube para ${member.name}?`,
                        )
                      )
                        void act(member.user_id, "transfer");
                    }}
                  >
                    Transferir propriedade
                  </button>
                </>
              )}
              {club?.role !== "member" &&
                member.role !== "owner" &&
                (member.role === "member" || club?.role === "owner") &&
                member.user_id !== user?.id && (
                  <>
                    <button
                      disabled={busy}
                      className="text-red-300"
                      onClick={() => {
                        if (window.confirm(`Remover ${member.name} do clube?`))
                          void act(member.user_id, "removed");
                      }}
                    >
                      Remover
                    </button>
                    <button
                      disabled={busy}
                      className="text-red-300"
                      onClick={() => {
                        if (window.confirm(`Banir ${member.name} do clube?`))
                          void act(member.user_id, "banned");
                      }}
                    >
                      Banir
                    </button>
                  </>
                )}
            </div>
          </li>
        ))}
      </ul>
      {club?.role !== "owner" && (
        <button
          disabled={busy}
          className="mt-6 rounded border border-white/20 px-4 py-3"
          onClick={() => {
            if (
              window.confirm(
                "Sair deste clube? Sua biblioteca pessoal será preservada.",
              )
            )
              void act(user!.id, "leave");
          }}
        >
          Sair do clube
        </button>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
