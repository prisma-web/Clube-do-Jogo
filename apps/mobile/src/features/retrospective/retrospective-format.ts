import {
  monthKey,
  ratingForScale,
  type ProgressStatus,
  type RatingScale,
  type RetrospectiveStage,
  type RetrospectiveVoteEra,
} from '@clube-do-jogo/domain';
import { formatRatingValue } from '@/components/RatingValue';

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

export function currentRetrospectiveYear(): number {
  return Number(monthKey().slice(0, 4));
}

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
