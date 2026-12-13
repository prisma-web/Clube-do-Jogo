import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mock, test } from 'node:test';
import type { RankingItem } from '@clube-do-jogo/domain';

const require = createRequire(import.meta.url);
const kitDir = `${process.cwd()}/node_modules/canvaskit-wasm/bin/full/`;
const CanvasKitInit = require(`${kitDir}canvaskit.js`) as (options: { locateFile: (file: string) => string }) => Promise<unknown>;
const { JsiSkApi } = require('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia') as { JsiSkApi: (kit: unknown) => typeof import('@shopify/react-native-skia').Skia };
const types = require('@shopify/react-native-skia/lib/commonjs/skia/types') as typeof import('@shopify/react-native-skia');
const { AlphaType, ColorType } = types;

const Skia = JsiSkApi(await CanvasKitInit({ locateFile: (file) => kitDir + file }));
mock.module('@shopify/react-native-skia', { namedExports: { ...types, Skia } });
const { CARD_FONT, cardSprite, paintCardBack, paintCardBase, paintCardOver } = await import('../../apps/mobile/src/areas/voting/deck/card-paint');
const { CARD_ROOM } = await import('../../apps/mobile/src/areas/voting/deck/geometry');

const look = { theme: 'deluxe', accent: '#c9a24a' };
const provider = Skia.TypefaceFontProvider.Make();
for (const weight of [800, 900]) {
  const face = Skia.Typeface.MakeFreeTypeFaceFromData(Skia.Data.fromBytes(new Uint8Array(readFileSync(`apps/mobile/assets/fonts/Geist-${weight}.ttf`))));
  if (face) provider.registerFont(face, CARD_FONT);
}
const fonts = { provider };

function cover(width: number, height: number) {
  const surface = Skia.Surface.Make(width, height);
  assert.ok(surface);
  surface.getCanvas().drawColor(Skia.Color('#3355ff'));
  return surface.makeImageSnapshot();
}

const game = (id: string, title: string, extra: Partial<RankingItem['game']> = {}) =>
  ({ game: { id, title, image_url: 'x', genres: ['RPG', 'Ação'], platforms: ['PC', 'PlayStation 5', 'Xbox Series', 'Switch'], release_year: 2024, duration_hours: 40, ...extra }, votedByMe: false, addedAt: '2026-12-01' }) as unknown as RankingItem;

function alphaAt(image: ReturnType<typeof cover>, x: number, y: number): number {
  const pixels = image.readPixels(Math.round(x), Math.round(y), { width: 1, height: 1, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 });
  assert.ok(pixels instanceof Uint8Array);
  return pixels[3];
}

test('a card face is painted in Skia at the sprite size, opaque inside the card and clear in the shadow room corner', () => {
  const width = 300;
  const px = 2;
  for (const [item, art] of [
    [game('g-1', 'Hades II'), cover(600, 900)],
    [game('g-2', 'The Legend of Zelda: Tears of the Kingdom'), cover(1280, 720)],
    [game('g-3', 'Sem capa', { release_year: null, platforms: [] }), null],
  ] as const) {
    const base = paintCardBase(item, art, width, px, look);
    const over = paintCardOver(fonts, item, art, width, px, look);
    assert.equal(base.width(), Math.ceil((width + CARD_ROOM * 2) * px));
    assert.equal(over.width(), Math.ceil(width * px));
    assert.equal(alphaAt(base, (CARD_ROOM + width / 2) * px, (CARD_ROOM + width * 0.7) * px), 255);
    assert.equal(alphaAt(base, 1, 1), 0);
    const sprite = cardSprite(item, art, base, over, width);
    assert.equal(sprite.bleedBand, art !== null && art.width() < art.height());
  }
});

test('the card back is painted without its art files too, so a missing asset never leaves a blank card', () => {
  const back = paintCardBack(fonts, null, null, 300, 2, look);
  assert.equal(alphaAt(back, (CARD_ROOM + 150) * 2, (CARD_ROOM + 200) * 2), 255);
});
