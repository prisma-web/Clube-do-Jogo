"use client";
import { useEffect, useRef, useState } from "react";
import { secretVotingLabels } from "@clube-do-jogo/domain";
import { Flag, ShoppingBag } from "lucide-react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import { ArchiveClub } from "@/components/club-operations";
import { ClubPictureSettings } from "@/components/club/club-picture-settings";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Notice, RowNumber, Stepper } from "@/components/ui/form";
import { RowSelect } from "@/components/ui/select";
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

const TIMEZONE_OPTIONS = TIMEZONES.map((zone) => ({ value: zone, label: (zone.split("/").pop() || zone).replace("_", " ") }));

type Settings = { votes: number; custom: boolean; days: number; timezone: string; invites: boolean; secret: boolean };
const DEFAULTS: Settings = { votes: 3, custom: false, days: 30, timezone: "America/Fortaleza", invites: true, secret: false };

export default function ClubSettings() {
  const { club } = useClub();
  const { isDemo, showError } = useApp();
  const toast = useToast();
  const [form, setForm] = useState<Settings>(DEFAULTS);
  const [saved, setSaved] = useState<Settings | null>(isDemo ? DEFAULTS : null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askingOpenVotes, setAskingOpenVotes] = useState(false);
  const dirty = useRef(false);
  const clubId = club?.id;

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
            secret: data.secret_voting,
          };
          setForm(stored);
          setSaved(stored);
        }
      });
    return () => {
      active = false;
    };
  }, [clubId, isDemo]);

  if (!club) return null;
  const admin = club.role !== "member";
  const ready = saved !== null;
  const shown = ready || loadFailed;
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
          ...(form.secret !== saved?.secret && { secret_voting: form.secret }),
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

      <div className={shown ? "space-y-6" : "invisible space-y-6"}>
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
        <ListRow
          title={secretVotingLabels.setting}
          subtitle={<span className="block whitespace-normal">{secretVotingLabels.settingDescription}</span>}
          trailing={
            <Switch
              label={secretVotingLabels.setting}
              checked={form.secret}
              disabled={locked}
              onCheckedChange={(secret) => {
                if (!secret && saved?.secret) setAskingOpenVotes(true);
                else patch({ secret });
              }}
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
              options={TIMEZONE_OPTIONS}
              onValueChange={(timezone) => patch({ timezone })}
            />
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
      </ListSection>
      </div>

      <ListSection>
        <ListRow leading={<Flag className="size-5" />} title="Denúncias e moderação" href={`/c/${club.slug}/moderacao`} />
        <ListRow leading={<ShoppingBag className="size-5" />} title="Premium do clube" href={`/c/${club.slug}/loja`} />
      </ListSection>

      <ArchiveClub />

      <Confirm
        open={askingOpenVotes}
        onOpenChange={setAskingOpenVotes}
        title={secretVotingLabels.disableConfirmTitle}
        message={`${secretVotingLabels.disableConfirmMessage} A mudança vale quando você salvar.`}
        confirmLabel={secretVotingLabels.disable}
        destructive
        onConfirm={() => patch({ secret: false })}
      />
    </Page>
  );
}
