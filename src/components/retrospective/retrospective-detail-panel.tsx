'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Flame,
  Gamepad2,
  Heart,
  Lock,
  MessageCircle,
  NotebookPen,
  Route,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  Vote,
  X,
} from 'lucide-react';
import {
  gameCoverUrl,
  progressStatusLabels,
  ratingCriterionLabels,
  retrospectiveHighlightLabels,
  retrospectiveRatingCriteria,
  voteChoiceLabels,
  voteReasonLabel,
  type RatingDetails,
  type RatingScale,
  type RetrospectiveAffinity,
  type RetrospectiveHighlight,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
  type RetrospectiveYearData,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { CoverImage, formatCount, formatRating, memberName, MemberPicker, pairAffinity, SectionTitle } from './retrospective-shared';

interface RetrospectiveDetailPanelProps {
  data: RetrospectiveYearData;
  stage: RetrospectiveStage | null;
  scope: RetrospectiveScope;
  personal: RetrospectivePersonalSummary | null;
  compare: RetrospectivePersonalSummary | null;
  scale: RatingScale;
  onSelectStage: (month: string | null) => void;
  onSelectMember: (id: string) => void;
  onSelectCompare: (id: string | null) => void;
}

const voteChoiceOrder: Record<RetrospectiveStage['voteEra'], VoteChoice[]> = {
  legacy: ['would_play'],
  binary: ['would_play', 'would_not_play'],
  ternary: ['would_play', 'neutral', 'would_not_play'],
};

const voteBarClass: Record<VoteChoice, string> = {
  would_play: 'bg-emerald-400',
  neutral: 'bg-zinc-500',
  would_not_play: 'bg-red-400',
};

function highlightText(highlight: RetrospectiveHighlight, stage: RetrospectiveStage | undefined, scale: RatingScale) {
  if (!stage) return { value: highlight.valueLabel, detail: highlight.detail };
  if (highlight.kind === 'top_rated' && stage.averageRating !== null) {
    return { value: formatRating(stage.averageRating, scale), detail: highlight.detail };
  }
  if (highlight.kind === 'most_divisive' && stage.ratingStdDev !== null) {
    const ratings = stage.members.flatMap(member => member.rating === null ? [] : [member.rating]);
    return {
      value: `±${formatRating(stage.ratingStdDev, scale)}`,
      detail: ratings.length ? `Notas de ${formatRating(Math.min(...ratings), scale)} a ${formatRating(Math.max(...ratings), scale)}` : highlight.detail,
    };
  }
  return { value: highlight.valueLabel, detail: highlight.detail };
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('rounded-3xl border border-white/8 bg-white/[0.025] p-4 sm:p-5', className)}>{children}</section>;
}

function StatTile({ icon: Icon, label, value, tone = 'text-violet-300' }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/6 bg-black/20 p-3">
      <Icon className={cn('size-4', tone)} />
      <strong className="mt-2 block truncate text-lg font-black tabular-nums text-zinc-100">{value}</strong>
      <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
    </div>
  );
}

function PrivateNotice({ name }: { name: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-white/8 bg-black/20 p-3.5 text-xs leading-relaxed text-zinc-400">
      <Lock className="mt-0.5 size-4 shrink-0 text-zinc-500" />
      <p>As anotações do diário e as recompensas desbloqueadas de {name} são privadas. Só a própria pessoa consegue vê-las.</p>
    </div>
  );
}

function SelfOnlyBadge() {
  return <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-violet-200"><Lock className="size-2.5" />Só você vê</span>;
}

function HighlightsSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.highlights.length) return null;
  const stagesByMonth = new Map(data.stages.map(stage => [stage.month, stage]));
  return (
    <Card>
      <SectionTitle icon={Trophy}>Destaques do ano</SectionTitle>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
        {data.highlights.map(highlight => {
          const text = highlightText(highlight, stagesByMonth.get(highlight.month), scale);
          return (
            <button key={highlight.kind} type="button" onClick={() => onSelectStage(highlight.month)} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/6 bg-black/20 p-2.5 text-left outline-none transition hover:border-violet-400/30 focus-visible:ring-2 focus-visible:ring-violet-400">
              <span className="block h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-900"><CoverImage src={gameCoverUrl(highlight.coverUrl)} alt="" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-wider text-violet-300">{retrospectiveHighlightLabels[highlight.kind]}</span>
                <span className="mt-0.5 block truncate text-sm font-extrabold text-zinc-100">{highlight.gameTitle}</span>
                <span className="mt-0.5 block truncate text-[11px] font-bold text-zinc-500"><strong className="text-zinc-300">{text.value}</strong> · {text.detail}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function CriteriaLeadersSection({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  if (!data.criteriaLeaders.length) return null;
  return (
    <Card>
      <SectionTitle icon={Award}>Campeões por critério</SectionTitle>
      <ul className="space-y-2">
        {data.criteriaLeaders.map(leader => (
          <li key={leader.criterion}>
            <button type="button" onClick={() => onSelectStage(leader.month)} className="w-full rounded-xl px-1 py-1.5 text-left outline-none transition hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-violet-400">
              <span className="flex items-baseline justify-between gap-3 text-xs">
                <span className="min-w-0 truncate"><strong className="font-black text-zinc-200">{ratingCriterionLabels[leader.criterion]}</strong><span className="text-zinc-500"> · {leader.gameTitle}</span></span>
                <strong className="shrink-0 tabular-nums text-violet-200">{formatRating(leader.average, scale)}</strong>
              </span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-zinc-800"><span className="block h-full rounded-full bg-violet-400" style={{ width: `${Math.min(100, leader.average * 10)}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ClubOverview({ data, scale, onSelectStage }: { data: RetrospectiveYearData; scale: RatingScale; onSelectStage: (month: string) => void }) {
  return (
    <div className="space-y-4">
      <HighlightsSection data={data} scale={scale} onSelectStage={onSelectStage} />
      <CriteriaLeadersSection data={data} scale={scale} onSelectStage={onSelectStage} />
      <Card>
        <SectionTitle icon={Sparkles}>Créditos do ano</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <StatTile icon={CheckCircle2} tone="text-emerald-400" label="Zeradas" value={formatCount(data.totalFinishes)} />
          <StatTile icon={Clock3} tone="text-sky-400" label="Horas estimadas" value={`${formatCount(data.totalEstimatedHours)} h`} />
          <StatTile icon={MessageCircle} label="Comentários" value={formatCount(data.totalComments)} />
          <StatTile icon={Flame} tone="text-amber-400" label="Reações" value={formatCount(data.totalReactions)} />
        </div>
      </Card>
    </div>
  );
}

function AffinityCard({ title, icon: Icon, affinity, active, onSelect }: { title: string; icon: React.ComponentType<{ className?: string }>; affinity: RetrospectiveAffinity; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onSelect(affinity.profile.id)} className={cn('flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-violet-400', active ? 'border-sky-400/35 bg-sky-400/10' : 'border-white/6 bg-black/20 hover:border-white/15')}>
      <Avatar src={affinity.profile.avatar_url} crop={affinity.profile.avatar_crop} name={affinity.profile.name} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-zinc-500"><Icon className="size-3" />{title}</span>
        <span className="block truncate text-sm font-extrabold text-zinc-100">{memberName(affinity.profile)}</span>
        <span className="block text-[11px] font-bold text-zinc-500">{affinity.affinityPercent}% · {affinity.commonGames} em comum</span>
      </span>
    </button>
  );
}

function CompareSection({ data, personal, compare, onSelectCompare }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary; compare: RetrospectivePersonalSummary | null; onSelectCompare: (id: string | null) => void }) {
  const others = data.members.filter(member => member.id !== personal.profile.id);
  const affinity = compare ? pairAffinity(personal, compare) : null;
  return (
    <Card>
      <SectionTitle icon={Users}>Comparar com</SectionTitle>
      <div className="flex flex-wrap items-center gap-2">
        <MemberPicker members={others} selectedId={compare?.profile.id ?? null} onSelect={id => onSelectCompare(id === compare?.profile.id ? null : id)} label="Comparar com" />
        {compare && <button type="button" onClick={() => onSelectCompare(null)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-zinc-500 hover:text-zinc-200"><X className="size-3.5" />Limpar</button>}
      </div>
      {compare && (
        <div className="mt-3 rounded-2xl border border-sky-400/25 bg-sky-400/10 p-3.5">
          {affinity ? (
            <p className="text-sm font-bold text-zinc-200"><strong className="text-2xl font-black tabular-nums text-sky-200">{affinity.affinityPercent}%</strong> de afinidade com {memberName(compare.profile)} · {affinity.commonGames} jogos avaliados em comum</p>
          ) : (
            <p className="text-sm font-bold text-zinc-400">Ainda faltam notas em comum com {memberName(compare.profile)} para calcular a afinidade.</p>
          )}
        </div>
      )}
      {(personal.tasteTwin || personal.tasteNemesis) && (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
          {personal.tasteTwin && <AffinityCard title="Alma gêmea" icon={Heart} affinity={personal.tasteTwin} active={compare?.profile.id === personal.tasteTwin.profile.id} onSelect={onSelectCompare} />}
          {personal.tasteNemesis && <AffinityCard title="Nêmesis" icon={Swords} affinity={personal.tasteNemesis} active={compare?.profile.id === personal.tasteNemesis.profile.id} onSelect={onSelectCompare} />}
        </div>
      )}
    </Card>
  );
}

function PrivateSection({ personal }: { personal: RetrospectivePersonalSummary }) {
  if (!personal.isSelf) {
    return <Card><SectionTitle icon={Lock}>Diário e recompensas</SectionTitle><PrivateNotice name={memberName(personal.profile)} /></Card>;
  }
  const rewards = personal.privateRewardsUnlocked ?? [];
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2"><SectionTitle icon={Lock}>Diário e recompensas</SectionTitle><SelfOnlyBadge /></div>
      <div className="grid grid-cols-2 gap-2.5">
        <StatTile icon={NotebookPen} label="Anotações" value={formatCount(personal.privateNotesCount ?? 0)} />
        <StatTile icon={Sparkles} tone="text-amber-400" label="Recompensas" value={formatCount(rewards.length)} />
      </div>
      {rewards.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {rewards.map(reward => <li key={reward.id} className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-200"><Sparkles className="size-3" />{reward.name}</li>)}
        </ul>
      )}
    </Card>
  );
}

function PersonalOverview({ data, personal, compare, scale, onSelectStage, onSelectMember, onSelectCompare }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary; compare: RetrospectivePersonalSummary | null; scale: RatingScale; onSelectStage: (month: string) => void; onSelectMember: (id: string) => void; onSelectCompare: (id: string | null) => void }) {
  const outlier = personal.biggestOutlier;
  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle icon={Route}>Jornada de</SectionTitle>
        <MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label="Jornada de" />
      </Card>
      <CompareSection data={data} personal={personal} compare={compare} onSelectCompare={onSelectCompare} />
      <Card>
        <SectionTitle icon={Gamepad2}>Save do ano</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <StatTile icon={CheckCircle2} tone="text-emerald-400" label="Finalizados" value={`${personal.finishedCount}/${personal.totalCycles}`} />
          <StatTile icon={Flame} tone="text-amber-400" label="Maior sequência" value={`${personal.longestStreak} ${personal.longestStreak === 1 ? 'ciclo' : 'ciclos'}`} />
          <StatTile icon={Clock3} tone="text-sky-400" label="Horas estimadas" value={`${formatCount(personal.estimatedHours)} h`} />
          <StatTile icon={Star} label="Nota média" value={personal.averageRating === null ? '–' : formatRating(personal.averageRating, scale)} />
        </div>
        {personal.gotyPersonalPicks.length > 0 && (
          <div className="mt-4">
            <span className="mb-2 block text-[10px] font-black uppercase tracking-wider text-zinc-500">Seu GOTY</span>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {personal.gotyPersonalPicks.slice(0, 6).map(pick => (
                <li key={pick.categoryName} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-white/6 bg-black/20 p-2">
                  <span className="block h-11 w-8 shrink-0 overflow-hidden rounded-md bg-zinc-900"><CoverImage src={gameCoverUrl(pick.imageUrl)} alt="" /></span>
                  <span className="min-w-0"><span className="block truncate text-[10px] font-bold text-zinc-500">{pick.categoryName}</span><span className="block truncate text-xs font-extrabold text-zinc-200">{pick.gameTitle}</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
      {outlier && (
        <button type="button" onClick={() => onSelectStage(outlier.month)} className="block w-full rounded-3xl border border-amber-400/25 bg-amber-400/10 p-4 text-left outline-none transition hover:border-amber-400/40 focus-visible:ring-2 focus-visible:ring-violet-400 sm:p-5">
          <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-300"><BarChart3 className="size-3.5" />Fora da curva</span>
          <strong className="mt-1.5 block truncate text-base font-black text-zinc-100">{outlier.gameTitle}</strong>
          <span className="mt-1 block text-xs font-bold text-zinc-400">Nota {formatRating(outlier.myRating, scale)} contra média {formatRating(outlier.clubAverage, scale)} do clube ({outlier.delta > 0 ? '+' : '−'}{formatRating(Math.abs(outlier.delta), scale)})</span>
        </button>
      )}
      <PrivateSection personal={personal} />
    </div>
  );
}

function StageHero({ stage }: { stage: RetrospectiveStage }) {
  const backdrop = stage.game.screenshot_urls?.[0] || gameCoverUrl(stage.game.image_url);
  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/8 bg-zinc-950">
      <img src={backdrop} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-105 object-cover opacity-45 blur-[2px]" />
      <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/75 to-zinc-950/10" />
      <div className="relative flex items-end gap-4 p-4 pt-16 sm:p-5 sm:pt-20">
        <span className="block aspect-[3/4] w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 shadow-2xl sm:w-24"><CoverImage src={gameCoverUrl(stage.game.image_url)} alt={stage.game.title} /></span>
        <div className="min-w-0 flex-1 pb-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Ciclo de {stage.label}</span>
            {stage.status === 'active' && <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/20 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-violet-200"><span className="size-1.5 rounded-full bg-violet-300 motion-safe:animate-pulse" />Em andamento</span>}
          </div>
          <h2 className="mt-1 line-clamp-2 text-xl font-black leading-tight text-zinc-50 sm:text-2xl">{stage.game.title}</h2>
          <Link href={`/jogos/${stage.game.id}`} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-black/30 px-3 text-xs font-extrabold text-zinc-200 transition hover:text-white"><ExternalLink className="size-3.5" />Ver jogo</Link>
        </div>
      </div>
    </div>
  );
}

function VoteBlock({ stage }: { stage: RetrospectiveStage }) {
  const choices = voteChoiceOrder[stage.voteEra];
  const total = Math.max(1, choices.reduce((sum, choice) => sum + stage.voteCounts[choice], 0));
  return (
    <Card>
      <SectionTitle icon={Vote}>Como chegou aqui</SectionTitle>
      {stage.voteEra === 'legacy' ? (
        <p className="text-sm font-bold text-zinc-300"><strong className="text-2xl font-black tabular-nums text-violet-200">{formatCount(stage.voteCounts.would_play || stage.voteTotal)}</strong> {(stage.voteCounts.would_play || stage.voteTotal) === 1 ? 'voto' : 'votos'} de apoio</p>
      ) : (
        <ul className="space-y-2">
          {choices.map(choice => (
            <li key={choice}>
              <span className="flex items-baseline justify-between text-xs font-bold"><span className="text-zinc-300">{voteChoiceLabels[choice]}</span><span className="tabular-nums text-zinc-500">{formatCount(stage.voteCounts[choice])}</span></span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-800"><span className={cn('block h-full rounded-full', voteBarClass[choice])} style={{ width: `${(stage.voteCounts[choice] / total) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
      {stage.runnerUpTitle && <p className="mt-3 text-xs font-bold text-zinc-500">Bateu na trave: <span className="text-zinc-300">{stage.runnerUpTitle}</span></p>}
    </Card>
  );
}

function PlayersBlock({ stage, scale }: { stage: RetrospectiveStage; scale: RatingScale }) {
  const players = stage.members.filter(member => member.status !== 'not_started');
  return (
    <Card>
      <SectionTitle icon={Users}>Quem jogou · {stage.finishersCount} de {stage.memberCount} zeraram</SectionTitle>
      {players.length ? (
        <ul className="flex flex-wrap gap-2">
          {players.map(member => (
            <li key={member.profile.id} className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-black/20 py-1 pl-1 pr-2.5 text-xs font-bold">
              <Avatar src={member.profile.avatar_url} crop={member.profile.avatar_crop} name={member.profile.name} className="size-7 text-[9px]" />
              <span className="max-w-24 truncate text-zinc-200">{memberName(member.profile)}</span>
              {member.status === 'finished' ? <CheckCircle2 aria-label="Finalizou" className="size-3.5 text-emerald-400" /> : <span className="text-[10px] text-amber-300">{progressStatusLabels.started}</span>}
              {member.rating !== null && <span className="inline-flex items-center gap-0.5 tabular-nums text-violet-200"><Star className="size-3 fill-current" />{formatRating(member.rating, scale)}</span>}
              {member.favorite && <Heart aria-label="Favorito" className="size-3 fill-current text-pink-400" />}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-zinc-500">Ninguém registrou progresso neste ciclo.</p>}
    </Card>
  );
}

function CriteriaBlock({ stage, personalDetails, personalName, scale }: { stage: RetrospectiveStage; personalDetails: RatingDetails | null; personalName: string | null; scale: RatingScale }) {
  const hasClub = retrospectiveRatingCriteria.some(criterion => stage.criteriaAverages[criterion] !== undefined);
  const hasPersonal = Boolean(personalDetails && retrospectiveRatingCriteria.some(criterion => personalDetails[criterion] != null));
  return (
    <Card>
      <SectionTitle icon={BarChart3}>Critérios</SectionTitle>
      {hasClub || hasPersonal ? (
        <>
          {personalName && hasPersonal && <p className="mb-2 flex gap-3 text-[10px] font-bold text-zinc-500"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-sky-400" />{personalName}</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-violet-400" />Clube</span></p>}
          <ul className="space-y-2.5">
            {retrospectiveRatingCriteria.map(criterion => {
              const club = stage.criteriaAverages[criterion];
              const mine = personalDetails?.[criterion] ?? undefined;
              return (
                <li key={criterion}>
                  <span className="flex items-baseline justify-between gap-2 text-xs font-bold">
                    <span className="text-zinc-300">{ratingCriterionLabels[criterion]}</span>
                    <span className="tabular-nums text-zinc-500">
                      {mine !== undefined && <span className="text-sky-200">{formatRating(mine, scale)}</span>}
                      {mine !== undefined && club !== undefined && ' · '}
                      {club !== undefined && <span className="text-violet-200">{formatRating(club, scale)}</span>}
                    </span>
                  </span>
                  {mine !== undefined && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-800"><span className="block h-full rounded-full bg-sky-400" style={{ width: `${Math.min(100, mine * 10)}%` }} /></span>}
                  {club !== undefined && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-zinc-800"><span className="block h-full rounded-full bg-violet-400" style={{ width: `${Math.min(100, club * 10)}%` }} /></span>}
                </li>
              );
            })}
          </ul>
        </>
      ) : <p className="text-sm text-zinc-500">Ninguém detalhou os critérios deste jogo.</p>}
    </Card>
  );
}

function TimelineBlock({ stage }: { stage: RetrospectiveStage }) {
  return (
    <Card>
      <SectionTitle icon={MessageCircle}>Fogueira do ciclo</SectionTitle>
      <div className="grid grid-cols-3 gap-2.5">
        <StatTile icon={MessageCircle} label="Comentários" value={formatCount(stage.commentsCount)} />
        <StatTile icon={Flame} tone="text-amber-400" label="Reações" value={formatCount(stage.reactionsCount)} />
        <div className="min-w-0 rounded-2xl border border-white/6 bg-black/20 p-3">
          <span className="block h-4 text-base leading-4">{stage.topReaction?.emoji ?? <Sparkles className="size-4 text-zinc-600" />}</span>
          <strong className="mt-2 block truncate text-lg font-black tabular-nums text-zinc-100">{stage.topReaction ? `×${stage.topReaction.count}` : '–'}</strong>
          <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-zinc-500">Mais usada</span>
        </div>
      </div>
      {stage.reward && (
        <div className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <div className="min-w-0"><strong className="block text-sm font-black text-amber-100">{stage.reward.name}</strong>{stage.reward.description && <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{stage.reward.description}</p>}</div>
        </div>
      )}
    </Card>
  );
}

function PersonalStageBlock({ stage, personal, compare, scale }: { stage: RetrospectiveStage; personal: RetrospectivePersonalSummary; compare: RetrospectivePersonalSummary | null; scale: RatingScale }) {
  const mine = personal.stages.find(item => item.month === stage.month);
  const theirs = compare?.stages.find(item => item.month === stage.month) ?? null;
  const name = memberName(personal.profile);
  return (
    <Card>
      <div className="mb-3 flex items-center gap-2.5">
        <Avatar src={personal.profile.avatar_url} crop={personal.profile.avatar_crop} name={personal.profile.name} className="size-8 text-[10px]" />
        <strong className="min-w-0 flex-1 truncate text-sm font-black text-zinc-100">{personal.isSelf ? 'Sua passagem' : `Passagem de ${name}`}</strong>
      </div>
      <dl className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-2xl border border-white/6 bg-black/20 p-3"><dt className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Status</dt><dd className="mt-1 font-extrabold text-zinc-200">{progressStatusLabels[mine?.status ?? 'not_started']}</dd></div>
        <div className="rounded-2xl border border-white/6 bg-black/20 p-3"><dt className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Nota</dt><dd className="mt-1 font-extrabold tabular-nums text-zinc-200">{mine?.rating == null ? '–' : formatRating(mine.rating, scale)}{mine?.clubAverageRating != null && <span className="font-bold text-zinc-500"> · clube {formatRating(mine.clubAverageRating, scale)}</span>}</dd></div>
        <div className="col-span-2 rounded-2xl border border-white/6 bg-black/20 p-3"><dt className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Voto</dt><dd className="mt-1 font-extrabold text-zinc-200">{mine?.myVote ? voteChoiceLabels[mine.myVote] : 'Sem voto registrado'}{mine?.myVote === 'would_not_play' && <span className="font-bold text-zinc-500"> · {voteReasonLabel(mine.myVoteReason)}</span>}</dd></div>
        {compare && <div className="col-span-2 flex items-center gap-2.5 rounded-2xl border border-sky-400/25 bg-sky-400/10 p-3"><Avatar src={compare.profile.avatar_url} crop={compare.profile.avatar_crop} name={compare.profile.name} className="size-7 text-[9px]" /><span className="min-w-0 flex-1 truncate font-bold text-zinc-300">{memberName(compare.profile)}: {progressStatusLabels[theirs?.status ?? 'not_started']}</span><strong className="tabular-nums text-sky-200">{theirs?.rating == null ? '–' : formatRating(theirs.rating, scale)}</strong></div>}
      </dl>
      <div className="mt-3">
        {personal.isSelf ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/6 bg-black/20 p-3 text-xs font-bold text-zinc-300">
            <span className="inline-flex items-center gap-2"><NotebookPen className="size-4 text-violet-300" />{formatCount(mine?.notesCount ?? 0)} {(mine?.notesCount ?? 0) === 1 ? 'anotação' : 'anotações'} no diário</span>
            <SelfOnlyBadge />
          </div>
        ) : <PrivateNotice name={name} />}
      </div>
    </Card>
  );
}

function StageDetail({ stage, scope, personal, compare, scale, onBack }: { stage: RetrospectiveStage; scope: RetrospectiveScope; personal: RetrospectivePersonalSummary | null; compare: RetrospectivePersonalSummary | null; scale: RatingScale; onBack: () => void }) {
  const isPersonal = scope === 'personal' && personal;
  const personalDetails = isPersonal ? personal.stages.find(item => item.month === stage.month)?.ratingDetails ?? null : null;
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-xs font-extrabold text-zinc-400 transition hover:text-zinc-100"><ArrowLeft className="size-4" />Voltar ao ano</button>
      <StageHero stage={stage} />
      {stage.gameChange && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3.5">
          <Route className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <p className="text-xs leading-relaxed text-zinc-300"><strong className="block text-sm font-black text-amber-100">Desvio de rota</strong>{stage.gameChange.previousTitle ? <>O ciclo começou com <strong>{stage.gameChange.previousTitle}</strong> e trocou de jogo no caminho.</> : 'O jogo deste ciclo foi trocado no caminho.'}</p>
        </div>
      )}
      {isPersonal && <PersonalStageBlock stage={stage} personal={personal} compare={compare} scale={scale} />}
      <VoteBlock stage={stage} />
      <PlayersBlock stage={stage} scale={scale} />
      <CriteriaBlock stage={stage} personalDetails={personalDetails} personalName={isPersonal ? memberName(personal.profile) : null} scale={scale} />
      <TimelineBlock stage={stage} />
    </div>
  );
}

export function RetrospectiveDetailPanel({ data, stage, scope, personal, compare, scale, onSelectStage, onSelectMember, onSelectCompare }: RetrospectiveDetailPanelProps) {
  if (stage) return <StageDetail stage={stage} scope={scope} personal={personal} compare={compare} scale={scale} onBack={() => onSelectStage(null)} />;
  if (scope === 'personal' && personal) {
    return <PersonalOverview data={data} personal={personal} compare={compare} scale={scale} onSelectStage={onSelectStage} onSelectMember={onSelectMember} onSelectCompare={onSelectCompare} />;
  }
  return <ClubOverview data={data} scale={scale} onSelectStage={onSelectStage} />;
}
