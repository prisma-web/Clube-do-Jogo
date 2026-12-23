import { demoProfiles } from './demo';
import type { GotyBolaoSubmission, GotyBolaoVote, GotyFullState, GotyPersonalPick, GotySearchGameResult } from './goty';
import { GOTY_2026_CURATED_CATALOG } from './goty-catalog-2026';
import { GOTY_2026_OFFICIAL_CATEGORIES } from './goty-categories-2026';
import { GOTY_2026_DEFAULT_EVENT, GOTY_2026_EDITION_YEAR, GOTY_2026_PERSONAL_CATEGORIES } from './goty-data-2026';

export function createDemoGotyState(): GotyFullState {
  const categories = GOTY_2026_OFFICIAL_CATEGORIES.map(category => ({
    ...category,
    nominees: category.nominees.map(nominee => ({ ...nominee })),
  }));
  const personalCategories = GOTY_2026_PERSONAL_CATEGORIES.map(category => ({ ...category }));

  const demoMembers = demoProfiles.slice(1);
  const bolaoVotes: GotyBolaoVote[] = [];
  const bolaoSubmissions: GotyBolaoSubmission[] = [];

  demoMembers.forEach((member, memberIndex) => {
    const confirmedAt = new Date(Date.UTC(2026, 10, 19 + memberIndex, 21, 15, 0)).toISOString();
    bolaoSubmissions.push({
      edition_year: GOTY_2026_EDITION_YEAR,
      user_id: member.id,
      confirmed_at: confirmedAt,
      updated_at: confirmedAt,
    });
    categories.forEach((category, categoryIndex) => {
      const nominee = category.nominees[(memberIndex + categoryIndex) % category.nominees.length];
      bolaoVotes.push({
        id: `demo-bolao:${member.id}:${category.id}`,
        edition_year: GOTY_2026_EDITION_YEAR,
        user_id: member.id,
        category_id: category.id,
        nominee_id: nominee.id,
        updated_at: confirmedAt,
      });
    });
  });

  const catalogBySlug = new Map(GOTY_2026_CURATED_CATALOG.map(game => [game.id, game]));
  const pick = (userId: string, categorySlug: string, gameId: string, dayOffset: number): GotyPersonalPick => {
    const game = catalogBySlug.get(gameId) || GOTY_2026_CURATED_CATALOG[0];
    return {
      id: `demo-personal:${userId}:${categorySlug}`,
      edition_year: GOTY_2026_EDITION_YEAR,
      user_id: userId,
      category_id: `personal2026:${categorySlug}`,
      game_id: game.id,
      igdb_id: game.igdb_id ?? null,
      game_title: game.title,
      game_image_url: game.image_url,
      game_release_year: game.release_year ?? 2026,
      game_platforms: game.platforms || [],
      game_genres: game.genres || [],
      release_eligibility: game.release_eligibility,
      updated_at: new Date(Date.UTC(2026, 10, 20 + dayOffset, 19, 0, 0)).toISOString(),
    };
  };

  const personalPicks: GotyPersonalPick[] = [
    pick('bia', 'meu-goty', 'goty-2026-cairn', 0),
    pick('bia', 'melhor-narrativa', 'goty-2026-control-resonant', 0),
    pick('bia', 'melhor-direcao-de-arte', 'goty-2026-mouse-pi', 0),
    pick('bia', 'melhor-trilha-sonora', 'goty-2026-mixtape', 0),
    pick('bia', 'melhor-gameplay', 'goty-2026-slay-the-spire-2', 0),
    pick('bia', 'maior-surpresa', 'goty-2026-big-walk', 0),
    pick('bia', 'melhor-multiplayer', 'goty-2026-orbitals', 0),
    pick('bia', 'jogo-que-mais-marcou', 'goty-2026-cairn', 0),
    pick('bia', 'maior-decepcao', 'goty-2026-marathon', 0),

    pick('caio', 'meu-goty', 'goty-2026-phantom-blade-zero', 1),
    pick('caio', 'melhor-narrativa', 'goty-2026-resident-evil-requiem', 1),
    pick('caio', 'melhor-direcao-de-arte', 'goty-2026-phantom-blade-zero', 1),
    pick('caio', 'melhor-trilha-sonora', 'goty-2026-ace-combat-8', 1),
    pick('caio', 'melhor-gameplay', 'goty-2026-phantom-blade-zero', 1),
    pick('caio', 'maior-surpresa', 'goty-2026-saros', 1),
    pick('caio', 'melhor-multiplayer', 'goty-2026-2xko', 1),
    pick('caio', 'jogo-que-mais-marcou', 'goty-2026-resident-evil-requiem', 1),
    pick('caio', 'maior-decepcao', 'goty-2026-marathon', 1),

    pick('luiza', 'meu-goty', 'goty-2026-gta-vi', 2),
    pick('luiza', 'melhor-narrativa', 'goty-2026-blood-of-dawnwalker', 2),
    pick('luiza', 'melhor-direcao-de-arte', 'goty-2026-control-resonant', 2),
    pick('luiza', 'melhor-trilha-sonora', 'goty-2026-zelda-oot', 2),
    pick('luiza', 'melhor-gameplay', 'goty-2026-007-first-light', 2),
    pick('luiza', 'maior-surpresa', 'goty-2026-pragmata', 2),
    pick('luiza', 'melhor-multiplayer', 'goty-2026-big-walk', 2),
    pick('luiza', 'jogo-que-mais-marcou', 'goty-2026-gta-vi', 2),

    pick('leo', 'meu-goty', 'goty-2026-gta-vi', 2),
    pick('leo', 'melhor-narrativa', 'goty-2026-007-first-light', 2),
    pick('leo', 'melhor-direcao-de-arte', 'goty-2026-replaced', 2),
    pick('leo', 'melhor-trilha-sonora', 'goty-2026-gta-vi', 2),
    pick('leo', 'melhor-gameplay', 'goty-2026-slay-the-spire-2', 2),
    pick('leo', 'maior-surpresa', 'goty-2026-mewgenics', 2),
    pick('leo', 'melhor-multiplayer', 'goty-2026-gears-of-war-e-day', 2),
    pick('leo', 'jogo-que-mais-marcou', 'goty-2026-zelda-oot', 2),
  ];

  return {
    event: { ...GOTY_2026_DEFAULT_EVENT },
    categories,
    bolaoVotes,
    bolaoSubmissions,
    personalCategories,
    personalPicks,
    profiles: demoProfiles.map(profile => ({ ...profile })),
    circle: { clubs: demoMembers.map(member => member.id), following: demoMembers.slice(0, 2).map(member => member.id) },
    canManage: true,
  };
}

const foldTitle = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function searchGotyCuratedCatalog(query: string, limit = 18): GotySearchGameResult[] {
  const needle = foldTitle(query);
  return GOTY_2026_CURATED_CATALOG.filter(game => !needle || foldTitle(game.title).includes(needle)).slice(0, limit);
}
