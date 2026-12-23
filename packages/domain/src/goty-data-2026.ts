import type { GotyEventConfig, GotyPersonalCategory } from './goty';

export const GOTY_2026_EDITION_YEAR = 2026;
export const GOTY_2026_CATEGORY_COUNT = 30;

export const GOTY_2026_SOURCE = {
  name: 'The Game Awards 2026 — Official Nominees',
  url: 'https://thegameawards.com/nominees',
  announcedAt: '2026-11-17',
  ceremonyAt: '2026-12-10T21:00:00-03:00',
  verifiedAt: '2026-11-23',
} as const;

export const GOTY_2026_DEFAULT_EVENT: GotyEventConfig = {
  edition_year: GOTY_2026_EDITION_YEAR,
  title: 'GOTY 2026',
  subtitle: 'The Game Awards 2026 · Edição Oficial do Clube do Jogo',
  status: 'open',
  voting_opens_at: '2026-11-17T14:00:00-03:00',
  voting_closes_at: '2026-12-10T20:59:00-03:00',
  personal_voting_open: true,
  ceremony_at: GOTY_2026_SOURCE.ceremonyAt,
  source_name: GOTY_2026_SOURCE.name,
  source_url: GOTY_2026_SOURCE.url,
  source_verified_at: GOTY_2026_SOURCE.verifiedAt,
};

export const GOTY_2026_PERSONAL_CATEGORIES: GotyPersonalCategory[] = [
  {
    id: 'personal2026:meu-goty',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'meu-goty',
    name: 'Meu GOTY',
    description: 'O jogo de 2026 que definiu o seu ano — sem critérios técnicos, só coração.',
    display_order: 1,
  },
  {
    id: 'personal2026:melhor-narrativa',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'melhor-narrativa',
    name: 'Melhor narrativa',
    description: 'A história, os diálogos ou personagens que ficaram na sua cabeça.',
    display_order: 2,
  },
  {
    id: 'personal2026:melhor-direcao-de-arte',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'melhor-direcao-de-arte',
    name: 'Melhor direção de arte',
    description: 'O estilo visual, atmosfera e estética mais inesquecíveis do ano.',
    display_order: 3,
  },
  {
    id: 'personal2026:melhor-trilha-sonora',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'melhor-trilha-sonora',
    name: 'Melhor trilha sonora',
    description: 'As músicas que você continuou ouvindo mesmo longe do controle.',
    display_order: 4,
  },
  {
    id: 'personal2026:melhor-gameplay',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'melhor-gameplay',
    name: 'Melhor gameplay',
    description: 'O jogo mais gostoso de jogar, explorar ou dominar mecânica por mecânica.',
    display_order: 5,
  },
  {
    id: 'personal2026:maior-surpresa',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'maior-surpresa',
    name: 'Maior surpresa do ano',
    description: 'Aquele título de 2026 que você não esperava tanto e te conquistou de vez.',
    display_order: 6,
  },
  {
    id: 'personal2026:melhor-multiplayer',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'melhor-multiplayer',
    name: 'Melhor experiência multiplayer',
    description: 'O jogo que rendeu as melhores noites em grupo, co-op ou partidas online.',
    display_order: 7,
  },
  {
    id: 'personal2026:jogo-que-mais-marcou',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'jogo-que-mais-marcou',
    name: 'Jogo que mais me marcou',
    description: 'A memória emocional mais forte que 2026 deixou na sua estante.',
    display_order: 8,
  },
  {
    id: 'personal2026:maior-decepcao',
    edition_year: GOTY_2026_EDITION_YEAR,
    slug: 'maior-decepcao',
    name: 'Maior decepção do ano',
    description: 'Aquele lançamento de 2026 que prometeu muito e não entregou o que você esperava.',
    display_order: 9,
  },
];
