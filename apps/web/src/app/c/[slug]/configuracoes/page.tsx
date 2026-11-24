"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Flag, ShoppingBag, UserPlus, UsersRound } from "lucide-react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import { themes } from "@/lib/themes";
import { ArchiveClub } from "@/components/club-operations";
import { ClubPictureSettings } from "@/components/club/club-picture-settings";
import { Button } from "@/components/ui/button";
import { Notice, RowNumber, RowSelect, Stepper } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

const TIMEZONES = [
  "America/Fortaleza",
  "America/Sao_Paulo",
  "America/Manaus",
  "America/Rio_Branco",
  "Europe/Lisbon",
  "UTC",
];

type Settings = { votes: number; custom: boolean; days: number; timezone: string; invites: boolean };
const DEFAULTS: Settings = { votes: 3, custom: false, days: 30, timezone: "America/Fortaleza", invites: true };

export default function ClubSettings() {
  const { club } = useClub();
  const { isDemo, showError } = useApp();
  const toast = useToast();
  const [form, setForm] = useState<Settings>(DEFAULTS);
  // What the server holds; until it is known the controls stay disabled, so defaults are never saved
  // over the club's real settings.
  const [saved, setSaved] = useState<Settings | null>(isDemo ? DEFAULTS : null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [owned, setOwned] = useState<string[]>(["original"]);
  const [activeTheme, setActiveTheme] = useState("original");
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
        if (alive) setOwned(["original", ...(data || []).map((x) => x.theme_id)]);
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
        if (!active) return;
        if (error) setLoadFailed(true);
        if (data && !dirty.current) {
          const stored: Settings = {
            votes: data.vote_limit,
            custom: data.vote_limit_custom,
            days: data.cycle_days,
            timezone: data.timezone,
            invites: data.member_invites,
          };
          setForm(stored);
          setSaved(stored);
          setActiveTheme(data.active_theme);
        }
      });
    return () => {
      active = false;
    };
  }, [clubId, isDemo]);

  if (!club) return null;
  const admin = club.role !== "member";
  const ready = saved !== null;
  const locked = !admin || !ready;
  const valid = form.days >= 7 && form.days <= 90 && form.votes >= 1 && form.votes <= 10;
  const changed = ready && valid && JSON.stringify(form) !== JSON.stringify(saved);
  const patch = (next: Partial<Settings>) => {
    dirty.current = true;
    setForm((current) => ({ ...current, ...next }));
  };

  async function save() {
    setBusy(true);
    try {
      if (isDemo) throw new Error("Disponível após configurar autenticação local.");
      const { error } = await createClient()
        .from("club_settings")
        .update({
          vote_limit: form.votes,
          vote_limit_custom: form.custom,
          cycle_days: form.days,
          timezone: form.timezone,
          member_invites: form.invites,
        })
        .eq("club_id", club!.id);
      if (error) throw new Error("Não foi possível salvar as configurações.");
      dirty.current = false;
      setSaved(form);
      toast.show({ message: "Configurações salvas" });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  async function applyTheme(themeId: string) {
    if (themeId === activeTheme || isDemo) return;
    const previous = activeTheme;
    setActiveTheme(themeId);
    const write = (value: string) =>
      createClient().from("club_settings").update({ active_theme: value }).eq("club_id", club!.id);
    const { error } = await write(themeId);
    if (error) {
      setActiveTheme(previous);
      showError(new Error("Não foi possível aplicar o tema."));
      return;
    }
    window.dispatchEvent(new Event("club-theme-updated"));
    toast.show({
      message: "Tema do clube atualizado",
      undo: () => {
        setActiveTheme(previous);
        void write(previous).then(({ error: undoError }) => {
          if (undoError) setActiveTheme(themeId);
          else window.dispatchEvent(new Event("club-theme-updated"));
        });
      },
    });
  }

  const canInvite = admin || form.invites;

  return (
    <Page width="sm">
      <PageHeader
        back={`/c/${club.slug}`}
        title="Ajustes do clube"
        subtitle={club.name}
        trailing={
          admin && (
            <Button size="sm" className="h-9 px-4" disabled={!changed} loading={busy && changed} onClick={() => void save()}>
              Salvar
            </Button>
          )
        }
      />

      {loadFailed && <Notice tone="error">Não foi possível carregar as configurações do clube.</Notice>}
      {!admin && <Notice tone="info">Só administradores alteram as configurações do clube.</Notice>}

      {admin && <ClubPictureSettings club={club} />}

      <ListSection
        title="Votação"
        footer="O limite efetivo respeita o teto do plano: 3 jogos no gratuito e 10 no premium."
      >
        <ListRow
          title="Limite personalizado"
          subtitle="Desligado: usa o limite do plano"
          trailing={
            <Switch
              label="Limite personalizado de jogos por pessoa"
              checked={form.custom}
              disabled={locked}
              onCheckedChange={(custom) => patch({ custom })}
            />
          }
        />
        <ListRow
          title="Jogos por pessoa"
          trailing={
            <Stepper
              label="Jogos por pessoa"
              min={1}
              max={10}
              value={form.votes}
              disabled={locked || !form.custom}
              onChange={(votes) => patch({ votes })}
            />
          }
        />
      </ListSection>

      <ListSection title="Ciclo">
        <ListRow
          title="Duração"
          trailing={
            <RowNumber
              label="Duração do ciclo em dias"
              min={7}
              max={90}
              suffix="dias"
              value={form.days}
              disabled={locked}
              onChange={(days) => patch({ days })}
            />
          }
        />
        <ListRow
          title="Fuso horário"
          trailing={
            <RowSelect
              label="Fuso horário"
              disabled={locked}
              value={form.timezone}
              onChange={(event) => patch({ timezone: event.target.value })}
            >
              {TIMEZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {(zone.split("/").pop() || zone).replace("_", " ")}
                </option>
              ))}
            </RowSelect>
          }
        />
      </ListSection>

      <ListSection title="Convites" footer="O limite de membros do clube continua valendo.">
        <ListRow
          title="Membros podem convidar"
          trailing={
            <Switch
              label="Membros podem convidar"
              checked={form.invites}
              disabled={locked}
              onCheckedChange={(invites) => patch({ invites })}
            />
          }
        />
        <ListRow
          leading={<UserPlus className="size-5 text-accent-text" />}
          title={<span className={canInvite ? "text-accent-text" : "text-label-3"}>Criar convite</span>}
          subtitle={admin ? "E ver ou revogar os convites do clube" : undefined}
          href={canInvite ? `/c/${club.slug}/convites` : undefined}
        />
      </ListSection>

      {admin && (
        <ListSection title="Tema do clube" footer="Cada membro pode preferir o próprio tema nos ajustes da conta.">
          {themes
            .filter((theme) => owned.includes(theme.id))
            .map((theme) => (
              <ListRow
                key={theme.id}
                leading={
                  <span aria-hidden className="flex -space-x-1.5">
                    {theme.colors.map((color) => (
                      <span
                        key={color}
                        style={{ background: color }}
                        className="size-5 rounded-full shadow-[0_0_0_1.5px_var(--bg-2)]"
                      />
                    ))}
                  </span>
                }
                title={theme.name}
                selected={theme.id === activeTheme}
                trailing={
                  theme.id === activeTheme && <Check aria-label="Tema ativo" className="size-5 text-accent-text" />
                }
                onClick={() => void applyTheme(theme.id)}
              />
            ))}
        </ListSection>
      )}

      <ListSection>
        <ListRow leading={<UsersRound className="size-5" />} title="Membros" href={`/c/${club.slug}/membros`} />
        <ListRow leading={<Flag className="size-5" />} title="Denúncias e moderação" href={`/c/${club.slug}/moderacao`} />
        <ListRow leading={<ShoppingBag className="size-5" />} title="Loja de temas e premium" href={`/c/${club.slug}/loja`} />
      </ListSection>

      <ArchiveClub />
    </Page>
  );
}
