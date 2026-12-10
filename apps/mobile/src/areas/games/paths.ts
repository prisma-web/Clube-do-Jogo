import type { ImageSource } from './GameImagesPage';

export const notesPath = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}/anotacoes`;

export const imagesPath = (gameId: string, source: ImageSource, index = 0) => `/jogos/${encodeURIComponent(gameId)}/galeria?fonte=${source}&imagem=${index}`;
