import assert from 'node:assert/strict';
import test from 'node:test';
import { gameCardFacts, genreLabel, genreLabels, platformLabel } from './game-facts';

test('Portuguese Wikidata genres lose the "jogo eletrônico de" wrapping', () => {
  assert.equal(genreLabel('jogo eletrônico de ação-aventura'), 'Ação-aventura');
  assert.equal(genreLabel('jogo de tiro em primeira pessoa'), 'Tiro em primeira pessoa');
  assert.equal(genreLabel('Jogo eletrônico de caixa de areia'), 'Sandbox');
  assert.equal(genreLabel('RPG eletrônico de ação'), 'RPG de ação');
  assert.equal(genreLabel('metroidvania'), 'Metroidvania');
});

test('English Wikidata genres are translated or at least lose the "video game" suffix', () => {
  assert.equal(genreLabel('neo-noir video game'), 'Neo-noir');
  assert.equal(genreLabel('political video game'), 'Político');
  assert.equal(genreLabel('turn-based Japanese role-playing game'), 'JRPG por turnos');
  assert.equal(genreLabel('post-apocalyptic video game'), 'Pós-apocalíptico');
  assert.equal(genreLabel('immersive sim'), 'Immersive sim');
  assert.equal(genreLabel('stealth game'), 'Stealth');
});

test('genre lists drop blanks and labels that end up the same', () => {
  assert.deepEqual(
    genreLabels(['RPG eletrônico', 'Neo-noir video game', 'political video game', 'role-playing video game', ' ']),
    ['RPG', 'Neo-noir', 'Político'],
  );
  assert.deepEqual(genreLabels(['farming simulation game', 'Simulador de vida na fazenda']), ['Simulação de fazenda']);
  assert.deepEqual(genreLabels(null), []);
});

test('platforms use the short names people say', () => {
  assert.deepEqual(
    [
      'Microsoft Windows',
      'macOS',
      'PlayStation 4',
      'Xbox One',
      'Nintendo Switch',
      'PlayStation 5',
      'Xbox Series X e Series S',
      'Android',
      'Sega Genesis',
      'Super Nintendo Entertainment System',
    ].map(platformLabel),
    ['Windows', 'macOS', 'PS4', 'Xbox One', 'Switch', 'PS5', 'Xbox Series X|S', 'Android', 'Mega Drive', 'Super Nintendo'],
  );
  assert.equal(platformLabel('Game Boy Advance'), 'Game Boy Advance');
});

test('gameCardFacts keeps the first genres and short platform names, counting the rest', () => {
  assert.deepEqual(
    gameCardFacts({
      genres: ['Jogo eletrônico de RPG', 'RPG', 'Aventura', 'Estratégia'],
      platforms: ['PlayStation 5', 'Microsoft Windows', 'PC', 'Nintendo Switch', 'Xbox Series X|S', 'Windows'],
      release_year: 2023,
      duration_hours: 75,
    }),
    { genres: ['RPG', 'Aventura'], platforms: ['PS5', 'Windows', 'PC'], morePlatforms: 2, year: 2023, hours: 75 },
  );
  assert.deepEqual(gameCardFacts({}), { genres: [], platforms: [], morePlatforms: 0, year: null, hours: null });
});

test('English catalog genres and long platform names read short in Portuguese', () => {
  assert.deepEqual(genreLabels(['Adventure', 'Puzzle', "Hack and slash/Beat 'em up"]), ['Aventura', 'Quebra-cabeça', 'Hack and slash']);
  assert.equal(platformLabel('PC (Microsoft Windows)'), 'Windows');
  assert.deepEqual(gameCardFacts({ platforms: ['Nintendo Switch', 'PC (Microsoft Windows)', 'Microsoft Windows'] }).platforms, ['Switch', 'Windows']);
});
