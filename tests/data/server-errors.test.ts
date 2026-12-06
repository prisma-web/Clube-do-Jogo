import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DataClient,
  DataError,
  NOTE_IMAGE_MAX_DATA_URL_LENGTH,
  createNotesClient,
  dataErrorCode,
  describeServerError,
  isNoteImageRejection,
  noteImageRejection,
  toDataError,
  voteLimitCap,
} from '@clube-do-jogo/data';

const raised = (message: string, extra: { details?: string; hint?: string } = {}) => ({ code: 'P0001', message, details: extra.details ?? null, hint: extra.hint ?? null });
const checkViolation = (table: string, constraint: string) => ({
  code: '23514',
  message: `new row for relation "${table}" violates check constraint "${constraint}"`,
  details: 'Failing row contains (...).',
  hint: null,
});

test('regras de negócio do banco chegam em português e com o código estável', () => {
  const cases: Array<[unknown, string, RegExp]> = [
    [raised('vote_limit_reached', { details: '3', hint: 'x' }), 'vote_limit_reached', /seus 3 votos "Jogaria"/],
    [raised('vote_limit_reached', { details: '1' }), 'vote_limit_reached', /seu voto "Jogaria"/],
    [raised('vote_limit_reached'), 'vote_limit_reached', /todos os seus votos "Jogaria"/],
    [raised('cycle_closed', { hint: 'Este ciclo não está aberto.' }), 'cycle_closed', /ciclo já foi encerrado/],
    [raised('platform_limit_reached', { hint: 'Limite de 100 consoles por conta.' }), 'platform_limit_reached', /100 consoles/],
    [raised('note_image_invalid'), 'note_image_invalid', /PNG, JPEG, WebP ou GIF/],
    [raised('note_image_too_large'), 'note_image_too_large', /até 1 MB/],
    [raised('note_image_quota_exceeded'), 'note_image_quota_exceeded', /50 MB/],
    [raised('Too many changes; try again later'), 'rate_limited', /Tente novamente em um minuto/],
  ];
  for (const [cause, code, message] of cases) {
    const mapped = toDataError('salvar', 'Falha genérica.', cause);
    assert.equal(mapped.code, code);
    assert.match(mapped.message, message);
    assert.equal(mapped.cause, cause);
  }
});

test('chave nova com dica em português usa a dica; erro sem contrato mantém a mensagem da operação', () => {
  assert.equal(toDataError('salvar', 'Falha genérica.', raised('future_rule', { hint: 'Regra futura.' })).message, 'Regra futura.');
  assert.equal(toDataError('salvar', 'Falha genérica.', raised('Invalid push subscription')).message, 'Falha genérica.');
  assert.equal(toDataError('salvar', 'Falha genérica.', raised('constructor')).message, 'Falha genérica.');
  assert.equal(toDataError('salvar', 'Falha genérica.', { code: '42501', message: 'Membership required' }).message, 'Falha genérica.');
});

test('restrições CHECK que o membro pode corrigir viram mensagens claras', () => {
  const cases: Array<[string, string, RegExp]> = [
    ['profiles', 'profiles_name_length', /nome.*100/],
    ['profiles', 'profiles_bio_length', /descrição.*1000/],
    ['profiles', 'profiles_avatar_url_valid', /https/],
    ['user_platforms', 'user_platforms_fields_valid', /console/],
    ['game_progress', 'game_progress_rating_details_shape', /avaliação/],
  ];
  for (const [table, constraint, message] of cases) {
    const mapped = toDataError('salvar', 'Falha genérica.', checkViolation(table, constraint));
    assert.equal(mapped.code, constraint);
    assert.match(mapped.message, message);
  }
  assert.equal(describeServerError(checkViolation('games', 'games_unknown_check')), null);
});

test('códigos já tratados continuam com a mesma tradução', () => {
  assert.equal(toDataError('ler', 'x', { code: '23505', message: 'duplicate key' }).message, 'Este registro já existe.');
  assert.match(toDataError('ler', 'x', { code: 'PGRST301', message: 'jwt expired' }).message, /sessão expirou/);
  const original = new DataError('ler', 'Já traduzido.', undefined, 'cycle_closed');
  assert.equal(toDataError('ler', 'x', original), original);
  assert.equal(dataErrorCode(original), 'cycle_closed');
});

test('recusa de imagem é reconhecida como definitiva para a fila de anotações', () => {
  assert.equal(isNoteImageRejection(toDataError('criar anotação', 'x', raised('note_image_too_large'))), true);
  assert.equal(isNoteImageRejection(toDataError('criar anotação', 'x', raised('note_image_quota_exceeded'))), true);
  assert.equal(isNoteImageRejection(toDataError('criar anotação', 'x', { code: 'PGRST000', message: 'offline' })), false);
  assert.equal(isNoteImageRejection(new Error('Network request failed')), false);
});

test('a imagem nova é validada antes de sair do aparelho, com a mesma regra do servidor', async () => {
  assert.equal(noteImageRejection(undefined), null);
  assert.equal(noteImageRejection('data:image/webp;base64,AAAA'), null);
  assert.equal(noteImageRejection('data:image/svg+xml;base64,AAAA'), 'note_image_invalid');
  assert.equal(noteImageRejection(`data:image/jpeg;base64,${'A'.repeat(NOTE_IMAGE_MAX_DATA_URL_LENGTH)}`), 'note_image_too_large');

  const client = createNotesClient({ isDemo: true });
  const note = {
    id: 'note-1', userId: 'demo-user', gameId: 'game-1', body: 'texto',
    imageDataUrl: `data:image/png;base64,${'A'.repeat(NOTE_IMAGE_MAX_DATA_URL_LENGTH)}`,
    createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z',
  };
  const failure = await client.create({ userId: 'demo-user', isDemo: true, note }).then(() => null, (error: unknown) => error);
  assert.ok(failure instanceof DataError);
  assert.equal(failure.code, 'note_image_too_large');
});

test('perfil e console respeitam os limites do banco antes da requisição', async () => {
  const client = new DataClient({});
  const tooLong = (patch: Record<string, string>) => client.updateProfile({ userId: 'demo-user', isDemo: true, patch }).then(() => null, (error: unknown) => error as DataError);
  assert.equal((await tooLong({ name: 'n'.repeat(101) }))?.code, 'profiles_name_length');
  assert.equal((await tooLong({ bio: 'b'.repeat(1001) }))?.code, 'profiles_bio_length');
  assert.equal((await tooLong({ avatar_url: 'http://exemplo.test/a.png' }))?.code, 'profiles_avatar_url_valid');
  assert.equal((await tooLong({ avatar_url: `https://exemplo.test/${'a'.repeat(2048)}` }))?.code, 'profiles_avatar_url_valid');
  const saved = await client.updateProfile({ userId: 'demo-user', isDemo: true, patch: { name: 'n'.repeat(100), avatar_url: 'https://exemplo.test/a.png' } });
  assert.equal(saved.name?.length, 100);

  const platformFailure = await client.setUserPlatform({ userId: 'demo-user', isDemo: true, platform: { igdb_platform_id: 1, name: 'x'.repeat(121) } })
    .then(() => null, (error: unknown) => error as DataError);
  assert.equal(platformFailure?.code, 'user_platforms_fields_valid');
  await client.setUserPlatform({ userId: 'demo-user', isDemo: true, platform: { igdb_platform_id: 6, name: 'PC', abbreviation: 'a'.repeat(41), logo_url: 'http://logo.test/pc.png' } });
  const platform = (await client.readUserPlatforms('demo-user', true)).find(item => item.igdb_platform_id === 6);
  assert.equal(platform?.abbreviation ?? null, null);
  assert.equal(platform?.logo_url ?? null, null);
});

test('perfil com identificador malformado é "indisponível", sem consultar o banco', async () => {
  const client = new DataClient({});
  assert.equal(await client.readProfile('nao-e-um-uuid', false), null);
  const library = await client.readLibrary({ userId: 'u', profileId: 'nao-e-um-uuid', isDemo: false });
  assert.equal(library.profile, null);
  assert.deepEqual([library.favorites.length, library.backlog.length, library.platforms.length], [0, 0, 0]);
});

test('o limite de "Jogaria" vem do detalhe do erro, cru ou já traduzido', () => {
  assert.equal(voteLimitCap(raised('vote_limit_reached', { details: '3' })), 3);
  assert.equal(voteLimitCap(toDataError('votar', 'x', raised('vote_limit_reached', { details: '1' }))), 1);
  assert.equal(voteLimitCap(raised('vote_limit_reached')), null);
  assert.equal(voteLimitCap(raised('vote_limit_reached', { details: '0' })), null);
  assert.equal(voteLimitCap(raised('cycle_closed', { details: '3' })), null);
  assert.equal(voteLimitCap(null), null);
});
