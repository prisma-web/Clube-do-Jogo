import { BACKDROP_TONES, backdropTone, backdropToneColor, type BackdropFraming, type BackdropTone } from './backdrop-tones';
import { coverEntriesToStore, ORIGINAL_COLORS, type CoverLook, type CoverStyle } from './cover-style';
import { FAVORITE_SLOTS } from './diary';

export const COVER_GAMES_MAX = FAVORITE_SLOTS;
export const COVER_INTENSITY_STEP = 5;
export const COVER_ZOOM_STEP = 1.15;

export const coverEditorLabels = {
  games: 'Jogos no fundo',
  followsFavorites: 'Acompanha seus favoritos até você mudar algo aqui.',
  useFavorites: 'Usar meus favoritos',
  restore: 'Voltar à capa padrão',
  full: `O fundo tem até ${COVER_GAMES_MAX} jogos. Tire um para pôr outro.`,
  pick: 'Toque num jogo para pôr no fundo.',
  noGames: 'Marque jogos com ♥ para usá-los no fundo.',
  addToCover: 'Pôr no fundo',
  colorGroup: 'Cor do fundo',
  intensity: 'Intensidade',
  save: 'Salvar capa',
  saved: 'Capa salva',
  restored: 'Capa padrão de volta',
  saveFailed: 'Não foi possível salvar. Tente de novo.',
  undoFailed: 'Não foi possível desfazer.',
  zoomOut: 'Diminuir zoom',
  zoomIn: 'Aumentar zoom',
  autoCuts: 'Voltar aos cortes automáticos',
  stageKeys: 'Arraste para mover a imagem. Setas movem, mais e menos mudam o zoom, zero redefine.',
  loadFailed: 'Não foi possível carregar',
  tools: 'Ferramentas da capa',
  scope: 'Aplicar em',
  scopeWhole: 'Capa inteira',
  scopeItem: 'Só este jogo',
  scopeHint: 'Toque num jogo na capa para mudar só ele.',
  followWhole: 'Seguir a capa',
  originalColors: 'Cores originais',
  contrast: 'Contraste',
  contrastSoft: 'Suave',
  contrastStrong: 'Forte',
  frameHint: 'Toque num jogo na capa para ajustar o zoom.',
  cuts: 'Cortes',
} as const;

export type CoverTool = 'games' | 'color' | 'contrast' | 'frame';

export const COVER_TOOLS: ReadonlyArray<{ value: CoverTool; label: string }> = [
  { value: 'games', label: 'Jogos' },
  { value: 'color', label: 'Cor' },
  { value: 'contrast', label: 'Contraste' },
  { value: 'frame', label: 'Ajuste' },
];

export const COVER_CONTRAST_STEP = 1;

export const COVER_COLOR_OPTIONS: readonly string[] = [ORIGINAL_COLORS, ...BACKDROP_TONES.map((tone) => tone.key)];

export const ORIGINAL_SWATCH_COLORS = ['#e5484d', '#f5a524', '#30a46c', '#3e63dd'] as const;

export function coverColorLabel(color: string): string {
  return color === ORIGINAL_COLORS ? coverEditorLabels.originalColors : backdropTone(color).label;
}

export function coverLookTitle(look: CoverLook, title: string | null): string {
  return `${title ?? coverEditorLabels.scopeWhole} · ${coverColorLabel(look.color)}`;
}

export function coverItemScopeLabel(title: string): string {
  return `Só ${title}`;
}

export function coverColorTitle(tone: Pick<BackdropTone, 'label'>): string {
  return `Cor · ${tone.label}`;
}

export function coverGamesCount(count: number): string {
  return `${count}/${COVER_GAMES_MAX}`;
}

export function coverRemoveLabel(title: string): string {
  return `Tirar ${title} do fundo`;
}

export function coverFrameLabel(title: string): string {
  return `Enquadrar ${title}`;
}

export function coverResetFramingLabel(title: string): string {
  return `Redefinir enquadramento de ${title}`;
}

export function coverCutLabel(index: number): string {
  return `Inclinação do corte ${index + 1}`;
}

export function coverStageHint(panels: number): string | null {
  if (panels > 1) return 'Arraste um jogo para enquadrar e um ponto para inclinar o corte.';
  return panels ? 'Arraste o jogo para enquadrar.' : null;
}

export function coverZoomPercent(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

export function backdropSwatchColor(tone: BackdropTone, accent: string): string {
  return backdropToneColor(tone, accent, 0.92 * tone.depth);
}

export function sameFraming(a: BackdropFraming, b: BackdropFraming): boolean {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}

export interface CoverDraft<T extends { id: string }> {
  games: readonly T[];
  style: CoverStyle;
  framing: Readonly<Record<string, BackdropFraming>>;
  cuts: number[] | null;
  lights?: Readonly<Record<string, number>>;
}

export function coverToSave<T extends { id: string }>({ games, style, framing, cuts, lights }: CoverDraft<T>) {
  const ids = games.map((game) => game.id);
  const stored = coverEntriesToStore(ids, framing, style, lights);
  return {
    gameIds: ids,
    games: [...games],
    tone: stored.tone,
    intensity: stored.intensity,
    framing: stored.framing,
    cuts: ids.length ? cuts : null,
  };
}

export function coverAdd<T extends { id: string }>(games: readonly T[], game: T): T[] {
  if (games.length >= COVER_GAMES_MAX || games.some((item) => item.id === game.id)) return [...games];
  return [...games, game];
}
