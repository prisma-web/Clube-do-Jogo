import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appUpdateLabels,
  clubStartCopy,
  rewardCelebrationLabels,
  rewardCelebrationReason,
  accountLabels,
  errorLabels,
  notificationCenterLabels,
  unreadNotificationsLabel,
  gameMenuLabels,
  addToListLabels,
  customGameLabels,
  clubGameAdminLabels,
  clubGameConfirmParts,
  clubGameDescription,
  catalogPendingLabels,
  imageAvatarLabels,
  clubPictureLabels,
  catalogRequestMessage,
  catalogStateMessage,
  tabMenuLabels,
  libraryLabels,
  tabMenuUnreadLabel,
  listSortLabels,
  listLabels,
  listItemRemovedLabel,
  listItemAddedLabel,
  listDeleteMessage,
  listNoteCountLabel,
  appRoleLabels,
  clubBadgeDescription,
  clubBadgeKindLabels,
  clubBadgesEmptyLabel,
  clubBadgeTitle,
  dateChoiceLabels,
  discoverSourceLabels,
  exploreOrder,
  exploreSource,
  gamesOrderLabels,
  followActionLabel,
  followLabels,
  followRequestLabels,
  followResultLabel,
  gameActionLabels,
  gameDescriptionFallback,
  gotyAudienceLabels,
  gotyBallotFilterLabels,
  gotyCategorySectionLabels,
  gotyCategorySectionOrder,
  dateTimeFieldLabels,
  gotyCopy,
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
  pendingVotesReminder,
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
  voteReasonOrder,
  votingTabLabels,
  clubAuditActionLabel,
  clubReportStatusLabels,
  clubMemberRoleTags,
  clubRoleLabels,
  purchaseStatusLabels,
  purchaseStatusTones,
  searchKindLabels,
  notesJournalLabels,
  notesSyncLabels,
  sortLabels,
  trailerLabels,
  meetingGameLabels,
  clubNewsLabel,
  friendActionLabel,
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
  assert.deepEqual(gamesOrderLabels, { recent: 'Lançamentos', rated: 'Melhores notas', anticipated: 'Futuros', announced: 'Anúncios' });
  assert.deepEqual(['announced', 'anticipated', 'popular', ''].map(exploreOrder), ['announced', 'anticipated', 'recent', 'recent']);
  assert.deepEqual(ratingCriterionLabels, { graphics: 'Gráficos', gameplay: 'Gameplay', story: 'História', music: 'Música', fun: 'Diversão' });
  assert.deepEqual(appRoleLabels, { admin: 'Admin', member: 'Usuário comum' });
  assert.deepEqual(gotyAudienceLabels, { clubs: 'Meus clubes', following: 'Quem eu sigo' });
  assert.deepEqual(gotyCategorySectionLabels, {
    main: 'Principais',
    craft: 'Arte e técnica',
    genre: 'Gêneros',
    community_esports: 'Comunidade e esports',
  });
  assert.deepEqual(gotyCategorySectionOrder, ['main', 'craft', 'genre', 'community_esports']);
  assert.deepEqual(gotyBallotFilterLabels, {
    all: 'Todas',
    pending: 'Pendentes',
    answered: 'Respondidas',
    main: 'Principais',
    craft: 'Arte e técnica',
    genre: 'Gêneros',
    community_esports: 'Comunidade e esports',
  });
  assert.equal(gotyCopy.resultsPublished, 'Resultados publicados');
  assert.equal(gotyCopy.votingClosed, 'Palpites encerrados');
  assert.equal(gotyCopy.votingOpen, 'Palpites abertos');
  assert.equal(gotyCopy.votingOpensAt('1 dez., 09:00'), 'Palpites abrem em 1 dez., 09:00');
  assert.equal(gotyCopy.votingClosesInDays(3), 'Palpites fecham em 3 dias');
  assert.equal(gotyCopy.votingClosesTomorrow('20:30'), 'Palpites fecham amanhã, 20:30');
  assert.equal(gotyCopy.votingClosesToday('20:30'), 'Palpites fecham hoje, 20:30');
  assert.equal(gotyCopy.noGuess, 'Sem palpite');
  assert.equal(gotyCopy.winnerLine('Hades'), 'Vencedor: Hades');
  assert.equal(gotyCopy.winnerBadge, 'Vencedor');
  assert.equal(gotyCopy.missingCategories(1), 'Falta 1 categoria');
  assert.equal(gotyCopy.missingCategories(4), 'Faltam 4 categorias');
  assert.equal(gotyCopy.allGuessed, 'Todas as categorias têm palpite');
  assert.equal(gotyCopy.guessIntro, 'Um palpite por categoria. Cada um fica salvo na hora.');
  assert.equal(gotyCopy.votingNotOpenYet, 'Os palpites ainda não abriram');
  assert.equal(gotyCopy.noGuessesGiven, 'Você não deu palpites');
  assert.equal(gotyCopy.awaitingWinners, 'Aguardando os vencedores');
  assert.equal(gotyCopy.hitMainCategory, 'Você acertou o Jogo do Ano');
  assert.equal(gotyCopy.confirmedAt('3 dez.'), 'Confirmado em 3 dez.');
  assert.equal(gotyCopy.confirmed, 'Confirmado');
  assert.equal(gotyCopy.announcedCount(1), 'apurada');
  assert.equal(gotyCopy.announcedCount(2), 'apuradas');
  assert.equal(gotyCopy.confirmWithBlanksTitle, 'Confirmar com categorias em branco?');
  assert.equal(
    gotyCopy.confirmWithBlanksMessage(2),
    'Faltam 2 categorias. Confirmar mostra que você terminou; dá para reabrir até o prazo.',
  );
  assert.equal(gotyCopy.heroCaptionWinner('Hades'), 'Jogo do Ano: Hades');
  assert.equal(gotyCopy.heroCaptionChosen('Hades'), 'Seu Jogo do Ano: Hades');
  assert.equal(gotyCopy.heroCaptionEmpty, 'Jogo do Ano: sem palpite');
  assert.deepEqual(dateTimeFieldLabels, {
    date: 'Data',
    time: 'Hora',
    timeFormat: 'Use o formato 19:30.',
    timeMissing: 'Informe a hora.',
    dateMissing: 'Escolha a data.',
    bothMissing: 'Escolha a data e a hora.',
    future: 'Escolha um horário no futuro.',
  });
  assert.equal(gotyCopy.guessesOf(3, 31), '3 de 31 palpites');
  assert.equal(gotyCopy.announcedIn(1), 'em 1 apurada');
  assert.equal(gotyCopy.announcedIn(5), 'em 5 apuradas');
  assert.equal(gotyCopy.guessPosition(2, 31, 'Principais'), '2 de 31 · Principais');
  assert.equal(gotyCopy.seeMore(4), 'Ver mais 4');
  assert.equal(gotyCopy.guessesOfPerson('Ana'), 'Palpites de Ana');
  assert.equal(gotyCopy.coversFound(1), '1 capa encontrada');
  assert.equal(gotyCopy.coversFound(3), '3 capas encontradas');
  assert.equal(gotyCopy.winnerOf('Melhor RPG'), 'Vencedor de Melhor RPG');
  assert.equal(gotyCopy.picksOf(2, 9), '2 de 9');
  assert.equal(gotyCopy.changePickLabel('Meu GOTY', 'Hades'), 'Trocar Meu GOTY: Hades');
  assert.equal(gotyCopy.choosePickLabel('Meu GOTY'), 'Escolher Meu GOTY');
  assert.equal(gotyCopy.pickRemoved('Hades'), 'Hades saiu do Seu GOTY');
  assert.equal(gotyCopy.people(1), '1 pessoa');
  assert.equal(gotyCopy.people(2), '2 pessoas');
  assert.equal(gotyCopy.peopleUnit(2), 'pessoas');
  assert.equal(gotyCopy.picksUnit(1), 'escolha');
  assert.equal(gotyCopy.picksUnit(2), 'escolhas');
  assert.equal(gotyCopy.categoriesOf(3, 9), '3 de 9 categorias');
  assert.equal(gotyCopy.personalOf('Ana'), 'Seu GOTY de Ana');
  assert.equal(gotyCopy.openMainLabel('Jogo do Ano: Hades'), 'Jogo do Ano: Hades. Abrir Jogo do Ano');
  assert.equal(gotyCopy.closedAwaitingWinner, 'Palpites encerrados. O vencedor aparece aqui depois da cerimônia.');
  assert.equal(gotyCopy.personalOpenFooter, 'Independente do Bolão: as escolhas pessoais podem continuar abertas depois da cerimônia.');
  assert.equal(gotyCopy.otherYearsHint, 'Para um jogo de 2026 que o catálogo registra em outro ano');
  assert.equal(gotyCopy.ceremonyHost, 'The Game Awards');
  assert.equal(gotyCopy.rankingTitle, 'Ranking');
  assert.equal(gotyCopy.guessingTitle, 'Quem está palpitando');
  assert.equal(gotyCopy.rankingEmpty, 'Ninguém deu palpites ainda.');
  assert.equal(gotyCopy.rankingFooterScored, 'Toque em alguém para ver os palpites.');
  assert.equal(
    gotyCopy.rankingFooterUnscored,
    'A pontuação começa quando os vencedores forem registrados. Toque em alguém para ver os palpites.',
  );
  assert.equal(gotyCopy.rankingHitMainCategory, 'Acertou o Jogo do Ano');
  assert.equal(gotyCopy.guessesUnit, 'palpites');
  assert.equal(
    gotyCopy.statusHelp,
    'Aberto aceita palpites até o prazo. Encerrado trava os palpites. Apurado mostra os resultados como finais.',
  );
  assert.equal(gotyCopy.deadlineFormatError, 'Use o formato DD/MM/AAAA HH:mm.');
  assert.equal(gotyCopy.deadlineInvalidError, 'Data ou horário inválido.');
  assert.equal(gotyCopy.deadlineMissingDayError, 'Data inexistente no calendário.');
  assert.equal(gotyCopy.hit, 'Acertou');
  assert.equal(gotyCopy.miss, 'Errou');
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

test('pins the order of the vote reasons and the voting tab copy', () => {
  assert.deepEqual(voteReasonOrder, ['played_before', 'played_similar', 'too_long', 'cannot_run', 'too_expensive', 'other']);
  assert.deepEqual([...voteReasonOrder].sort(), Object.keys(voteReasonLabels).sort());
  assert.equal(votingTabLabels.nextGame, 'Para o próximo jogo do clube');
  assert.equal(votingTabLabels.wouldPlaySpendsVotes, 'Só “Jogaria” gasta voto.');
  assert.equal(votingTabLabels.searchNotFoundMessage, 'O catálogo ainda não tem este jogo. Adicione-o só para o clube.');
  assert.equal(votingTabLabels.addCustomGame('Clube das Quintas'), 'Adicionar jogo personalizado ao Clube das Quintas');
  assert.equal(votingTabLabels.removeWouldPlayToSwap, 'Remova um “Jogaria” para trocar.');
  assert.equal(votingTabLabels.addToMyGames, 'Adicionar a Meus Jogos');
  assert.equal(votingTabLabels.alreadyInMyGames, 'Já está em Meus Jogos');
  assert.equal(votingTabLabels.addedToMyGames, 'Adicionado a Meus Jogos');
  assert.equal(votingTabLabels.voteRemoved('Hades'), 'Voto removido de Hades');
  assert.equal(votingTabLabels.gameAdded('Hades'), 'Hades entrou na votação');
  assert.equal(votingTabLabels.votesUsed(2, 3), '2 de 3 votos');
  assert.equal(votingTabLabels.votesUsed(4, 3), '3 de 3 votos');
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
  assert.equal(pendingVotesReminder(1), 'Você tem 1 jogo pendente de votar');
  assert.equal(pendingVotesReminder(4), 'Você tem 4 jogos pendentes de votar');
  assert.equal(votingProgressLabels.quickVotingAction, 'Votar rápido');
  assert.equal(votingProgressLabels.expandAll, 'Expandir todos');
  assert.equal(votingProgressLabels.collapseAll, 'Recolher todos');
  assert.equal(quickVotingLimitMessage(3), 'Limite de 3 “Jogaria”. Troque no ranking.');
});

test('cover link wording', () => {
  assert.equal(openGameShortLabel, 'Ver jogo');
  assert.equal(openGameLabel('Hades'), 'Ver o jogo Hades');
});

test('pins the shared error and list sort copy', () => {
  assert.deepEqual(errorLabels, {
    generic: 'Não foi possível concluir. Tente de novo.',
    action: 'Não foi possível concluir a ação.',
    forbidden: 'Você não tem permissão para fazer isso.',
    offline: 'Sem conexão com a internet. Verifique sua rede e tente novamente.',
    sessionExpired: 'Sua sessão expirou. Entre novamente para continuar.',
  });
  assert.deepEqual(listSortLabels, { recent: 'Mais recentes', size: 'Mais jogos' });
});

test('pins the list wording', () => {
  assert.equal(listLabels.create, 'Criar lista');
  assert.equal(listLabels.ranked, 'Lista ranqueada');
  assert.equal(listLabels.rankedHint, 'Numa lista ranqueada os jogos são numerados e a ordem é a sua classificação.');
  assert.equal(listLabels.titleRequired, 'Dê um título à lista.');
  assert.equal(listLabels.notFoundMessage, 'Ela pode ser privada, só para seguidores, ou ter sido excluída.');
  assert.equal(listLabels.noteField, 'Por que este jogo está na lista?');
  assert.equal(listItemRemovedLabel('Hades'), 'Removido da lista: Hades');
  assert.equal(listItemAddedLabel('Favoritos de 2026'), 'Adicionado a Favoritos de 2026');
  assert.equal(listDeleteMessage('RPGs'), '“RPGs” e as notas dos itens serão apagadas. Os jogos continuam no seu diário.');
  assert.equal(listNoteCountLabel(12, 500), '12 de 500 caracteres');
});

test('pins the account settings wording', () => {
  assert.deepEqual(accountLabels, {
    title: 'Ajustes',
    viewProfile: 'Ver meu perfil',
    profileFallback: 'Meu perfil',
    appearance: 'Aparência',
    notifications: 'Notificações',
    preferences: 'Preferências',
    consoles: 'Meus consoles',
    privacy: 'Privacidade',
    security: 'Conta e segurança',
    community: 'Regras da comunidade',
    terms: 'Termos de uso',
    privacyPolicy: 'Política de privacidade',
    support: 'Suporte',
    signOut: 'Sair da conta',
  });
});

test('notification center counts unread in words', () => {
  assert.equal(unreadNotificationsLabel(0), 'Tudo lido');
  assert.equal(unreadNotificationsLabel(1), '1 não lida');
  assert.equal(unreadNotificationsLabel(12), '12 não lidas');
});

test('pins the game and tab menu copy', () => {
  assert.deepEqual(gameMenuLabels, {
    log: 'Registrar',
    favorite: 'Favoritar',
    unfavorite: 'Remover dos favoritos',
    favoriteShort: 'Favorito',
    wantShort: 'Quero',
    notes: 'Anotar',
    list: 'Adicionar a uma lista',
    listShort: 'Lista',
    registrosShort: 'Registros',
  });
  assert.equal(customGameLabels.editTitle, 'Editar jogo personalizado');
  assert.equal(customGameLabels.backToForm, 'Voltar');
  assert.equal(customGameLabels.deleted('Celeste'), 'Celeste foi excluído');
  assert.equal(customGameLabels.added('Celeste'), 'Celeste adicionado ao clube');
  assert.equal(customGameLabels.yearRange, 'Use um ano entre 1950 e 2100.');
  assert.deepEqual(addToListLabels, {
    yourLists: 'Suas listas',
    empty: 'Você ainda não tem listas',
    loadFailed: 'Não foi possível carregar suas listas.',
  });
  assert.deepEqual(tabMenuLabels, {
    inicio: { title: 'Início', all: 'Todos', friends: 'Amigos', notifications: 'Notificações' },
    clube: { clubShort: 'Clube', voting: 'Votação', members: 'Membros', shelf: 'Estante', meetings: 'Encontros', conversation: 'Conversa', yourClubs: 'Seus clubes' },
    buscar: { title: 'Buscar', search: 'Buscar', lists: 'Listas', people: 'Pessoas' },
    biblioteca: { title: 'Biblioteca', log: 'Registrar um jogo', logShort: 'Registrar', games: 'Jogos', diary: 'Diário', lists: 'Listas' },
  });
  assert.equal(tabMenuUnreadLabel(1), '1 nova');
  assert.equal(tabMenuUnreadLabel(5), '5 novas');
  assert.equal(tabMenuUnreadLabel(99), '99 novas');
  assert.equal(tabMenuUnreadLabel(150), '99+ novas');
});

test('pins the club administration wording', () => {
  assert.deepEqual(clubRoleLabels, { owner: 'Dono', admin: 'Administrador', member: 'Membro' });
  assert.deepEqual(clubMemberRoleTags, { owner: 'Dono', admin: 'Admin', member: null });
  assert.equal(clubAuditActionLabel('member.banned'), 'Membro banido');
  assert.equal(clubAuditActionLabel('invite.revoke'), 'Convite revogado');
  assert.equal(clubAuditActionLabel('future.action'), 'future.action', 'unknown actions show their key');
  assert.equal(purchaseStatusLabels.pending, 'Aguardando confirmação');
  assert.equal(purchaseStatusTones.failed, 'negative');
  assert.equal(purchaseStatusTones.expired, undefined, 'expired purchases are neutral');
  assert.deepEqual(clubReportStatusLabels, { open: 'Aberta', resolved: 'Resolvida' });
});

test('pins the trailer wording', () => {
  assert.deepEqual([trailerLabels.play, trailerLabels.close, trailerLabels.restore, trailerLabels.unavailable, trailerLabels.openYoutube, trailerLabels.title('Hades')], [
    'Trailer',
    'Fechar trailer',
    'Voltar ao trailer',
    'Não foi possível abrir o trailer',
    'Abrir no YouTube',
    'Trailer de Hades',
  ]);
});

test('pins the search kinds and their fields', () => {
  assert.deepEqual(
    Object.values(searchKindLabels).map(({ label, placeholder }) => [label, placeholder]),
    [
      ['Jogos', 'Jogo, gênero ou console'],
      ['Tudo', 'Jogos, listas e pessoas'],
      ['Listas', 'Nome da lista ou de quem criou'],
      ['Pessoas', 'Nome da pessoa'],
    ],
  );
});

test('pins the notes journal and sync copy', () => {
  assert.deepEqual(
    [notesJournalLabels.subtitle(), notesJournalLabels.subtitle(1), notesJournalLabels.subtitle(3), notesJournalLabels.emptyTitle('Hades'), notesJournalLabels.emptyTitle(null)],
    ['só você vê', '1 anotação · só você vê', '3 anotações · só você vê', 'Seu diário de Hades', 'Seu diário deste jogo'],
  );
  assert.equal(notesJournalLabels.counter(9500, 10000), '9.500 de 10.000');
  assert.deepEqual([notesJournalLabels.copy, notesJournalLabels.copied], ['Copiar texto', 'Texto copiado.']);
  assert.deepEqual([notesJournalLabels.imageLoading, notesJournalLabels.imageOffline], ['Carregando a imagem da anotação', 'Imagem indisponível offline']);
  assert.deepEqual(
    [notesSyncLabels.failed(0), notesSyncLabels.failed(2), notesSyncLabels.onDevice(1), notesSyncLabels.onDevice(2), notesSyncLabels.review(1), notesSyncLabels.review(4)],
    ['Falha ao sincronizar', 'Falha ao sincronizar · tentativa 2', '1 anotação neste aparelho', '2 anotações neste aparelho', '1 anotação precisa de revisão', '4 anotações precisam de revisão'],
  );
  assert.deepEqual(
    [notesSyncLabels.rejected('Imagem grande demais.'), notesSyncLabels.discard, notesSyncLabels.sendWithoutImage, notesSyncLabels.keepAsNew, notesSyncLabels.editRemote, notesSyncLabels.savedCopy('ontem, 08:05')],
    ['Anotação não enviada: Imagem grande demais.', 'Descartar', 'Enviar sem a imagem', 'Manter como nova anotação', 'Editar versão do servidor', 'Cópia salva ontem, 08:05'],
  );
  assert.deepEqual(notesSyncLabels.resolutions, {
    'use-local': 'Manter minha versão',
    'use-remote': 'Usar versão do servidor',
    'restore-local': 'Restaurar minha versão',
    'accept-remote-deletion': 'Aceitar exclusão',
  });
});

test('pins the reward celebration copy', () => {
  assert.deepEqual(rewardCelebrationReason('Hades', '2026-07'), { before: 'Sua recompensa por terminar ', game: 'Hades', after: ', o jogo de Julho.' });
  assert.deepEqual(rewardCelebrationReason(null, '2026-07'), { before: 'Sua recompensa por terminar o jogo de Julho.', game: null, after: '' });
  assert.deepEqual(rewardCelebrationLabels, { useTheme: 'Usar tema agora', notNow: 'Agora não', close: 'Fechar' });
});

test('pins the app update copy', () => {
  assert.equal(appUpdateLabels.update, 'Atualizar');
  assert.equal(appUpdateLabels.later, 'Depois');
  assert.equal(appUpdateLabels.available('2.1.0'), 'Versão 2.1.0 disponível');
  assert.equal(appUpdateLabels.downloading(40), 'Baixando… 40%');
});

test('pins the club game decision copy', () => {
  assert.equal(clubGameAdminLabels.titles.choose, 'Definir jogo do clube');
  assert.equal(clubGameDescription('choose', 'Clube A'), 'Clube A · Escolha o que deve acontecer com o ciclo.');
  assert.equal(clubGameDescription('done'), 'A alteração fica no histórico administrativo.');
  assert.equal(clubGameAdminLabels.currentChoiceDescription('Hades', false, 'Celeste', true), 'Hades substituirá Celeste. Se já houver comentários, inicie um novo ciclo.');
  assert.equal(clubGameAdminLabels.currentChoiceDescription('Hades', true, 'Hades', true), 'Este já é o jogo do ciclo ativo.');
  assert.equal(clubGameAdminLabels.nextChoiceTitle('Hades', true), 'Encerrar ciclo e iniciar Hades');
  const text = (parts: { text: string }[]) => parts.map((part) => part.text).join('');
  assert.equal(text(clubGameConfirmParts('next', 'Hades', 'Celeste', true)), 'O ciclo atual será encerrado. O próximo ciclo começa agora com Hades.');
  assert.equal(text(clubGameConfirmParts('current', 'Hades', 'Celeste', true)), 'O jogo do ciclo será Hades. Celeste será substituído. Uma troca só é permitida enquanto o ciclo não tem comentários.');
  assert.equal(text(clubGameConfirmParts('current', 'Hades', null, false)), 'O jogo do ciclo será Hades. Uma troca só é permitida enquanto o ciclo não tem comentários.');
  assert.equal(clubGameAdminLabels.blockedMessage({ comments: 2, reactions: 1, votes: 3 }), 'Já existem contribuições neste ciclo (2 comentários, 1 reações, 3 votos). Elas não serão apagadas por esta ação.');
});

test('pins the catalogue request copy', () => {
  assert.equal(catalogPendingLabels.title, 'Ainda em catalogação');
  assert.equal(catalogRequestMessage({ ok: true }), 'Solicitação registrada na fila. Você pode continuar usando o app.');
  assert.equal(catalogRequestMessage({ ok: false, status: 429 }), 'Muitas solicitações em pouco tempo. Tente novamente em um minuto.');
  assert.equal(catalogRequestMessage({ ok: false, status: 401 }), 'Sua sessão expirou. Entre novamente para solicitar.');
  assert.equal(catalogRequestMessage({ ok: false, status: 500 }), 'Não foi possível solicitar agora.');
  assert.equal(catalogStateMessage('published'), 'Ficha publicada. A busca foi atualizada.');
  assert.equal(catalogStateMessage('manual_review'), 'A ficha está em revisão antes de ser publicada.');
  assert.equal(catalogStateMessage('reviewing'), 'Pesquisa e revisão em andamento. Você pode continuar usando o app.');
  assert.equal(catalogStateMessage('queued'), null);
});

test('pins the use-as-avatar copy', () => {
  assert.equal(imageAvatarLabels.unavailable, 'Não é possível usar esta imagem como avatar aqui.');
  assert.equal(imageAvatarLabels.galleryDone, 'Imagem da galeria definida como avatar.');
  assert.equal(imageAvatarLabels.portraitDone('Zagreus'), 'Zagreus agora representa seu perfil.');
  assert.equal(imageAvatarLabels.portraitUse('Zagreus'), 'Usar Zagreus como avatar');
  assert.equal(imageAvatarLabels.editorTitle, 'Ajustar avatar');
});

test('pins the club picture copy', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(clubPictureLabels).filter(([, value]) => typeof value === 'string')),
    {
      section: 'Imagem do clube',
      sectionFooter: 'Aparece na lista de clubes e no seletor de clubes.',
      adjust: 'Ajustar foto',
      replace: 'Trocar imagem',
      upload: 'Enviar foto',
      uploadAnother: 'Enviar outra foto',
      types: 'PNG, JPEG ou WebP',
      remove: 'Remover foto',
      arts: 'Artes',
      artGroup: 'Arte do clube',
      automatic: 'Automática',
      photoFirst: 'A foto tem prioridade: a arte aparece se ela for removida.',
      save: 'Usar foto',
      updated: 'Foto do clube atualizada',
      removed: 'Foto removida. O clube volta a usar a arte.',
      demo: 'Disponível após configurar autenticação local.',
    },
  );
  assert.equal(clubPictureLabels.photoOf('Clube Neon'), 'Foto de Clube Neon');
  assert.equal(clubPictureLabels.automaticArt('Aurora'), 'Automática usa a arte sorteada para este clube (Aurora), a mesma para todos.');
});

test('library tabs and their add actions', () => {
  assert.deepEqual(libraryLabels.tab, { jogos: 'Jogos', diario: 'Diário', listas: 'Listas' });
  assert.deepEqual(libraryLabels.add, { jogos: 'Adicionar jogo', diario: 'Registrar um jogo', listas: 'Criar lista' });
});

test('pins the words of drag-and-drop sorting', () => {
  assert.equal(sortLabels.hint, 'Arraste ou use ↑ ↓ para mover');
  assert.equal(sortLabels.handle, 'alça de arrastar');
  assert.equal(sortLabels.picked('Hades', 2, 5), 'Hades pego na posição 2 de 5.');
  assert.equal(sortLabels.over('Hades', 3, 5), 'Hades na posição 3 de 5.');
  assert.equal(sortLabels.dropped('Hades', 3, 5), 'Hades solto na posição 3 de 5.');
  assert.equal(sortLabels.moved('Hades', 1, 5), 'Hades movido para a posição 1 de 5.');
  assert.equal(sortLabels.cancelled('Hades'), 'Movimento cancelado. Hades voltou ao lugar.');
});

test('pins the words of the meeting game choice', () => {
  assert.equal(meetingGameLabels.section, 'De qual jogo?');
  assert.deepEqual(meetingGameLabels.choices, { current: 'Jogo atual', next: 'Próximo jogo (ainda em votação)', none: 'Sem jogo' });
  assert.equal(meetingGameLabels.nextMeeting, 'Encontro do próximo jogo');
  assert.equal(meetingGameLabels.meetingOf('Chrono Trigger'), 'Encontro de Chrono Trigger');
  assert.equal(meetingGameLabels.confirmed, 'Encontro confirmado');
  assert.equal(meetingGameLabels.gameSet, 'Jogo definido');
});

test('club start copy speaks to admins and members, before and after the first game', () => {
  assert.equal(clubStartCopy({ admin: true, started: false }).title, 'Escolha o primeiro jogo do clube');
  assert.equal(clubStartCopy({ admin: true, started: true }).title, 'Escolha o próximo jogo do clube');
  assert.equal(clubStartCopy({ admin: false, started: false }).title, 'O clube ainda não começou');
  assert.equal(clubStartCopy({ admin: false, started: true }).message, 'Quando um administrador escolher o próximo jogo, ele aparece aqui.');
});

test('a friend action names what the log did', () => {
  const log = { status_after: null, replay: false, rating: null, review: null } as const;
  assert.equal(friendActionLabel('Ana', { ...log, status_after: 'playing', replay: true }), 'Ana voltou a jogar');
  assert.equal(friendActionLabel('Ana', { ...log, status_after: 'finished' }), 'Ana terminou');
  assert.equal(friendActionLabel('Ana', { ...log, review: 'boa' }), 'Ana resenhou');
  assert.equal(friendActionLabel('Ana', { ...log, rating: 4 }), 'Ana deu nota');
  assert.equal(friendActionLabel('Ana', log), 'Ana registrou');
});

test('club news counts in singular, plural and capped', () => {
  assert.deepEqual([clubNewsLabel(1), clubNewsLabel(3), clubNewsLabel(150)], ['1 novidade', '3 novidades', '99+ novidades']);
});
