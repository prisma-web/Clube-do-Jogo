"use client";
import { useEffect, useRef, useState } from "react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import Link from "@/components/app-link";
import { themes } from "@/lib/themes";
import { ClubOperations } from "@/components/club-operations";
import { readJsonResponse } from "@/lib/user-errors";
export default function ClubSettings() {
  const { club } = useClub();
  const { isDemo } = useApp();
  const [votes, setVotes] = useState(3);
  const [days, setDays] = useState(30);
  const [invites, setInvites] = useState(true);
  const [message, setMessage] = useState("");
  const [url, setUrl] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteUses, setInviteUses] = useState(1);
  const [inviteDays, setInviteDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [timezone, setTimezone] = useState("America/Fortaleza");
  const [owned, setOwned] = useState<string[]>(["original"]);
  const [activeTheme, setActiveTheme] = useState("original");
  const [inviteRevision, setInviteRevision] = useState(0);
  // Settings are loaded once per club; an edit in progress is never overwritten by a
  // background reload (tab focus, membership changes).
  const dirty = useRef(false);
  const clubId = club?.id;
  useEffect(() => {
    if (!clubId || isDemo) return;
    let alive = true;
    void createClient()
      .from("club_theme_licenses")
      .select("theme_id")
      .eq("club_id", clubId)
      .is("revoked_at", null)
      .then(({ data }) => {
        if (alive)
          setOwned(["original", ...(data || []).map((x) => x.theme_id)]);
      });
    return () => {
      alive = false;
    };
  }, [clubId, isDemo]);
  useEffect(() => {
    if (!clubId || isDemo) return;
    let active = true;
    void createClient()
      .from("club_settings")
      .select("*")
      .eq("club_id", clubId)
      .single()
      .then(({ data, error }) => {
        if (active && error)
          setMessage("Não foi possível carregar as configurações do clube.");
        if (active && data && !dirty.current) {
          setVotes(data.vote_limit);
          setDays(data.cycle_days);
          setInvites(data.member_invites);
          setActiveTheme(data.active_theme);
          setCustom(data.vote_limit_custom);
          setTimezone(data.timezone);
        }
      });
    return () => {
      active = false;
    };
  }, [clubId, isDemo]);
  if (!club) return null;
  const admin = club.role !== "member";
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">{club.name}</h1>
      <form
        className="space-y-5"
        onChange={() => {
          dirty.current = true;
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            if (isDemo)
              throw new Error("Disponível após configurar autenticação local.");
            const { error } = await createClient()
              .from("club_settings")
              .update({
                vote_limit: votes,
                vote_limit_custom: custom,
                cycle_days: days,
                timezone,
                member_invites: invites,
              })
              .eq("club_id", club.id);
            setMessage(
              error ? "Não foi possível salvar." : "Configurações salvas.",
            );
            if (!error) dirty.current = false;
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Tente novamente.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="flex gap-3">
          <input
            type="checkbox"
            disabled={!admin}
            checked={custom}
            onChange={(e) => setCustom(e.target.checked)}
          />
          Usar limite personalizado (automático: 3 gratuito / 10 premium)
        </label>
        <label className="block">
          Jogos por pessoa
          <input
            type="number"
            min={1}
            max={10}
            required
            disabled={!admin}
            value={votes}
            onChange={(e) => setVotes(Number(e.target.value))}
            className="ml-3 w-20 rounded border border-white/20 bg-white/5 p-2"
          />
        </label>
        <p className="text-sm text-zinc-400">
          O limite efetivo respeita o teto de 3 no gratuito e 10 no premium.
        </p>
        <label className="block">
          Duração do ciclo em dias
          <input
            type="number"
            min={7}
            max={90}
            required
            disabled={!admin}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="ml-3 w-20 rounded border border-white/20 bg-white/5 p-2"
          />
        </label>
        <label className="block">
          Fuso horário
          <select
            className="ml-3 rounded bg-[var(--background)] p-3"
            disabled={!admin}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          >
            {[
              "America/Fortaleza",
              "America/Sao_Paulo",
              "America/Manaus",
              "America/Rio_Branco",
              "Europe/Lisbon",
              "UTC",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="flex gap-3">
          <input
            type="checkbox"
            disabled={!admin}
            checked={invites}
            onChange={(e) => setInvites(e.target.checked)}
          />
          Membros podem convidar
        </label>
        {admin && (
          <button
            disabled={busy}
            className="rounded-xl bg-violet-600 px-5 py-3"
          >
            Salvar configurações
          </button>
        )}
      </form>
      <section className="space-y-3 border-t border-white/10 pt-6">
        <h2 className="text-xl font-bold">Convidar amigos</h2>
        <label className="block">
          E-mail permitido (opcional)
          <input
            type="email"
            maxLength={254}
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="mt-2 block w-full rounded-lg border border-white/20 bg-white/5 p-3"
          />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label>
            Quantidade de usos
            <input
              type="number"
              min={1}
              max={50}
              value={inviteUses}
              onChange={(e) => setInviteUses(Number(e.target.value))}
              className="mt-2 block w-full rounded-lg border border-white/20 bg-white/5 p-3"
            />
          </label>
          <label>
            Validade em dias
            <input
              type="number"
              min={1}
              max={30}
              value={inviteDays}
              onChange={(e) => setInviteDays(Number(e.target.value))}
              className="mt-2 block w-full rounded-lg border border-white/20 bg-white/5 p-3"
            />
          </label>
        </div>
        <p className="text-sm text-zinc-400">
          O limite de membros do clube continua valendo. Compartilhe o link
          apenas com quem deseja convidar.
        </p>
      </section>
      <button
        disabled={busy || (!admin && !invites)}
        className="rounded-xl border border-white/20 px-5 py-3"
        onClick={async () => {
          setBusy(true);
          try {
            setMessage("");
            const data = await readJsonResponse<{ url: string }>(
              fetch(`/api/clubs/${club.id}/invites`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  email: inviteEmail.trim() || undefined,
                  maxUses: inviteUses,
                  expiresDays: inviteDays,
                }),
              }),
              "Não foi possível criar o convite. Tente novamente.",
            );
            setUrl(data.url);
            setInviteRevision((value) => value + 1);
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Tente novamente.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Criar convite
      </button>
      {url && (
        <label className="block">
          Link de convite
          <input
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            className="mt-2 w-full rounded bg-white/5 p-3"
          />
        </label>
      )}
      {admin && (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const { error } = await createClient()
              .from("club_settings")
              .update({ active_theme: activeTheme })
              .eq("club_id", club.id);
            setMessage(
              error
                ? "Não foi possível aplicar o tema."
                : "Tema do clube atualizado.",
            );
            if (!error) window.dispatchEvent(new Event("club-theme-updated"));
            setBusy(false);
          }}
        >
          <label>
            Tema do clube
            <select
              value={activeTheme}
              onChange={(e) => setActiveTheme(e.target.value)}
              className="ml-3 rounded border border-white/20 bg-[var(--background)] p-2"
            >
              {themes
                .filter((t) => owned.includes(t.id))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            disabled={busy || isDemo}
            className="block rounded border border-white/20 px-4 py-3"
          >
            Aplicar tema
          </button>
        </form>
      )}
      <p role="status">{message}</p>
      <Link href={`/c/${club.slug}/loja`} className="block text-violet-300">
        Loja de temas e premium
      </Link>
      <Link href={`/c/${club.slug}/membros`} className="block text-violet-300">
        Membros e moderação
      </Link>
      <ClubOperations revision={inviteRevision} />
    </div>
  );
}
