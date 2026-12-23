import { countGames } from './labels';
import { gameCardFacts } from './game-facts';

export const SHARE_SITE_NAME = 'Clube do Jogo';
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
export const SHARE_DESCRIPTION_MAX = 200;
const LIST_DESCRIPTION_MAX = 120;

export interface ShareText {
  title: string;
  description: string;
  alt: string;
}

export const sharePages = {
  inicio: {
    title: SHARE_SITE_NAME,
    description: 'Junte os amigos, votem em um jogo por mês e descubram quem chega ao final.',
    alt: 'Capas de jogos atrás da logo do Clube do Jogo',
  },
  buscar: {
    title: 'O que jogar agora?',
    description: 'Diga o console e o clima. Os jogos vêm com trailer, sinopse e a opinião de quem já terminou.',
    alt: 'Capas de jogos atrás de uma busca por o que jogar agora',
  },
  landing: {
    title: `${SHARE_SITE_NAME}: joguem separados, discutam juntos`,
    description: 'Seu grupo escolhe um jogo, cada um joga no seu ritmo, e todos se reúnem para discutir. Grátis.',
    alt: 'Logo do Clube do Jogo com a frase “Joguem separados. Discutam juntos.”',
  },
} as const satisfies Record<string, ShareText>;

export const shareSearchPhrase = 'o que jogar agora';

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

export function shareExcerpt(text: string | null | undefined, max = SHARE_DESCRIPTION_MAX): string {
  const clean = tidy(text);
  if (clean.length <= max) return clean;
  const head = clean.slice(0, max);
  const sentence = Math.max(...['. ', '! ', '? '].map((end) => clean.slice(0, max + 1).lastIndexOf(end)));
  if (sentence >= max * 0.4) return head.slice(0, sentence + 1);
  const word = clean.slice(0, max).lastIndexOf(' ');
  return `${head.slice(0, word > max * 0.5 ? word : max - 1).replace(/[\s,;:.–—-]+$/u, '')}…`;
}

const sentenceEnd = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const joined = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;

export function shareGameText(game: {
  title: string;
  release_year?: number | null;
  description?: string | null;
  genres?: readonly string[] | null;
  platforms?: readonly string[] | null;
}): ShareText {
  const facts = gameCardFacts(game, { genres: 2, platforms: 4 });
  const title = tidy(game.title);
  return {
    title: facts.year ? `${title} (${facts.year})` : title,
    description: shareExcerpt(game.description) || [joined(facts.genres), facts.platforms.join(', ')].filter(Boolean).join(' · '),
    alt: `Capa de ${title}`,
  };
}

export function shareListText(list: { title: string; description?: string | null; count: number; owner?: string | null }): ShareText {
  const by = tidy(list.owner);
  const chosen = by ? ` ${list.count === 1 ? 'escolhido' : 'escolhidos'} por ${by}` : '';
  const summary = list.count ? `${countGames(list.count)}${chosen}` : by ? `Lista de ${by}` : 'Lista de jogos';
  const about = shareExcerpt(list.description, LIST_DESCRIPTION_MAX);
  const title = tidy(list.title);
  return { title, description: about ? `${sentenceEnd(about)} ${summary}` : summary, alt: `Capas da lista ${title}` };
}

export function shareProfileText(profile: { name: string; bio?: string | null; favorites: readonly string[] }): ShareText {
  const favorites = profile.favorites.slice(0, 4).map(tidy).filter(Boolean);
  const name = tidy(profile.name);
  return {
    title: name,
    description: shareExcerpt(profile.bio) || (favorites.length ? `Favoritos: ${joined(favorites)}` : 'Jogos, listas e resenhas'),
    alt: favorites.length ? `Foto de ${name} e seus jogos favoritos` : `Foto de ${name}`,
  };
}

export function shareInviteText(invite: { club: string; inviter?: string | null; members: number }): ShareText {
  const inviter = tidy(invite.inviter);
  const club = tidy(invite.club);
  return {
    title: club,
    description: `${inviter ? `${inviter} convidou você` : 'Você recebeu um convite'} · ${invite.members} ${invite.members === 1 ? 'membro' : 'membros'}`,
    alt: `Imagem do clube ${club}`,
  };
}

export function shareClubText(name: string): ShareText {
  const club = tidy(name);
  return { title: club, description: sharePages.inicio.description, alt: `Imagem do clube ${club}` };
}
