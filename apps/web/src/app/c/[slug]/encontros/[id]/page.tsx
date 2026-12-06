"use client";

import { use, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarX2,
  Check,
  CheckCircle2,
  CloudOff,
  Ellipsis,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Video,
  XCircle,
} from "lucide-react";
import {
  RSVP_LABELS,
  leadingMeetingOption,
  meetingActions,
  rsvpReasonSuggested,
  sortMeetingOptions,
} from "@clube-do-jogo/domain/meetings";
import { useClub } from "@/components/club-provider";
import { Conversation } from "@/components/conversation/conversation";
import { ChangedPill, MeetingStatusPill, Pill, RsvpButtons, RsvpPill } from "@/components/meetings/meeting-bits";
import {
  CancelMeetingSheet,
  DecideSheet,
  MeetingEditSheet,
  RsvpReasonSheet,
  SuggestOptionSheet,
} from "@/components/meetings/meeting-sheets";
import { useMeeting } from "@/components/meetings/use-meetings";
import { PersonAvatarStack } from "@/components/person-avatar-stack";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Bubble } from "@/components/ui/bubble";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { ListSection } from "@/components/ui/list";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { BackLink, Page } from "@/components/ui/page";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/use-tab-param";
import {
  MEETING_MODE_LABELS,
  approveMeeting,
  completeMeeting,
  removeMeetingOption,
  type ClubMeeting,
  type ClubMeetingDetail,
  type MeetingOption,
  type RsvpStatus,
} from "@/lib/meetings";
import { shareLink } from "@/lib/share-link";
import { formatDayHeading, formatEventDate, formatEventDateLong, formatEventDistance } from "@/lib/when";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAB_VALUES = ["detalhes", "conversa"] as const;
const TABS = [
  { value: "detalhes", label: "Encontro" },
  { value: "conversa", label: "Conversa" },
] as const;

type Member = ClubMeetingDetail["members"][number];
type Saved = ClubMeeting & { label: string };

function MeetingSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando o encontro">
      <div className="space-y-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-6 w-40 rounded-full" />
      </div>
      <Skeleton className="h-10 w-full rounded-button" />
      <Skeleton className="h-32 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}

export default function MeetingRoute({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { id } = use(params);
  return <MeetingScreen key={id} meetingId={id} />;
}

function MeetingScreen({ meetingId }: { meetingId: string }) {
  const { club } = useClub();
  const list = `/c/${club!.slug}/encontros`;
  const valid = UUID.test(meetingId);
  const query = useMeeting(valid ? meetingId : "00000000-0000-0000-0000-000000000000");
  const detail = valid ? query.data : null;

  const notFound = (
    <EmptyState
      icon={<CalendarX2 />}
      title="Encontro não encontrado"
      message="Ele pode ter sido removido, ou é de outro clube."
      action={<ButtonLink href={list}>Ver encontros</ButtonLink>}
    />
  );
  return (
    <Page>
      <BackLink fallbackHref={list} label="Encontros" />
      {detail ? (
        <MeetingContent detail={detail} query={query} />
      ) : detail === null ? (
        notFound
      ) : query.status === "error" ? (
        <EmptyState
          icon={<CloudOff />}
          title="Não foi possível carregar o encontro"
          message={query.error?.message}
          action={
            <Button variant="tinted" onClick={() => void query.refresh()}>
              Tentar de novo
            </Button>
          }
        />
      ) : (
        <DelayedSkeleton loading fallback={<MeetingSkeleton />} />
      )}
    </Page>
  );
}

function MeetingContent({ detail, query }: { detail: ClubMeetingDetail; query: ReturnType<typeof useMeeting> }) {
  const { meeting } = detail;
  const { supabase, myId, edit, refresh, fail } = query;
  const toast = useToast();
  const [tab, setTab] = useTabParam("aba", TAB_VALUES, "detalhes");
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [suggest, setSuggest] = useState<"time" | "place" | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MeetingOption | null>(null);
  const [reasonFor, setReasonFor] = useState<RsvpStatus | null>(null);
  const [approving, setApproving] = useState(false);
  const undoTo = useRef<{ previous: ClubMeetingDetail["my_rsvp"]; status: RsvpStatus } | null>(null);

  const actions = useMemo(
    () => meetingActions(meeting, { userId: myId, role: detail.my_role }),
    [detail.my_role, meeting, myId],
  );
  const can = (action: (typeof actions)[number]) => actions.includes(action);
  const manager = detail.my_role === "owner" || detail.my_role === "admin";
  const membersById = useMemo(() => new Map(detail.members.map((member) => [member.id, member])), [detail.members]);
  const proposer = meeting.created_by ? membersById.get(meeting.created_by) : undefined;

  const applySaved = (saved: Saved) => {
    edit((current) => ({ ...current, meeting: { ...current.meeting, ...saved } }));
    void refresh();
  };

  const announce = (status: RsvpStatus | null, previous: ClubMeetingDetail["my_rsvp"]) =>
    toast.show({
      message: status ? `Resposta registrada: ${RSVP_LABELS[status]}` : "Resposta removida",
      undo: () =>
        void query.saveRsvp(
          previous?.status ?? null,
          previous?.reason ?? null,
          status ? { status, reason: null, updated_at: "" } : null,
        ),
    });

  const choose = async (status: RsvpStatus) => {
    const previous = detail.my_rsvp;
    if (previous?.status === status) return setReasonFor(status);
    if (!(await query.saveRsvp(status, null, previous))) return;
    if (rsvpReasonSuggested(status)) {
      undoTo.current = { previous, status };
      setReasonFor(status);
    } else announce(status, previous);
  };

  const closeReason = () => {
    setReasonFor(null);
    const pending = undoTo.current;
    undoTo.current = null;
    if (pending) announce(pending.status, pending.previous);
  };

  const approve = async () => {
    setApproving(true);
    try {
      applySaved(await approveMeeting(supabase, meeting.id));
      toast.show({ message: "Proposta aprovada: o clube já pode sugerir datas" });
    } catch (error) {
      fail(error, "Não foi possível aprovar a proposta.");
    } finally {
      setApproving(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}`;
    const result = await shareLink({ title: meeting.label, url });
    if (result === "copied") toast.show({ message: "Link do encontro copiado" });
    if (result === "failed") toast.show({ message: "Não foi possível compartilhar agora.", tone: "error" });
  };

  const menuItems = [
    can("edit") && (
      <MenuItem key="edit" icon={<Pencil />} onSelect={() => setEditOpen(true)}>
        Editar encontro
      </MenuItem>
    ),
    can("complete") && (
      <MenuItem key="done" icon={<CheckCircle2 />} onSelect={() => setCompleteOpen(true)}>
        Marcar como realizado
      </MenuItem>
    ),
    can("cancel") && (
      <MenuItem key="cancel" destructive icon={<XCircle />} onSelect={() => setCancelOpen(true)}>
        {manager ? "Cancelar encontro" : "Retirar proposta"}
      </MenuItem>
    ),
  ].filter(Boolean);

  const options = useMemo(() => sortMeetingOptions(detail.options), [detail.options]);
  const polling = meeting.status === "planning" || meeting.status === "proposed";

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">
            {meeting.label}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <MeetingStatusPill status={meeting.status} />
            <ChangedPill meeting={meeting} />
            <Pill>{MEETING_MODE_LABELS[meeting.mode]}</Pill>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <IconButton label="Compartilhar" onClick={() => void share()}>
            <Share2 />
          </IconButton>
          {menuItems.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton label="Ações do encontro">
                  <Ellipsis />
                </IconButton>
              </MenuTrigger>
              <MenuContent>{menuItems}</MenuContent>
            </Menu>
          )}
        </div>
      </header>

      <TabBar id="meeting-sections" label="Seções do encontro" value={tab} onChange={setTab} options={TABS} className="flex w-full" />

      <TabPanel id="meeting-sections" tabs={TAB_VALUES} value={tab}>
      {tab === "conversa" ? (
        <Conversation
          kind="meeting"
          threadId={meeting.id}
          members={detail.members}
          emptyMessage="Combine os detalhes do encontro por aqui."
          placeholder="Mensagem sobre o encontro"
        />
      ) : (
        <div className="min-h-[50svh] space-y-6">
          {meeting.status === "proposed" && (
            <Notice
              tone="info"
              title={
                proposer ? (
                  <>
                    Proposta de{" "}
                    {proposer.id === myId ? "você" : <PersonLink person={proposer} />}
                  </>
                ) : (
                  "Proposta de um membro"
                )
              }
              action={
                can("approve") ? (
                  <Button size="sm" loading={approving} onClick={() => void approve()}>
                    Aprovar
                  </Button>
                ) : undefined
              }
            >
              {can("approve")
                ? "Aprove para o clube sugerir e votar, ou já decida a data."
                : "Aguardando um administrador aprovar. Enquanto isso, dá para sugerir datas e lugares."}
            </Notice>
          )}
          {meeting.status === "planning" && (
            <Notice tone="info" title="Em planejamento">
              {can("decide")
                ? "Sugira datas e lugares e veja quem pode. Quando quiser, decida a data e o lugar."
                : "Sugira datas e lugares e marque as que você pode. Um administrador decide a data."}
            </Notice>
          )}
          {meeting.status === "cancelled" && (
            <Notice tone="error" title="Encontro cancelado">
              {meeting.cancel_reason || "Nenhum motivo foi informado."}
            </Notice>
          )}

          <ListSection>
            <InfoRow
              icon={<CalendarDays />}
              label="Quando"
              title={meeting.starts_at ? formatEventDateLong(meeting.starts_at) : "Data a definir"}
              detail={
                meeting.starts_at
                  ? meeting.status === "scheduled"
                    ? formatEventDistance(meeting.starts_at)
                    : undefined
                  : polling
                    ? "Vote nas sugestões abaixo."
                    : undefined
              }
              note={
                meeting.status === "scheduled" && meeting.changed_at
                  ? `Alterado ${formatDayHeading(meeting.changed_at).toLowerCase()}. Confira a data e o lugar.`
                  : undefined
              }
            />
            <InfoRow
              icon={meeting.mode === "online" ? <Video /> : <MapPin />}
              label="Onde"
              title={meeting.location_name || (meeting.mode === "online" ? "Online" : "Lugar a definir")}
              link={
                meeting.location_url
                  ? { href: meeting.location_url, label: meeting.mode === "online" ? "Abrir link" : "Abrir mapa" }
                  : undefined
              }
            />
            {meeting.notes && (
              <li className="px-4 py-3">
                <p className="text-footnote font-medium text-label-2">Observações</p>
                <p className="mt-1 whitespace-pre-wrap text-body text-label [overflow-wrap:anywhere]">
                  {meeting.notes}
                </p>
              </li>
            )}
          </ListSection>

          {can("rsvp") && (
            <section aria-label="Sua presença" className="card space-y-3 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-headline text-label">Você vai?</h2>
                {detail.counts.pending > 0 && (
                  <p className="tabular text-subhead text-label-2">{detail.counts.pending} sem resposta</p>
                )}
              </div>
              <RsvpButtons value={detail.my_rsvp?.status ?? null} counts={detail.counts} onChange={(status) => void choose(status)} />
              <div className="flex min-h-11 items-center gap-2">
                <div className="min-w-0 flex-1 text-subhead text-label-2 [overflow-wrap:anywhere]">
                  {!detail.my_rsvp ? (
                    "Responda para o clube se organizar."
                  ) : detail.my_rsvp.reason ? (
                    <Bubble className="w-fit max-w-full text-label">{detail.my_rsvp.reason}</Bubble>
                  ) : (
                    "Sem justificativa."
                  )}
                </div>
                {detail.my_rsvp && (
                  <>
                    <Button
                      variant="plain"
                      size="sm"
                      onClick={async () => {
                        const previous = detail.my_rsvp;
                        if (await query.saveRsvp(null, null, previous)) announce(null, previous);
                      }}
                    >
                      Limpar
                    </Button>
                    <Button variant="plain" size="sm" onClick={() => setReasonFor(detail.my_rsvp!.status)}>
                      {detail.my_rsvp.reason ? "Editar" : "Justificar"}
                    </Button>
                  </>
                )}
              </div>
            </section>
          )}

          {polling && (
            <>
              <OptionList
                title="Datas e horários"
                empty="Nenhuma data sugerida ainda."
                options={options.filter((option) => option.kind === "time")}
                leaderId={leadingMeetingOption(detail.options, "time")?.id}
                members={membersById}
                myId={myId}
                manager={manager}
                canVote={can("vote")}
                onVote={(option) => void query.vote(option)}
                onRemove={setRemoveTarget}
                onSuggest={can("suggest") ? () => setSuggest("time") : undefined}
                suggestLabel="Sugerir data"
              />
              <OptionList
                title={meeting.mode === "online" ? "Onde" : "Lugares"}
                empty="Nenhum lugar sugerido ainda."
                options={options.filter((option) => option.kind === "place")}
                leaderId={leadingMeetingOption(detail.options, "place")?.id}
                members={membersById}
                myId={myId}
                manager={manager}
                canVote={can("vote")}
                onVote={(option) => void query.vote(option)}
                onRemove={setRemoveTarget}
                onSuggest={can("suggest") ? () => setSuggest("place") : undefined}
                suggestLabel="Sugerir lugar"
              />
              {can("decide") && (
                <div className="space-y-1.5">
                  <Button block onClick={() => setDecideOpen(true)}>
                    Decidir data e lugar
                  </Button>
                  <p className="px-4 text-center text-footnote text-label-2">
                    O encontro fica marcado e todo o clube é avisado.
                  </p>
                </div>
              )}
            </>
          )}

          {(meeting.status === "scheduled" || meeting.status === "done" || detail.rsvps.length > 0) && (
            <Attendance detail={detail} myId={myId} />
          )}
        </div>
      )}
      </TabPanel>

      <MeetingEditSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        supabase={supabase}
        meeting={meeting}
        reschedule={can("reschedule")}
        onSaved={(saved) => {
          applySaved(saved);
          toast.show({ message: "Encontro atualizado" });
        }}
      />
      <CancelMeetingSheet
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        supabase={supabase}
        meeting={meeting}
        withdraw={!manager}
        onCancelled={(saved) => {
          applySaved(saved);
          toast.show({ message: manager ? "Encontro cancelado" : "Proposta retirada" });
        }}
      />
      {polling && (
        <>
          <DecideSheet
            open={decideOpen}
            onOpenChange={setDecideOpen}
            supabase={supabase}
            detail={detail}
            onDecided={(saved) => {
              applySaved(saved);
              toast.show({ message: "Encontro marcado: o clube foi avisado" });
            }}
          />
          <SuggestOptionSheet
            kind={suggest}
            onOpenChange={(open) => !open && setSuggest(null)}
            supabase={supabase}
            meeting={meeting}
            onAdded={() => void refresh()}
          />
        </>
      )}
      <RsvpReasonSheet
        status={reasonFor}
        initial={detail.my_rsvp?.reason || ""}
        onOpenChange={(open) => !open && closeReason()}
        onSave={(status, reason) => query.saveRsvp(status, reason.trim() || null, detail.my_rsvp)}
      />
      <Confirm
        open={completeOpen}
        onOpenChange={setCompleteOpen}
        title="Marcar como realizado?"
        message="O encontro vai para o histórico do clube, com a lista de presença."
        confirmLabel="Marcar"
        onConfirm={async () => {
          try {
            applySaved(await completeMeeting(supabase, meeting.id));
            toast.show({ message: "Encontro realizado" });
          } catch (error) {
            fail(error, "Não foi possível concluir o encontro.");
          }
        }}
      />
      <Confirm
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title="Remover esta sugestão?"
        message="Os “posso” marcados nela também somem."
        confirmLabel="Remover"
        destructive
        onConfirm={async () => {
          const target = removeTarget;
          if (!target) return;
          edit((current) => ({ ...current, options: current.options.filter((option) => option.id !== target.id) }));
          try {
            await removeMeetingOption(supabase, target.id);
          } catch (error) {
            fail(error, "Não foi possível remover a sugestão.");
          }
          void refresh();
        }}
      />
    </>
  );
}

function InfoRow({
  icon,
  label,
  title,
  detail,
  note,
  link,
}: {
  icon: React.ReactNode;
  label: string;
  title: string;
  detail?: string;
  note?: string;
  link?: { href: string; label: string };
}) {
  return (
    <li className="flex min-h-[3.75rem] items-center gap-3 px-4 py-2.5">
      <span className="shrink-0 text-label-2 [&_svg]:size-5">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-footnote font-medium text-label-2">{label}</p>
        <p className="text-body text-label [overflow-wrap:anywhere]">
          {title}
          {detail && <span className="text-label-2"> · {detail}</span>}
        </p>
        {note && <p className="mt-0.5 text-footnote text-label-2">{note}</p>}
      </div>
      {link && (
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-button px-2 text-subhead font-medium text-accent-text hover:bg-fill-4"
        >
          {link.label}
          <ExternalLink aria-hidden className="size-4" />
        </a>
      )}
    </li>
  );
}

function OptionList({
  title,
  empty,
  options,
  leaderId,
  members,
  myId,
  manager,
  canVote,
  onVote,
  onRemove,
  onSuggest,
  suggestLabel,
}: {
  title: string;
  empty: string;
  options: MeetingOption[];
  leaderId?: string;
  members: Map<string, Member>;
  myId: string;
  manager: boolean;
  canVote: boolean;
  onVote: (option: MeetingOption) => void;
  onRemove: (option: MeetingOption) => void;
  onSuggest?: () => void;
  suggestLabel: string;
}) {
  return (
    <ListSection
      title={title}
      action={
        onSuggest && (
          <button
            type="button"
            onClick={onSuggest}
            className="hit -my-2 inline-flex min-h-8 items-center gap-1 rounded-button px-2 text-subhead font-medium text-accent-text hover:bg-fill-4"
          >
            <Plus aria-hidden className="size-4" />
            {suggestLabel}
          </button>
        )
      }
    >
      {options.length === 0 && <li className="px-4 py-4 text-subhead text-label-2">{empty}</li>}
      {options.map((option) => {
        const voters = option.voter_ids
          .map((id) => members.get(id))
          .filter((member): member is Member => Boolean(member));
        const leading = option.id === leaderId && option.votes > 0 && options.length > 1;
        const removable = manager || option.proposed_by === myId;
        return (
          <li key={option.id} className="flex min-h-16 items-center gap-2 py-2 pl-4 pr-2">
            <div className="min-w-0 flex-1">
              <p className="text-body text-label [overflow-wrap:anywhere]">
                {option.kind === "time" ? formatEventDate(option.starts_at!) : option.location_name}
              </p>
              <div className="mt-1 flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-subhead text-label-2">
                {voters.length > 0 && <PersonAvatarStack people={voters} max={5} size="size-7" />}
                <span className="tabular whitespace-nowrap">
                  {option.votes === 0
                    ? "Ninguém marcou ainda"
                    : option.votes === 1
                      ? "1 pode"
                      : `${option.votes} podem`}
                </span>
                {leading && <span className="whitespace-nowrap font-medium text-accent-text">· Mais votada</span>}
                {option.location_url && (
                  <a
                    href={option.location_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hit inline-flex items-center gap-1 whitespace-nowrap font-medium text-accent-text"
                  >
                    Abrir link
                    <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={!canVote}
              aria-pressed={option.mine}
              onClick={() => onVote(option)}
              className={cn(
                "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-button px-4 text-subhead transition-[background-color,color,transform] duration-150 press:scale-[0.96] disabled:pointer-events-none disabled:opacity-70",
                option.mine
                  ? "bg-accent-soft font-semibold text-accent-text shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--accent)_55%,transparent)]"
                  : "bg-fill-3 text-label hover:bg-fill-2",
              )}
            >
              <Check aria-hidden className={cn("size-4", !option.mine && "opacity-0")} strokeWidth={2.6} />
              Posso
            </button>
            {removable ? (
              <IconButton label="Remover sugestão" variant="plain" size="sm" onClick={() => onRemove(option)}>
                <Trash2 />
              </IconButton>
            ) : (
              <span className="w-2 shrink-0" aria-hidden />
            )}
          </li>
        );
      })}
    </ListSection>
  );
}

const ATTENDANCE_ORDER: Array<RsvpStatus | "pending"> = ["going", "maybe", "not_going", "pending"];

function Attendance({ detail, myId }: { detail: ClubMeetingDetail; myId: string }) {
  const answers = new Map(detail.rsvps.map((rsvp) => [rsvp.user_id, rsvp]));
  const closed = detail.meeting.status !== "scheduled";
  const rows = detail.members
    .map((member) => ({ member, rsvp: answers.get(member.id) }))
    .filter((row) => !closed || row.rsvp)
    .sort(
      (left, right) =>
        ATTENDANCE_ORDER.indexOf(left.rsvp?.status ?? "pending") -
          ATTENDANCE_ORDER.indexOf(right.rsvp?.status ?? "pending") ||
        left.member.name.localeCompare(right.member.name, "pt-BR"),
    );
  if (!rows.length) return null;
  return (
    <ListSection title="Presença">
      {rows.map(({ member, rsvp }) => (
        <li key={member.id} className="flex min-h-[3.25rem] items-center gap-3 px-4 py-2">
          <PersonAvatar person={member} decorative avatarClassName="size-9 text-[11px]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body text-label">
              <PersonLink person={member} />
              {member.id === myId && <span className="text-label-2"> (você)</span>}
            </p>
            {rsvp?.reason && (
              <Bubble className="mt-1 w-fit max-w-full text-subhead text-label [overflow-wrap:anywhere]">{rsvp.reason}</Bubble>
            )}
          </div>
          {rsvp ? (
            <RsvpPill status={rsvp.status} />
          ) : (
            <span className="shrink-0 text-subhead text-label-2">Sem resposta</span>
          )}
        </li>
      ))}
    </ListSection>
  );
}
