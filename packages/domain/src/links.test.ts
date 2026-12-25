import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignLinkSlugs,
  gameHref,
  isLinkSlug,
  linkBase,
  linkPath,
  linkSuffix,
  listPath,
  notesHref,
  parseLinkSegment,
  profilePath,
  registrosHref,
  rememberedLink,
  rememberLink,
  slugify,
} from './links';

const HADES = '3f9a2c1e-6b4d-4c1a-9f0e-2d7b8a1c5e3f';

test('slugify keeps the readable part of a title', () => {
  assert.equal(slugify('Hades II'), 'hades-ii');
  assert.equal(slugify('Pokémon HeartGold Version'), 'pokemon-heartgold-version');
  assert.equal(slugify('Pokémon: Edição Ouro'), 'pokemon-edicao-ouro');
  assert.equal(slugify('The Legend of Zelda: Tears of the Kingdom'), 'the-legend-of-zelda-tears-of-the-kingdom');
  assert.equal(slugify("Assassin's Creed IV: Black Flag"), 'assassins-creed-iv-black-flag');
  assert.equal(slugify('Baldur’s Gate 3'), 'baldurs-gate-3');
  assert.equal(slugify('Ratchet & Clank: Rift Apart'), 'ratchet-clank-rift-apart');
  assert.equal(slugify('Final Fantasy VII Remake'), 'final-fantasy-vii-remake');
  assert.equal(slugify('  ...Ôrbita — São João!  '), 'orbita-sao-joao');
  assert.equal(slugify('Lia M. Torres'), 'lia-m-torres');
  assert.equal(slugify('NieR:Automata'), 'nier-automata');
});

test('slugify gives nothing for a title with no Latin letters or digits', () => {
  assert.equal(slugify('ドラゴンクエスト'), '');
  assert.equal(slugify('Ведьмак'), '');
  assert.equal(slugify('!!!'), '');
  assert.equal(slugify(null), '');
});

test('slugify cuts long titles at a word boundary within 60 characters', () => {
  const long = slugify('Os RPGs que mudaram a minha vida quando eu tinha doze anos e jogava no PlayStation da casa da minha avó');
  assert.equal(long, 'os-rpgs-que-mudaram-a-minha-vida-quando-eu-tinha-doze-anos-e');
  assert.ok(long.length <= 60);
  assert.equal(slugify('a'.repeat(80)), 'a'.repeat(60));
  assert.equal(slugify(`${'b'.repeat(59)} cd`), 'b'.repeat(59));
});

test('a record whose name gives no slug falls back to its kind and id', () => {
  assert.equal(linkBase('jogo', { id: HADES, title: 'ドラゴンクエスト' }), 'jogo-3f9a2c1e');
  assert.equal(linkBase('perfil', { id: HADES, name: null }), 'perfil-3f9a2c1e');
  assert.equal(linkBase('lista', { id: HADES, title: '★★★' }), 'lista-3f9a2c1e');
  assert.equal(linkBase('perfil', { id: HADES, name: 'Ana Souza' }), 'ana-souza');
});

test('the earliest record keeps the clean slug; games then use the year, then a number', () => {
  const games = [
    { id: 'c0000000-0000-4000-8000-000000000003', title: 'Resident Evil 4', release_year: 2023, created_at: '2026-03-01' },
    { id: 'c0000000-0000-4000-8000-000000000001', title: 'Resident Evil 4', release_year: 2005, created_at: '2026-01-01' },
    { id: 'c0000000-0000-4000-8000-000000000002', title: 'Resident Evil 4', release_year: 2023, created_at: '2026-02-01' },
    { id: 'c0000000-0000-4000-8000-000000000004', title: 'Resident Evil 4', release_year: null, created_at: '2026-04-01' },
  ];
  assert.deepEqual(Object.fromEntries(assignLinkSlugs('jogo', games)), {
    'c0000000-0000-4000-8000-000000000001': 'resident-evil-4',
    'c0000000-0000-4000-8000-000000000002': 'resident-evil-4-2023',
    'c0000000-0000-4000-8000-000000000003': 'resident-evil-4-2',
    'c0000000-0000-4000-8000-000000000004': 'resident-evil-4-3',
  });
});

test('games imported together give the clean slug to the older release', () => {
  const imported = '2026-09-22T14:00:00Z';
  const games = [
    { id: 'd7f3b24b-e0da-5ae8-812d-ee08963f6b30', title: 'The Legend of Zelda: Ocarina of Time', release_year: 2026, created_at: imported },
    { id: 'e438adf2-f514-5a7e-a313-2795b7651ad8', title: 'The Legend of Zelda: Ocarina of Time', release_year: 1998, created_at: imported },
  ];
  assert.deepEqual(Object.fromEntries(assignLinkSlugs('jogo', games)), {
    'e438adf2-f514-5a7e-a313-2795b7651ad8': 'the-legend-of-zelda-ocarina-of-time',
    'd7f3b24b-e0da-5ae8-812d-ee08963f6b30': 'the-legend-of-zelda-ocarina-of-time-2026',
  });
});

test('profiles and lists only number their duplicates, and slugs still held elsewhere are skipped', () => {
  const people = [
    { id: 'p2', name: 'Ana Souza', created_at: '2026-02-01' },
    { id: 'p1', name: 'Ana Souza', created_at: '2026-01-01' },
    { id: 'p3', name: 'Ana  Souza!', created_at: '2026-03-01' },
  ];
  assert.deepEqual(Object.fromEntries(assignLinkSlugs('perfil', people, ['ana-souza-2'])), {
    p1: 'ana-souza',
    p2: 'ana-souza-3',
    p3: 'ana-souza-4',
  });
});

test('the parser accepts old UUID links and slugs, and nothing else', () => {
  assert.deepEqual(parseLinkSegment(HADES), { id: HADES });
  assert.deepEqual(parseLinkSegment(HADES.toUpperCase()), { id: HADES });
  assert.deepEqual(parseLinkSegment('hades-ii'), { slug: 'hades-ii' });
  assert.deepEqual(parseLinkSegment('Hades-II'), { slug: 'hades-ii' });
  assert.deepEqual(parseLinkSegment('jogo-3f9a2c1e'), { slug: 'jogo-3f9a2c1e' });
  assert.deepEqual(parseLinkSegment('meu-jogo--clube-do-jogo'), { slug: 'meu-jogo--clube-do-jogo' });
  assert.equal(parseLinkSegment(''), null);
  assert.equal(parseLinkSegment(undefined), null);
  assert.equal(parseLinkSegment('-hades'), null);
  assert.equal(parseLinkSegment('hades ii'), null);
  assert.equal(parseLinkSegment('%E0%A4%A'), null);
  assert.equal(parseLinkSegment('..%2F..%2Fadmin'), null);
  assert.equal(parseLinkSegment('https:%2F%2Fevil.example'), null);
  assert.equal(parseLinkSegment('a'.repeat(201)), null);
  assert.equal(isLinkSlug(HADES), false);
});

test('builders use the slug when there is one and the UUID otherwise', () => {
  assert.equal(gameHref({ id: HADES, slug: 'hades-ii' }), '/jogos/hades-ii');
  assert.equal(gameHref({ id: HADES, slug: null }), `/jogos/${HADES}`);
  assert.equal(gameHref({ id: HADES }), `/jogos/${HADES}`);
  assert.equal(gameHref({ id: HADES, slug: '../admin' }), `/jogos/${HADES}`);
  assert.equal(notesHref({ id: HADES, slug: 'hades-ii' }), '/jogos/hades-ii/anotacoes');
  assert.equal(registrosHref({ id: HADES }), `/jogos/${HADES}/registros`);
  assert.equal(listPath({ id: HADES, slug: 'rpgs-que-mudaram-minha-vida' }), '/listas/rpgs-que-mudaram-minha-vida');
  assert.equal(profilePath({ id: 'me', slug: 'lia-torres' }, 'me'), '/perfil');
  assert.equal(profilePath({ id: 'ana souza' }, 'me'), '/perfil/ana%20souza');
  assert.equal(profilePath({ id: 'p1', slug: 'lia-torres' }), '/perfil/lia-torres');
  assert.equal(linkPath('perfil', { id: 'p1', slug: 'lia-torres' }, '/resenhas'), '/perfil/lia-torres/resenhas');
  assert.equal(linkPath('perfil', { id: 'p1', slug: 'lia-torres' }, '//evil.example'), '/perfil/lia-torres');
});

test('the suffix after the record is kept only when it is a plain path', () => {
  assert.equal(linkSuffix('perfil', '/perfil/lia-torres/resenhas'), '/resenhas');
  assert.equal(linkSuffix('jogo', `/jogos/${HADES}`), '');
  assert.equal(linkSuffix('jogo', '/jogos/hades-ii/registros/'), '/registros');
  assert.equal(linkSuffix('jogo', '/listas/hades-ii'), null);
  assert.equal(linkSuffix('lista', '/listas/x/%2F%2Fevil'), null);
});

test('the link memory stays off on a server and keeps the last 2000 links in a browser or the app', () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  gameHref({ id: uuid(1), slug: 'servidor' });
  assert.equal(rememberedLink('jogo', { slug: 'servidor' }), null, 'one visitor never learns from another visitor on the server');
  Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });
  try {
    for (let n = 1; n <= 2001; n += 1) rememberLink('lista', { id: uuid(n), slug: `lista-${n}` });
    rememberLink('lista', { id: uuid(9999), slug: '../fora' });
    assert.equal(rememberedLink('lista', { slug: 'lista-1' }), null, 'the oldest one leaves');
    assert.deepEqual(rememberedLink('lista', { slug: 'lista-2001' }), { id: uuid(2001), slug: 'lista-2001' });
    assert.deepEqual(rememberedLink('lista', { id: uuid(2) }), { id: uuid(2), slug: 'lista-2' });
    assert.equal(rememberedLink('jogo', { slug: 'lista-2' }), null, 'kinds do not mix');
    assert.equal(rememberedLink('lista', { id: uuid(9999) }), null, 'an invalid slug is never kept');
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});
