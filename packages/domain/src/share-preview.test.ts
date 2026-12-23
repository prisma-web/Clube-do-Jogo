import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SHARE_DESCRIPTION_MAX,
  shareClubText,
  shareExcerpt,
  shareGameText,
  shareInviteText,
  shareListText,
  sharePages,
  shareProfileText,
} from './share-preview';

test('the site pages carry the phrases the owner chose', () => {
  assert.deepEqual([sharePages.inicio.title, sharePages.inicio.description], [
    'Clube do Jogo',
    'Junte os amigos, votem em um jogo por mês e descubram quem chega ao final.',
  ]);
  assert.equal(sharePages.buscar.title, 'O que jogar agora?');
  assert.deepEqual([sharePages.landing.title, sharePages.landing.description], [
    'Clube do Jogo: joguem separados, discutam juntos',
    'Seu grupo escolhe um jogo, cada um joga no seu ritmo, e todos se reúnem para discutir. Grátis.',
  ]);
});

test('excerpts keep whole sentences or whole words and never pass the limit', () => {
  assert.equal(shareExcerpt('  Uma   aventura\n épica.  '), 'Uma aventura épica.');
  assert.equal(shareExcerpt(null), '');
  const sentences = 'Primeira frase bem comprida sobre o jogo. Segunda frase que não cabe inteira no limite curto.';
  assert.equal(shareExcerpt(sentences, 60), 'Primeira frase bem comprida sobre o jogo.');
  const words = shareExcerpt('palavra '.repeat(80));
  assert.ok(words.length <= SHARE_DESCRIPTION_MAX, String(words.length));
  assert.match(words, /palavra…$/);
  assert.equal(shareExcerpt('x'.repeat(300)).length, SHARE_DESCRIPTION_MAX);
});

test('a game is its title and year, then its synopsis or its facts, with no brand', () => {
  const game = { title: 'Hollow Knight', release_year: 2017, description: 'Uma aventura de ação épica.', genres: ['Metroidvania'], platforms: ['PC', 'Switch'] };
  assert.deepEqual(shareGameText(game), { title: 'Hollow Knight (2017)', description: 'Uma aventura de ação épica.', alt: 'Capa de Hollow Knight' });
  const bare = shareGameText({ ...game, release_year: null, description: '  ' });
  assert.equal(bare.title, 'Hollow Knight');
  assert.ok(bare.description.includes('PC'), bare.description);
  assert.ok(!bare.description.includes('Clube do Jogo'));
});

test('a list says how many games and who chose them', () => {
  assert.deepEqual(shareListText({ title: 'Terror de PS1 no escuro', description: 'Câmera fixa, pouca munição e luz apagada', count: 12, owner: 'Bruno Teixeira' }), {
    title: 'Terror de PS1 no escuro',
    description: 'Câmera fixa, pouca munição e luz apagada. 12 jogos escolhidos por Bruno Teixeira',
    alt: 'Capas da lista Terror de PS1 no escuro',
  });
  assert.equal(shareListText({ title: 'Um', count: 1, owner: 'Ana' }).description, '1 jogo escolhido por Ana');
  assert.equal(shareListText({ title: 'Vazia', count: 0, owner: 'Ana' }).description, 'Lista de Ana');
  assert.equal(shareListText({ title: 'Vazia', count: 0 }).description, 'Lista de jogos');
});

test('a profile shows the bio, or else the favourites', () => {
  assert.equal(shareProfileText({ name: 'Ana Ribeiro', bio: 'Metroidvanias e café.', favorites: ['Celeste'] }).description, 'Metroidvanias e café.');
  const favourites = shareProfileText({ name: 'Ana', favorites: ['Hollow Knight', 'Celeste', 'Hades'] });
  assert.equal(favourites.description, 'Favoritos: Hollow Knight, Celeste e Hades');
  assert.equal(favourites.alt, 'Foto de Ana e seus jogos favoritos');
  assert.deepEqual(shareProfileText({ name: 'Elisa', favorites: [] }), { title: 'Elisa', description: 'Jogos, listas e resenhas', alt: 'Foto de Elisa' });
});

test('an invite names the club, who invited and the size, and a club link only its name', () => {
  assert.deepEqual(shareInviteText({ club: 'Clube indie', inviter: 'Explorador do catálogo', members: 5 }), {
    title: 'Clube indie',
    description: 'Explorador do catálogo convidou você · 5 membros',
    alt: 'Imagem do clube Clube indie',
  });
  assert.equal(shareInviteText({ club: 'Só eu', members: 1 }).description, 'Você recebeu um convite · 1 membro');
  const club = shareClubText(' Clube retrô ');
  assert.equal(club.title, 'Clube retrô');
  assert.equal(club.description, sharePages.inicio.description);
});
