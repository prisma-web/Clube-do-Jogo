import type { VoteChoice } from '@clube-do-jogo/domain';
import { voteChoiceLabels } from '@clube-do-jogo/domain';
import type { IconName } from '@/ui/base';
import { useColors, useDark, useThemeId } from '@/theme';
import { themeShapes } from '@/theme/theme-shapes.generated';

export type Tone = 'positive' | 'negative' | 'neutral' | 'warning' | 'info';

const TONE_TOKEN: Record<Tone, string> = {
  positive: 'sys-green',
  negative: 'sys-red',
  neutral: 'sys-gray',
  warning: 'sys-orange',
  info: 'sys-blue',
};

export const VOTE_CHOICE_OPTIONS = [
  { value: 'would_not_play', label: voteChoiceLabels.would_not_play, tone: 'negative', icon: 'circle-x' },
  { value: 'neutral', label: voteChoiceLabels.neutral, tone: 'neutral', icon: 'circle-minus' },
  { value: 'would_play', label: voteChoiceLabels.would_play, tone: 'positive', icon: 'circle-check' },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: Tone; icon: IconName }>;

export const voteChoiceOption = (choice: VoteChoice) => VOTE_CHOICE_OPTIONS.find((option) => option.value === choice) ?? VOTE_CHOICE_OPTIONS[2];

function channels(color: string): [number, number, number, number] {
  const hex = color.trim().replace('#', '');
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) {
    const value = (i: number) => parseInt(hex.slice(i, i + 2), 16);
    return [value(0), value(2), value(4), hex.length === 8 ? value(6) / 255 : 1];
  }
  const rgb = color.match(/[\d.]+/g)?.map(Number) ?? [];
  return [rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0, rgb[3] ?? 1];
}

export function mix(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  const part = (x: number, y: number) => Math.round(x * amount + y * (1 - amount));
  return `rgb(${part(ar, br)}, ${part(ag, bg)}, ${part(ab, bb)})`;
}

export function alpha(color: string, amount: number): string {
  const [r, g, b, a] = channels(color);
  return `rgba(${r}, ${g}, ${b}, ${Number((a * amount).toFixed(3))})`;
}

export interface TonePaint {
  tone: string;
  text: string;
  soft: string;
  edge: string;
}

export function useTones(): Record<Tone, TonePaint> {
  const dark = useDark();
  const [label, green, red, gray, orange, blue] = useColors(['label', 'sys-green', 'sys-red', 'sys-gray', 'sys-orange', 'sys-blue'] as const);
  const raw: Record<Tone, string> = { positive: green, negative: red, neutral: gray, warning: orange, info: blue };
  const paint = (tone: string): TonePaint => ({ tone, text: mix(tone, label, dark ? 0.7 : 0.26), soft: alpha(tone, 0.16), edge: alpha(tone, 0.48) });
  return { positive: paint(raw.positive), negative: paint(raw.negative), neutral: paint(raw.neutral), warning: paint(raw.warning), info: paint(raw.info) };
}

export const toneToken = (tone: Tone) => TONE_TOKEN[tone];

export function useThemeSurfaces() {
  return themeShapes[useThemeId()].surfaces;
}
