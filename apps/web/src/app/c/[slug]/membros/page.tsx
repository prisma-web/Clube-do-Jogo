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
  const [banned, setBanned] = useState<
    { user_id: string; role: string; name: string }[]
  >([]);
  const manager = club?.role === "owner" || club?.role === "admin";
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      // Owners and admins also see who is banned, to lift the ban.
      const { data, error } = await db
        .from("club_memberships")
        .select("user_id,role,status")
        .eq("club_id", clubId)
        .in("status", manager ? ["active", "banned"] : ["active"]);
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
      const named = (status: string) =>
        (data || [])
          .filter((m) => m.status === status)
          .map((m) => ({
            user_id: m.user_id,
            role: m.role,
            name: profiles?.find((p) => p.id === m.user_id)?.name || "Membro",
          }));
      if (alive) {
        setMembers(named("active"));
        setBanned(named("banned"));
      }
    })();
    return () => {
      alive = false;
    };
  }, [clubId, manager, revision]);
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
      error
        ? "Não foi possível concluir esta ação."
        : action === "unban"
          ? "Banimento removido. A pessoa pode voltar ao clube com um novo convite."
          : "Membro atualizado.",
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
      {manager && banned.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold">Banidos</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Remover o banimento não devolve a pessoa ao clube: ela poderá
            entrar de novo com um convite.
          </p>
          <ul className="mt-3 divide-y divide-white/10">
            {banned.map((member) => (
              <li
                key={member.user_id}
                className="flex flex-wrap items-center justify-between gap-3 py-4"
              >
                <div>
                  <strong>{member.name}</strong>
                  <span className="ml-2 text-sm text-zinc-400">banido</span>
                </div>
                {(club?.role === "owner" || member.role === "member") && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Remover o banimento de ${member.name}?`,
                        )
                      )
                        void act(member.user_id, "unban");
                    }}
                  >
                    Remover banimento
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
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
