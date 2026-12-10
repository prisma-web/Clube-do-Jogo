import { backdropToneColor, DEFAULT_BACKDROP_INTENSITY, framingToStore, type BackdropFraming, type BackdropTone } from './backdrop-tones';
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
} as const;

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
  tone: string;
  intensity: number;
  framing: Readonly<Record<string, BackdropFraming>>;
  cuts: number[] | null;
}

export function coverToSave<T extends { id: string }>({ games, tone, intensity, framing, cuts }: CoverDraft<T>) {
  const ids = games.map((game) => game.id);
  return {
    gameIds: ids,
    games: [...games],
    tone,
    intensity: intensity === DEFAULT_BACKDROP_INTENSITY ? null : intensity,
    framing: framingToStore(framing, ids),
    cuts: ids.length ? cuts : null,
  };
}

export function coverAdd<T extends { id: string }>(games: readonly T[], game: T): T[] {
  if (games.length >= COVER_GAMES_MAX || games.some((item) => item.id === game.id)) return [...games];
  return [...games, game];
}
