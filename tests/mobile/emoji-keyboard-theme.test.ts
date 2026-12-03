import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emojiKeyboardTheme, emojiKeyboardTranslation } from '../../apps/mobile/src/features/timeline/emoji-keyboard-theme';
import { themePalettes } from '../../apps/mobile/src/theme/palette';

test('emojiKeyboardTheme maps the dark original palette onto every keyboard slot', () => {
  assert.deepEqual(emojiKeyboardTheme(themePalettes.original), {
    container: '#101014',
    header: '#a1a1aa',
    skinTonesContainer: 'rgba(255,255,255,0.035)',
    category: {
      icon: '#8e8e97',
      iconActive: '#0a0a0e',
      container: 'rgba(255,255,255,0.025)',
      containerActive: '#10d0f0',
    },
    search: {
      background: 'rgba(255,255,255,0.025)',
      text: '#f4f4f5',
      placeholder: '#8e8e97',
      icon: '#a1a1aa',
    },
  });
});

test('emojiKeyboardTheme follows a light palette instead of hardcoding dark', () => {
  const light = emojiKeyboardTheme(themePalettes['peaceful-island']);
  assert.equal(light.container, '#fff8e7');
  assert.equal(light.search.text, '#4a3726');
  assert.equal(light.search.placeholder, '#715b45');
  assert.equal(light.search.background, '#fffbef');
  assert.equal(light.category.containerActive, '#17766c');
  assert.equal(light.category.iconActive, '#ffffff');
});

test('emojiKeyboardTranslation names every category in Portuguese', () => {
  assert.deepEqual(emojiKeyboardTranslation, {
    recently_used: 'Usado recentemente',
    smileys_emotion: 'Sorrisos & Emoções',
    people_body: 'Pessoas & Corpo',
    animals_nature: 'Animais & Natureza',
    food_drink: 'Comida & Bebida',
    travel_places: 'Viagens & Lugares',
    activities: 'Atividades',
    objects: 'Objetos',
    symbols: 'Símbolos',
    flags: 'Bandeiras',
    search: 'Buscar emoji',
  });
});
