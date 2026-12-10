import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRetrospectiveKpis,
  buildRetrospectiveMapNodes,
  buildRetrospectivePassportModel,
  buildRetrospectiveYear,
  formatRetrospectiveCount,
  formatRetrospectiveDecimal,
  formatRetrospectiveHours,
  formatRetrospectiveSignedRating,
  NO_RETROSPECTIVE_COMPARISON,
  parseRetrospectiveView,
  resolveRetrospectiveComparison,
  retrospectiveComparisonMember,
  retrospectiveHighlightText,
  retrospectiveMemberName,
  retrospectiveOriginLabel,
  retrospectiveRatingOrDash,
  retrospectiveSelfLabel,
  retrospectiveShortMonth,
  retrospectiveStageTone,
  retrospectiveViewParams,
  retrospectiveYearSpan,
  RETROSPECTIVE_PASSPORT_COVER_LIMIT,
  RETROSPECTIVE_VIEWS,
} from './retrospective';
import { createDemoRetrospectiveInput } from './retrospective-demo';

const year = buildRetrospectiveYear(createDemoRetrospectiveInput(2026, 'demo-user'));
const personal = year.personalByUserId['demo-user'];
const other = Object.values(year.personalByUserId).find(summary => !summary.isSelf);

test('view params round-trip and invalid values fall back to the club view', () => {
  for (const view of RETROSPECTIVE_VIEWS) assert.equal(parseRetrospectiveView(retrospectiveViewParams[view]), view);
  assert.equal(parseRetrospectiveView('card'), 'card');
  assert.equal(parseRetrospectiveView('pessoal'), 'personal');
  assert.equal(parseRetrospectiveView('outro'), 'club');
  assert.equal(parseRetrospectiveView(''), 'club');
  assert.equal(parseRetrospectiveView(null), 'club');
  assert.equal(parseRetrospectiveView(undefined), 'club');
});

test('counts and decimals use pt-BR grouping and at most one fraction digit', () => {
  assert.equal(formatRetrospectiveCount(0), '0');
  assert.equal(formatRetrospectiveCount(1234567), '1.234.567');
  assert.equal(formatRetrospectiveDecimal(0), '0');
  assert.equal(formatRetrospectiveDecimal(2.34), '2,3');
  assert.equal(formatRetrospectiveDecimal(2.35), '2,4');
  assert.equal(formatRetrospectiveDecimal(7), '7');
  assert.equal(formatRetrospectiveHours(0), '0 h');
  assert.equal(formatRetrospectiveHours(1500), '1.500 h');
});

test('signed rating deltas use a plus, a true minus sign or nothing', () => {
  assert.equal(formatRetrospectiveSignedRating(1, 10), '+1,0');
  assert.equal(formatRetrospectiveSignedRating(-1, 10), '−1,0');
  assert.equal(formatRetrospectiveSignedRating(0, 10), '0,0');
  assert.equal(formatRetrospectiveSignedRating(-1.5, 10), '−1,5');
  assert.equal(formatRetrospectiveSignedRating(1, 5), '+0,5');
  assert.equal(formatRetrospectiveSignedRating(-2, 5), '−1,0');
});

test('month and origin labels', () => {
  assert.equal(retrospectiveShortMonth('2026-07'), 'Julho');
  assert.equal(retrospectiveOriginLabel(year.stages[0]), 'Início · jul/2026');
});

test('stage tone follows the progress status', () => {
  assert.equal(retrospectiveStageTone('finished'), 'finished');
  assert.equal(retrospectiveStageTone('started'), 'started');
  assert.equal(retrospectiveStageTone('not_started'), 'skipped');
});

test('member names fall back to Membro and the self label to Você', () => {
  assert.equal(retrospectiveMemberName({ name: 'Ana' }), 'Ana');
  assert.equal(retrospectiveMemberName({ name: '' }), 'Membro');
  assert.equal(retrospectiveMemberName({ name: null }), 'Membro');
  assert.equal(retrospectiveSelfLabel(personal), 'Você');
  assert.ok(other);
  assert.equal(retrospectiveSelfLabel(other), retrospectiveMemberName(other.profile));
  assert.equal(retrospectiveRatingOrDash(null, 10), '–');
  assert.equal(retrospectiveRatingOrDash(8, 10), '8');
});

test('comparison params resolve to club, member or nothing', () => {
  assert.equal(resolveRetrospectiveComparison(year, null, 'clube'), NO_RETROSPECTIVE_COMPARISON);
  assert.equal(resolveRetrospectiveComparison(year, personal, null).kind, 'none');
  assert.equal(resolveRetrospectiveComparison(year, personal, personal.profile.id).kind, 'none');
  assert.equal(resolveRetrospectiveComparison(year, personal, 'desconhecido').kind, 'none');
  assert.equal(resolveRetrospectiveComparison(year, personal, 'clube').kind, 'club');
  assert.ok(other);
  const member = resolveRetrospectiveComparison(year, personal, other.profile.id);
  assert.equal(member.kind, 'member');
  assert.equal(retrospectiveComparisonMember(member)?.profile.id, other.profile.id);
  assert.equal(retrospectiveComparisonMember(NO_RETROSPECTIVE_COMPARISON), null);
});

test('club KPIs list every stage and personal KPIs report status, hours and rating', () => {
  const club = buildRetrospectiveKpis(year, personal, 'club', 10);
  assert.deepEqual(club.map(kpi => kpi.id), ['cycles', 'finishes', 'comments', 'votes']);
  assert.equal(club[0].value, formatRetrospectiveCount(year.stages.length));
  assert.equal(club[0].rows.length, year.stages.length);
  assert.deepEqual(club[0].rows.map(row => row.value), year.stages.map(stage => (stage.status === 'active' ? 'Em andamento' : 'Encerrado')));
  assert.equal(club[1].rows[0].value, `${year.stages[0].finishersCount} de ${year.stages[0].memberCount}`);
  assert.deepEqual(buildRetrospectiveKpis(year, null, 'personal', 10), club);
  assert.deepEqual(buildRetrospectiveKpis(year, personal, 'card', 10), club);

  const mine = buildRetrospectiveKpis(year, personal, 'personal', 10);
  assert.deepEqual(mine.map(kpi => kpi.id), ['finished', 'started', 'hours', 'rating']);
  assert.equal(mine[0].value, `${personal.finishedCount}/${personal.totalCycles}`);
  assert.equal(mine[0].rows.length, personal.stages.length);
  assert.match(mine[0].explanation, /Ciclos em que você terminou/);
  assert.equal(mine[2].value, formatRetrospectiveHours(personal.estimatedHours));
  assert.equal(mine[2].rows.length, personal.stages.filter(stage => stage.status === 'finished').length);
  assert.equal(mine[3].rows.length, personal.stages.filter(stage => stage.rating !== null).length);
  assert.ok(other);
  assert.match(buildRetrospectiveKpis(year, other, 'personal', 10)[0].explanation, new RegExp(retrospectiveMemberName(other.profile)));
});

test('map nodes: club scope shows completion, personal scope shows own status and comparison', () => {
  const clubNodes = buildRetrospectiveMapNodes(year.stages, 'club', null, NO_RETROSPECTIVE_COMPARISON, 10);
  assert.equal(clubNodes.length, year.stages.length);
  clubNodes.forEach((node, index) => {
    const stage = year.stages[index];
    assert.equal(node.meta, `${Math.round(stage.completionRatio * 100)}% zeraram`);
    assert.equal(node.tone, stage.finishersCount > 0 ? 'finished' : 'skipped');
    assert.equal(node.against === null, stage.averageRating === null);
  });

  const comparison = resolveRetrospectiveComparison(year, personal, 'clube');
  const mine = buildRetrospectiveMapNodes(year.stages, 'personal', personal, comparison, 10);
  mine.forEach((node, index) => {
    const own = personal.stages[index];
    assert.equal(node.tone, retrospectiveStageTone(own.status));
    assert.equal(node.ratio, own.status === 'finished' ? 1 : own.status === 'started' ? 0.5 : 0);
    assert.match(node.against ?? '', /^Clube: /);
  });
  const withoutComparison = buildRetrospectiveMapNodes(year.stages, 'personal', personal, NO_RETROSPECTIVE_COMPARISON, 10);
  assert.ok(withoutComparison.every(node => node.against === null));
  const skipped = buildRetrospectiveMapNodes(
    [{ ...year.stages[0], month: '2030-01' }],
    'personal',
    personal,
    NO_RETROSPECTIVE_COMPARISON,
    10,
  );
  assert.equal(skipped[0].meta, 'Pulou este ciclo');
  assert.equal(skipped[0].ratio, 0);
});

test('highlight text falls back to the stored label without a stage or rating', () => {
  const highlight = { kind: 'top_rated' as const, valueLabel: '9', detail: 'detalhe' };
  assert.deepEqual(retrospectiveHighlightText(highlight, undefined, 10), { value: '9', detail: 'detalhe' });
  const rated = year.stages.find(stage => stage.averageRating !== null);
  assert.ok(rated);
  assert.equal(retrospectiveHighlightText(highlight, rated, 10).detail, 'detalhe');
  assert.deepEqual(retrospectiveHighlightText({ ...highlight, kind: 'most_discussed' }, rated, 10), { value: '9', detail: 'detalhe' });
  const divisive = year.stages.find(stage => stage.ratingStdDev !== null);
  assert.ok(divisive);
  const text = retrospectiveHighlightText({ ...highlight, kind: 'most_divisive' }, divisive, 10);
  assert.match(text.value, /^±/);
  assert.match(text.detail, /^Notas de .* a /);
  const unrated = { ...divisive, members: divisive.members.map(member => ({ ...member, rating: null })) };
  assert.equal(retrospectiveHighlightText({ ...highlight, kind: 'most_divisive' }, unrated, 10).detail, 'detalhe');
});

test('year span covers none, one or several stages', () => {
  assert.equal(retrospectiveYearSpan({ year: 2026, stages: [] }), '2026');
  assert.equal(retrospectiveYearSpan({ year: 2026, stages: [year.stages[0]] }), 'jul/2026');
  assert.equal(retrospectiveYearSpan(year), 'jul – nov/2026');
});

test('passport models for a member and for the club', () => {
  const member = buildRetrospectivePassportModel(year, personal, 'member', true, 10);
  assert.equal(member.isClub, false);
  assert.equal(member.title, retrospectiveMemberName(personal.profile));
  assert.equal(member.subtitle, 'Retrospectiva 2026 do Clube do Jogo · jul – nov/2026');
  assert.deepEqual(member.stats.map(stat => stat.label), ['Finalizados', 'Horas', 'Sequência', 'Comentários', 'Nota média']);
  assert.ok(member.covers.length > 0 && member.covers.length <= RETROSPECTIVE_PASSPORT_COVER_LIMIT);
  assert.match(member.fileName, /^retrospectiva-2026-[a-z0-9-]+\.png$/);
  assert.match(member.shareText, /nota média/);

  const hidden = buildRetrospectivePassportModel(year, personal, 'member', false, 10);
  assert.deepEqual(hidden.stats.map(stat => stat.label), ['Finalizados', 'Horas', 'Sequência', 'Comentários']);
  assert.doesNotMatch(hidden.shareText, /nota média/);

  const club = buildRetrospectivePassportModel(year, personal, 'club', true, 10);
  assert.equal(club.isClub, true);
  assert.equal(club.title, 'Clube do Jogo');
  assert.equal(club.subtitle, `Retrospectiva 2026 · ${year.members.length} membros`);
  assert.equal(club.fileName, 'retrospectiva-2026-clube.png');
  assert.equal(club.avatarUrl, null);
  assert.deepEqual(buildRetrospectivePassportModel(year, null, 'member', true, 10), club);
});

test('passport file names fall back to membro when the name has no latin letters', () => {
  const nameless = { ...personal, profile: { ...personal.profile, name: '日本' } };
  assert.equal(buildRetrospectivePassportModel(year, nameless, 'member', false, 10).fileName, 'retrospectiva-2026-membro.png');
});
