import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRetrospectiveYear, formatRetrospectiveCount } from './retrospective';
import {
  parseRetrospectiveYear,
  resolveRetrospectivePersonalId,
  retrospectiveCopy,
  retrospectiveShareHref,
  retrospectiveSubtitle,
  retrospectiveSupportVotes,
  RETROSPECTIVE_JOURNEY_STEP_MS,
} from './retrospective-copy';
import { retrospectiveHref } from './retrospective-feature';
import { createDemoRetrospectiveInput } from './retrospective-demo';

const year = buildRetrospectiveYear(createDemoRetrospectiveInput(2026, 'demo-user'));
const personal = year.personalByUserId['demo-user'];

test('retrospective links follow the club slug', () => {
  assert.equal(retrospectiveHref('meu-clube', 2026), '/c/meu-clube/retrospectiva/2026');
  assert.equal(retrospectiveHref(null, 2026), '/retrospectiva/2026');
  assert.equal(retrospectiveHref(undefined, 2025), '/retrospectiva/2025');
});

test('personal member resolution prefers the requested member, then the viewer, then the first member', () => {
  const other = year.members.find(member => member.id !== 'demo-user');
  assert.ok(other && personal);
  assert.equal(resolveRetrospectivePersonalId(year, other.id, 'demo-user'), other.id);
  assert.equal(resolveRetrospectivePersonalId(year, 'unknown', 'demo-user'), 'demo-user');
  assert.equal(resolveRetrospectivePersonalId(year, 'constructor', 'demo-user'), 'demo-user');
  assert.equal(resolveRetrospectivePersonalId(year, 'toString', null), year.members[0].id);
  assert.equal(resolveRetrospectivePersonalId(year, null, null), year.members[0].id);
  assert.equal(resolveRetrospectivePersonalId({ personalByUserId: {}, members: [] }, null, 'demo-user'), null);
});

test('subtitle depends on the view and on whose journey is shown', () => {
  assert.ok(personal);
  assert.equal(retrospectiveSubtitle('club', personal), 'A jornada do clube, ciclo a ciclo');
  assert.equal(retrospectiveSubtitle('card', null), 'Um cartão do ano para guardar ou compartilhar');
  assert.equal(retrospectiveSubtitle('personal', null), 'A jornada do clube, ciclo a ciclo');
  assert.equal(retrospectiveSubtitle('personal', { ...personal, isSelf: true }), 'Sua jornada pelos ciclos do clube');
  assert.match(retrospectiveSubtitle('personal', { ...personal, isSelf: false }), /^A jornada de .+ pelos ciclos do clube$/);
});

test('support votes use the plural form and fall back to the vote total', () => {
  const stage = year.stages[0];
  const one = retrospectiveSupportVotes({ voteCounts: { ...stage.voteCounts, would_play: 1 }, voteTotal: 9 });
  assert.deepEqual(one, { count: '1', noun: 'voto' });
  const fallback = retrospectiveSupportVotes({ voteCounts: { ...stage.voteCounts, would_play: 0 }, voteTotal: 1200 });
  assert.deepEqual(fallback, { count: formatRetrospectiveCount(1200), noun: 'votos' });
});

test('year parameter accepts four digits and falls back to the demo year', () => {
  assert.equal(parseRetrospectiveYear('2025'), 2025);
  assert.equal(parseRetrospectiveYear('25'), 2026);
  assert.equal(parseRetrospectiveYear('abcd'), 2026);
  assert.equal(parseRetrospectiveYear(undefined), 2026);
});

test('copy builders keep the web wording', () => {
  assert.equal(RETROSPECTIVE_JOURNEY_STEP_MS, 4500);
  assert.equal(retrospectiveCopy.journeyCounter(0, 5), 'Ciclo 1 de 5');
  assert.equal(retrospectiveCopy.cyclesOnMap(1), '1 ciclo no mapa');
  assert.equal(retrospectiveCopy.cyclesOnMap(4), '4 ciclos no mapa');
  assert.equal(retrospectiveCopy.streakValue(1), '1 ciclo');
  assert.equal(retrospectiveCopy.affinityMissing('Você', 'Ana'), 'Ainda faltam pelo menos 2 jogos avaliados por vocês dois para calcular a afinidade.');
  assert.equal(retrospectiveCopy.affinityMissing('Bia', 'Ana'), 'Ainda faltam pelo menos 2 jogos avaliados por Bia e Ana para calcular a afinidade.');
  assert.equal(retrospectiveCopy.onlyLabel('Você'), 'Só você');
  assert.equal(retrospectiveCopy.allAffinitiesDescription(true, 'Ana'), 'Do mais parecido ao mais diferente de você.');
  assert.equal(retrospectiveCopy.gameChangeFrom(null), 'O jogo deste ciclo foi trocado no caminho.');
  assert.equal(retrospectiveCopy.kpiDetails('Ciclos', '5'), 'Ciclos: 5. Ver detalhes');
});

test('share link carries the same query parameters as the web address', () => {
  assert.equal(retrospectiveShareHref('meu-clube', 2026, { view: 'club' }), '/c/meu-clube/retrospectiva/2026');
  assert.equal(retrospectiveShareHref(null, 2026, { view: 'personal' }), '/retrospectiva/2026?modo=pessoal');
  assert.equal(retrospectiveShareHref('meu-clube', 2025, { view: 'card' }), '/c/meu-clube/retrospectiva/2025?modo=cartao');
  assert.equal(
    retrospectiveShareHref('meu-clube', 2026, { view: 'personal', month: '2026-03', memberId: 'u1', compareId: 'clube' }),
    '/c/meu-clube/retrospectiva/2026?modo=pessoal&ciclo=2026-03&membro=u1&comparar=clube',
  );
  assert.equal(retrospectiveShareHref('x', 2026, { view: 'club', month: '2026-01', memberId: null, compareId: null }), '/c/x/retrospectiva/2026?ciclo=2026-01');
});

test('inline screen phrases keep their wording', () => {
  assert.equal(retrospectiveCopy.openGame('Celeste'), 'Abrir Celeste');
  assert.equal(retrospectiveCopy.outlierDetail('8,0', '6,5', '+', '1,5'), 'Nota 8,0 contra média 6,5 do clube (+1,5)');
  assert.equal(retrospectiveCopy.passportTitle(2026), 'Retrospectiva 2026');
  assert.equal(retrospectiveCopy.clubNotFoundTitle, 'Clube não encontrado');
  assert.equal(retrospectiveCopy.clubNotFoundMessage, 'Você não participa deste clube.');
  assert.equal(retrospectiveCopy.myClubs, 'Ver meus clubes');
  assert.equal(retrospectiveCopy.openClubFailed, 'Não foi possível abrir o clube.');
  assert.equal(retrospectiveCopy.tryAgain, 'Tentar de novo');
  assert.equal(retrospectiveCopy.linkCopyFailed, 'Não foi possível copiar o link. Copie o endereço da barra do navegador.');
  assert.equal(retrospectiveCopy.linkUnavailable, 'Não foi possível montar o link da retrospectiva agora.');
  assert.equal(retrospectiveCopy.passportSummaryCopied, 'Resumo copiado');
  assert.equal(retrospectiveCopy.passportImageFailed, 'Não foi possível gerar a imagem do cartão.');
  assert.equal(retrospectiveCopy.passportDownload, 'Baixar imagem');
});
