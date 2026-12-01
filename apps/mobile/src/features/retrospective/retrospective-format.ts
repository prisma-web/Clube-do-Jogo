import {
  progressStatusLabels,
  ratingForScale,
  type ProgressStatus,
  type Profile,
  type RatingScale,
  type RetrospectiveAffinity,
  type RetrospectiveAffinityRole,
  type RetrospectiveComparisonTarget,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
  type RetrospectiveVoteEra,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { formatRatingValue } from '@/lib/format';

export type RetrospectiveView = 'club' | 'personal' | 'card';

export const retrospectiveViewParams: Readonly<Record<RetrospectiveView, string>> = {
  club: 'clube',
  personal: 'pessoal',
  card: 'cartao',
};

export const retrospectiveVoteEraLabels: Readonly<Record<RetrospectiveVoteEra, string>> = {
  legacy: 'Voto simples',
  binary: 'Jogaria ou não',
  ternary: 'Três escolhas',
};

export function parseRetrospectiveView(value: string | undefined): RetrospectiveView | undefined {
  if (value === 'card' || value === 'cartao') return 'card';
  const entry = Object.entries(retrospectiveViewParams).find(([, param]) => param === value);
  return entry ? entry[0] as RetrospectiveView : undefined;
}

export function formatScore(value: number, scale: RatingScale): string {
  return formatRatingValue(Math.round(ratingForScale(value, scale) * 10) / 10);
}

export function formatSignedScore(value: number, scale: RatingScale): string {
  const formatted = formatScore(Math.abs(value), scale);
  return value > 0 ? `+${formatted}` : value < 0 ? `-${formatted}` : formatted;
}

export function stageMonthTag(stage: Pick<RetrospectiveStage, 'shortMonth' | 'month'>): string {
  return `${stage.shortMonth}/${stage.month.slice(0, 4)}`;
}

export function formatHours(hours: number): string {
  return `${Math.round(hours).toLocaleString('pt-BR')} h`;
}

export function statusIcon(status: ProgressStatus): 'checkmark-circle' | 'play-circle' | 'ellipse-outline' {
  if (status === 'finished') return 'checkmark-circle';
  return status === 'started' ? 'play-circle' : 'ellipse-outline';
}

export interface TrailNodeLayout {
  x: number;
  y: number;
}

export interface TrailSegmentLayout {
  left: number;
  top: number;
  length: number;
  angle: string;
}

const TRAIL_COLUMNS = [0.2, 0.5, 0.8, 0.5] as const;

export function trailNodes(count: number, width: number, rowHeight: number, inset: number, top: number): TrailNodeLayout[] {
  const usable = Math.max(0, width - inset * 2);
  return Array.from({ length: count }, (_, index) => ({
    x: inset + usable * TRAIL_COLUMNS[index % TRAIL_COLUMNS.length],
    y: top + rowHeight * index + rowHeight / 2,
  }));
}

export function trailSegment(from: TrailNodeLayout, to: TrailNodeLayout, thickness: number): TrailSegmentLayout {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return {
    left: (from.x + to.x) / 2 - length / 2,
    top: (from.y + to.y) / 2 - thickness / 2,
    length,
    angle: `${Math.atan2(dy, dx)}rad`,
  };
}

export const RETROSPECTIVE_SEASON_BADGE = 'Até 31 jan 2027';
export const RETROSPECTIVE_SEASON_HINT = 'Disponível até 31 jan 2027';

export function firstName(profile: Pick<Profile, 'name'>): string {
  return profile.name?.split(' ')[0] || 'Membro';
}

export function formatAverage(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function formatRank(rank: number, total: number): string {
  return `${rank}º de ${total}`;
}

export function barPercent(value: number, max = 10): number {
  return max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
}

export function staggerDelay(index: number, reduceMotion: boolean): number {
  return reduceMotion ? 0 : Math.min(Math.max(0, index), 8) * 50;
}

export function retrospectiveCompareParam(target: RetrospectiveComparisonTarget): string | null {
  if (target.kind === 'club') return 'clube';
  return target.kind === 'member' ? target.memberId : null;
}

export function effectiveComparison(
  target: RetrospectiveComparisonTarget,
  personalId: string | null,
  personalByUserId: Readonly<Record<string, RetrospectivePersonalSummary>>,
): RetrospectiveComparisonTarget {
  if (!personalId || !personalByUserId[personalId]) return { kind: 'none' };
  if (target.kind === 'member' && (target.memberId === personalId || !personalByUserId[target.memberId])) return { kind: 'none' };
  return target;
}

export type RetrospectiveAffinityContext = RetrospectiveAffinityRole | 'compare';

export const RETROSPECTIVE_FURTHEST_STILL_CLOSE_NOTE = 'Mesmo sendo o mais diferente do grupo, vocês ainda concordaram bastante nas notas.';

export function affinityContextNote(role: RetrospectiveAffinityContext, affinity: Pick<RetrospectiveAffinity, 'affinityPercent'>): string | null {
  if (role === 'furthest' && affinity.affinityPercent >= 85) return RETROSPECTIVE_FURTHEST_STILL_CLOSE_NOTE;
  if (role === 'closest') return 'De todos os membros, é com essa pessoa que as notas mais batem.';
  if (role === 'furthest') return 'De todos os membros, é com essa pessoa que as notas menos batem.';
  return null;
}

export type RetrospectiveKpiId = 'cycles' | 'finished' | 'hours' | 'comments';

export interface RetrospectiveKpiEntry {
  month: string;
  gameTitle: string;
  coverUrl: string | null;
  value: string;
}

export interface RetrospectiveKpi {
  id: RetrospectiveKpiId;
  label: string;
  value: string;
  description: string;
  entries: RetrospectiveKpiEntry[];
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function retrospectiveKpis(data: RetrospectiveYearData, member: RetrospectivePersonalSummary | null): RetrospectiveKpi[] {
  if (member) {
    const subject = member.isSelf ? 'você' : firstName(member.profile);
    const entry = (stage: RetrospectivePersonalSummary['stages'][number], value: string): RetrospectiveKpiEntry => ({
      month: stage.month,
      gameTitle: stage.game.title,
      coverUrl: stage.game.image_url,
      value,
    });
    const finished = member.stages.filter(stage => stage.status === 'finished');
    return [
      {
        id: 'cycles',
        label: 'Ciclos',
        value: String(member.totalCycles),
        description: `Cada mês com jogo do clube é um ciclo. O status mostra até onde ${subject} chegou em cada um.`,
        entries: member.stages.map(stage => entry(stage, progressStatusLabels[stage.status])),
      },
      {
        id: 'finished',
        label: 'Zerados',
        value: String(member.finishedCount),
        description: `Jogos do mês que ${subject} marcou como zerado.`,
        entries: finished.map(stage => entry(stage, progressStatusLabels.finished)),
      },
      {
        id: 'hours',
        label: 'Horas',
        value: formatHours(member.estimatedHours),
        description: 'Estimativa: soma da duração média de cada jogo zerado.',
        entries: finished.filter(stage => stage.game.duration_hours > 0).map(stage => entry(stage, formatHours(stage.game.duration_hours))),
      },
      {
        id: 'comments',
        label: 'Comentários',
        value: String(member.commentsCount),
        description: `Comentários que ${subject} deixou na timeline de cada jogo do mês.`,
        entries: member.stages.filter(stage => stage.commentsCount > 0).map(stage => entry(stage, countLabel(stage.commentsCount, 'comentário', 'comentários'))),
      },
    ];
  }
  const entry = (stage: RetrospectiveStage, value: string): RetrospectiveKpiEntry => ({
    month: stage.month,
    gameTitle: stage.game.title,
    coverUrl: stage.game.image_url,
    value,
  });
  const finished = data.stages.filter(stage => stage.finishersCount > 0);
  return [
    {
      id: 'cycles',
      label: 'Ciclos',
      value: String(data.stages.length),
      description: 'Cada mês com jogo do clube é um ciclo do mapa.',
      entries: data.stages.map(stage => entry(stage, `${stage.finishersCount}/${stage.memberCount} zeraram`)),
    },
    {
      id: 'finished',
      label: 'Zeradas',
      value: String(data.totalFinishes),
      description: 'Soma de quantos membros zeraram o jogo de cada ciclo.',
      entries: finished.map(stage => entry(stage, countLabel(stage.finishersCount, 'zerou', 'zeraram'))),
    },
    {
      id: 'hours',
      label: 'Horas',
      value: formatHours(data.totalEstimatedHours),
      description: 'Estimativa: duração média de cada jogo vezes quantos membros o zeraram.',
      entries: finished
        .filter(stage => stage.game.duration_hours > 0)
        .map(stage => entry(stage, `${formatHours(stage.finishersCount * stage.game.duration_hours)} · ${stage.finishersCount} × ${formatHours(stage.game.duration_hours)}`)),
    },
    {
      id: 'comments',
      label: 'Comentários',
      value: String(data.totalComments),
      description: 'Comentários na timeline de cada jogo do mês.',
      entries: data.stages.filter(stage => stage.commentsCount > 0).map(stage => entry(stage, countLabel(stage.commentsCount, 'comentário', 'comentários'))),
    },
  ];
}
