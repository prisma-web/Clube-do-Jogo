import { linkPath, type LinkTarget } from '@clube-do-jogo/domain';
import type { ImageSource } from './GameImagesPage';

export const imagesPath = (game: LinkTarget, source: ImageSource, index = 0) => `${linkPath('jogo', game, '/galeria')}?fonte=${source}&imagem=${index}`;
