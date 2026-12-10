import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appRoleLabels,
  clubBadgeDescription,
  clubBadgeKindLabels,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  dateChoiceLabels,
  discoverSourceLabels,
  exploreSource,
  followActionLabel,
  followLabels,
  followRequestLabels,
  followResultLabel,
  gameActionLabels,
  gameDescriptionFallback,
  gotyAudienceLabels,
  gotyCategorySectionLabels,
  gotyEventStatusLabels,
  libraryQuickFilterLabels,
  librarySortModeLabels,
  missingVoteReasonLabel,
  monthClosingLabels,
  openGameLabel,
  openGameShortLabel,
  progressStatusLabels,
  ratingCriterionLabels,
  ratingScaleLabels,
  registroLabels,
  RETROSPECTIVE_AFFINITY_EXPLANATION,
  retrospectiveAffinityRoleLabels,
  retrospectiveHighlightLabels,
  retrospectiveScopeLabels,
  spoilerLabels,
  spoilerNotificationLabel,
  spoilerTagLabel,
  spoilerVeilLabel,
  pendingVotesLabel,
  pendingVotesMessage,
  pendingVotesCall,
  addToVoteLabels,
  addToVoteConfirmLabel,
  addToVoteStateLabel,
  addToVoteToast,
  quickVotingLimitMessage,
  secretVotingLabels,
  votingProgressLabels,
  voteChoiceLabels,
  voteReasonLabel,
  voteReasonLabels,
} from './labels';
import type { ClubBadge } from './badges';
import { DIARY_VISIBILITY_LABELS } from './diary';
import type { VoteReason } from './types';

test('pins the visible names of domain concepts', () => {
  assert.deepEqual(voteChoiceLabels, { would_play: 'Jogaria', neutral: 'Neutro', would_not_play: 'Não' });
  assert.deepEqual(voteReasonLabels, {
    played_before: 'Já joguei e prefiro não repetir',
    cannot_run: 'Não consigo rodar',
    too_expensive: 'Muito caro',
    too_long: 'Longo demais para o ciclo',
    played_similar: 'Jogamos um parecido há pouco tempo',
    other: 'Outro',
  });
  assert.equal(missingVoteReasonLabel, 'Sem motivo informado');
  assert.deepEqual(progressStatusLabels, { not_started: 'Não iniciado', started: 'Comecei', finished: 'Finalizado' });
  assert.deepEqual(libraryQuickFilterLabels, {
    all: 'Todos',
    started: 'Comecei',
    finished: 'Finalizados',
    not_started: 'Não iniciados',
    favorites: 'Favoritos',
  });
  assert.deepEqual(librarySortModeLabels, {
    updated_desc: 'Atualizados recentemente',
    updated_asc: 'Atualizados há mais tempo',
    title_asc: 'Título: A–Z',
    title_desc: 'Título: Z–A',
    duration_asc: 'Menor duração',
    duration_desc: 'Maior duração',
    rating_desc: 'Maior nota',
    rating_asc: 'Menor nota',
  });
  assert.deepEqual(discoverSourceLabels, { recent: 'Lançamentos', rated: 'Melhores notas', anticipated: 'Futuros' });
  assert.deepEqual(['popular', 'rated', ''].map(exploreSource), ['recent', 'rated', 'recent']);
  assert.deepEqual(ratingCriterionLabels, { graphics: 'Gráficos', gameplay: 'Gameplay', story: 'História', music: 'Música', fun: 'Diversão' });
  assert.deepEqual(appRoleLabels, { admin: 'Admin', member: 'Usuário comum' });
  assert.deepEqual(gotyAudienceLabels, { clubs: 'Meus clubes', following: 'Quem eu sigo' });
  assert.deepEqual(gotyCategorySectionLabels, {
    main: 'Principais',
    craft: 'Arte & Técnica',
    genre: 'Gêneros',
    community_esports: 'Comunidade & Esports',
  });
  assert.deepEqual(gotyEventStatusLabels, {
    open: { label: 'Aberto', description: 'Aceita votos' },
    locked: { label: 'Encerrado', description: 'Bloqueia edição' },
    results_published: { label: 'Apurado', description: 'Resultados finais' },
  });
  assert.deepEqual(retrospectiveScopeLabels, { club: 'Clube', personal: 'Pessoal' });
  assert.deepEqual(retrospectiveHighlightLabels, {
    top_rated: 'Maior nota média',
    most_divisive: 'Notas mais divididas',
    most_discussed: 'Mais comentado',
    most_completed: 'Mais finalizado',
    longest_wall: 'Mais abandonado no meio',
    game_changed: 'Jogo trocado no meio',
  });
  assert.deepEqual(retrospectiveAffinityRoleLabels, { closest: 'Notas mais parecidas', furthest: 'Notas mais diferentes' });
  assert.equal(
    RETROSPECTIVE_AFFINITY_EXPLANATION,
    'Mede o quanto as notas de vocês batem nos jogos que ambos avaliaram: 100% significa notas idênticas e cada 1 ponto de diferença média reduz 10%.',
  );
});

test('pins the wording of the month closing', () => {
  assert.deepEqual(monthClosingLabels, {
    author: 'Clube do Jogo',
    shelf: 'Estante do clube',
    shelfEmpty: 'A estante enche a cada mês fechado.',
    story: 'Como foi o mês',
    clubRating: 'nota do clube',
    finished: 'terminaram',
    duration: 'duração estimada',
    highlight: 'comentário do mês',
    playingLegend: 'jogando ao mesmo tempo',
    commentsLegend: 'comentários por dia',
    openShelf: 'Ver na estante',
    noRatings: 'sem notas',
  });
});

test('falls back when a negative vote has no known reason', () => {
  assert.equal(voteReasonLabel('cannot_run'), 'Não consigo rodar');
  assert.equal(voteReasonLabel(null), 'Sem motivo informado');
  assert.equal(voteReasonLabel(undefined), 'Sem motivo informado');
  assert.equal(voteReasonLabel('toString' as VoteReason), 'Sem motivo informado');
  assert.equal(voteReasonLabel('legacy_reason' as VoteReason), 'Sem motivo informado');
});

test('pins the text shown for a game without description', () => {
  assert.equal(gameDescriptionFallback, 'Sem descrição disponível.');
});

test('pins the spoiler wording with and without a hint', () => {
  assert.deepEqual(spoilerLabels, {
    toggle: 'Contém spoiler',
    hintPlaceholder: 'Até onde? (opcional)',
    reveal: 'toque para ver',
    notification: 'Comentário com spoiler',
  });
  assert.equal(spoilerVeilLabel('depois do Interloper'), 'Spoiler · depois do Interloper · toque para ver');
  assert.equal(spoilerVeilLabel(null), 'Spoiler · toque para ver');
  assert.equal(spoilerTagLabel('final do jogo'), 'Spoiler · final do jogo');
  assert.equal(spoilerTagLabel(null), 'Spoiler');
  assert.equal(spoilerNotificationLabel('final do jogo'), 'Comentário com spoiler · final do jogo');
  assert.equal(spoilerNotificationLabel(null), 'Comentário com spoiler');
});

test('pins how badges are named and explained', () => {
  assert.deepEqual(clubBadgeKindLabels, {
    finish_streak: 'Meses seguidos',
    first_finisher: 'Terminou primeiro',
    comment_of_month: 'Comentário do mês',
  });
  const game = { id: 'hades', title: 'Hades', image_url: null };
  const streak: ClubBadge = { id: 's', kind: 'finish_streak', userId: 'u', month: '2026-09', game, months: 3, firstMonth: '2026-07' };
  const first: ClubBadge = { id: 'f', kind: 'first_finisher', userId: 'u', month: '2026-09', game };
  const comment: ClubBadge = { id: 'c', kind: 'comment_of_month', userId: 'u', month: '2026-09', game, reactors: 4 };
  assert.deepEqual([streak, first, comment].map(clubBadgeTitle), ['3 meses seguidos', 'Terminou primeiro', 'Comentário do mês']);
  assert.deepEqual([streak, first, comment].map(clubBadgeDescription), [
    'Terminou o jogo do mês de julho de 2026 a setembro de 2026.',
    'Primeira pessoa do clube a terminar Hades em setembro de 2026.',
    'Comentário que recebeu reações de mais gente em setembro de 2026: 4 pessoas.',
  ]);
  assert.equal(clubBadgesEmptyLabel, 'Nenhum selo ainda. Termine o jogo do mês, de preferência antes de todo mundo.');
});

test('registro wording', () => {
  assert.deepEqual(Object.values(gameActionLabels), ['Comecei a jogar', 'Já joguei', 'Larguei', 'Pausei', 'Terminei', 'Voltei a jogar', 'Fiz 100%', 'Jogar de novo', 'Jogar do zero', 'Dar nota']);
  assert.deepEqual(Object.values(dateChoiceLabels), ['Hoje', 'Ontem', 'Outro dia', 'Só o mês', 'Só o ano', 'Não lembro']);
  assert.deepEqual(ratingScaleLabels, { 5: 'Estrelas', 10: 'De 0 a 10' });
  assert.deepEqual([registroLabels.section, registroLabels.undated, registroLabels.undo], ['Seus registros', 'Sem data', 'Desfazer']);
});

test('pins how following and asking to follow are named', () => {
  assert.deepEqual(followLabels, { open: 'Seguir', locked: 'Pedir para seguir', requested: 'Pedido enviado', following: 'Seguindo' });
  assert.deepEqual([followRequestLabels.refuse, followRequestLabels.accept], ['Recusar', 'Aceitar']);
  assert.equal(followActionLabel('requested', 'Ana'), 'Pedido enviado para Ana. Cancelar pedido');
  assert.equal(followResultLabel('open', 'following', 'Ana'), 'Você segue Ana');
  assert.equal(followResultLabel('locked', 'requested', 'Ana'), 'Pedido enviado');
  assert.equal(followResultLabel('requested', 'locked', 'Ana'), 'Pedido cancelado');
  assert.equal(followResultLabel('following', 'locked', 'Ana'), 'Você deixou de seguir Ana');
});

test('pins who can see a record or a list', () => {
  assert.deepEqual(DIARY_VISIBILITY_LABELS, { public: 'Todos', followers: 'Seguidores', private: 'Só eu' });
});

test('secret voting wording', () => {
  assert.equal(secretVotingLabels.setting, 'Voto secreto');
  assert.equal(secretVotingLabels.reveal, 'Revelar votos');
  assert.equal(secretVotingLabels.hide, 'Esconder e destrancar');
  assert.equal(secretVotingLabels.hiddenTitle, 'Votação secreta');
  assert.equal(secretVotingLabels.revealedTitle, 'Votos revelados');
  assert.equal(secretVotingLabels.seeVotes, 'Ver votos');
  assert.equal(secretVotingLabels.yourVote, 'Seu voto');
  assert.equal(secretVotingLabels.noVote, 'Você não votou');
});

test('add to vote wording', () => {
  assert.equal(addToVoteLabels.action, 'Adicionar à votação');
  assert.equal(addToVoteLabels.short, 'Votação');
  assert.equal(addToVoteConfirmLabel(0), 'Escolha um clube');
  assert.equal(addToVoteConfirmLabel(1), 'Adicionar a 1 clube');
  assert.equal(addToVoteConfirmLabel(3), 'Adicionar a 3 clubes');
  assert.equal(addToVoteStateLabel('open', null), 'Votação aberta');
  assert.equal(addToVoteStateLabel('voted', 'neutral'), 'Você votou Neutro');
  assert.equal(addToVoteStateLabel('limit', null), 'Seus votos “Jogaria” acabaram');
  assert.equal(addToVoteStateLabel('closed', null), 'Sem votação aberta');
  assert.equal(addToVoteStateLabel('locked', null), 'Votos revelados e trancados');
  assert.deepEqual(addToVoteLabels.outcomes, {
    added: 'Adicionado',
    already: 'Já estava na votação',
    limit: 'Limite de votos atingido',
    blocked: 'Não permitido',
    failed: 'Não deu certo. Tente de novo.',
  });
  assert.equal(addToVoteToast('added', 'Hades', 'Clube A'), 'Hades entrou na votação · Clube A');
  assert.equal(addToVoteToast('limit', 'Hades', 'Clube A'), 'Limite de votos atingido · Clube A');
});

test('voting progress wording', () => {
  assert.equal(votingProgressLabels.unvotedFilter, 'Não votei');
  assert.equal(votingProgressLabels.allVotedTitle, 'Você votou em todos os jogos');
  assert.equal(pendingVotesLabel(1), 'Falta 1 jogo');
  assert.equal(pendingVotesLabel(3), 'Faltam 3 jogos');
  assert.equal(pendingVotesMessage(1), 'Falta 1 jogo para você votar');
  assert.equal(pendingVotesMessage(2), 'Faltam 2 jogos para você votar');
  assert.equal(pendingVotesCall(1), 'Vote em 1 jogo');
  assert.equal(pendingVotesCall(5), 'Vote em 5 jogos');
  assert.equal(votingProgressLabels.quickVotingAction, 'Votar rápido');
  assert.equal(votingProgressLabels.expandAll, 'Expandir todos');
  assert.equal(votingProgressLabels.collapseAll, 'Recolher todos');
  assert.equal(quickVotingLimitMessage(3), 'Limite de 3 “Jogaria”. Troque no ranking.');
});

test('cover link wording', () => {
  assert.equal(openGameShortLabel, 'Ver jogo');
  assert.equal(openGameLabel('Hades'), 'Ver o jogo Hades');
});
