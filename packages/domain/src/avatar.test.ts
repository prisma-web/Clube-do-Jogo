import assert from 'node:assert/strict';
import test from 'node:test';
import { imageAvatarLabels } from './labels';
import {
  AVATAR_ZOOM_MAX,
  AVATAR_ZOOM_MIN,
  avatarContentPosition,
  imageAvatarUrl,
  sameAvatarUrl,
  avatarCropAfterPan,
  avatarCropAfterZoom, croppedImageArea, croppedImageFraction,
  avatarCropPlacement,
  avatarImageStyle,
  avatarNativeTransform,
  avatarPreviewOffset,
  cropFrameSize,
  sameAvatarCrop,
  DEFAULT_AVATAR_CROP,
  DEFAULT_AVATAR_SELECTION_CROP,
  normalizeAvatarCrop,
  largestImageUrl,
  zoomValueLabel,
} from './avatar';
import type { AvatarCrop } from './types';

test('avatar crop uses the shared defaults and clamps every boundary', () => {
  assert.deepEqual(normalizeAvatarCrop(), DEFAULT_AVATAR_CROP);
  assert.deepEqual(normalizeAvatarCrop({ x: -1, y: 101, zoom: 3 }), { x: 0, y: 100, zoom: 2.5 });
  assert.deepEqual(normalizeAvatarCrop({ x: 0, y: 100, zoom: 1 }), { x: 0, y: 100, zoom: 1 });
});

test('the zoom limits are the ones the crop is clamped to, and a new pick starts slightly zoomed in', () => {
  assert.equal(normalizeAvatarCrop({ zoom: 0 }).zoom, AVATAR_ZOOM_MIN);
  assert.equal(normalizeAvatarCrop({ zoom: 99 }).zoom, AVATAR_ZOOM_MAX);
  assert.deepEqual(DEFAULT_AVATAR_SELECTION_CROP, { x: 50, y: 50, zoom: 1.1 });
  assert.deepEqual(normalizeAvatarCrop(DEFAULT_AVATAR_SELECTION_CROP), DEFAULT_AVATAR_SELECTION_CROP);
});

test('crop copy names the person and shows the zoom with two decimals', () => {
  assert.equal(zoomValueLabel(1.1), '1.10x');
  assert.equal(zoomValueLabel(2.5), '2.50x');
  assert.equal(imageAvatarLabels.zoomOf('Sua foto'), 'Zoom de Sua foto');
  assert.equal(imageAvatarLabels.frameOf('Sua foto'), 'Enquadramento de Sua foto. Setas movem, mais e menos mudam o zoom.');
});

test('invalid avatar crop values fall back without producing NaN styles', () => {
  const crop = normalizeAvatarCrop({ x: Number.NaN, y: Number.POSITIVE_INFINITY, zoom: Number.NEGATIVE_INFINITY });
  assert.deepEqual(crop, DEFAULT_AVATAR_CROP);
  assert.deepEqual(avatarImageStyle(crop), {
    objectPosition: '50% 50%',
    transform: 'scale(1)',
    transformOrigin: '50% 50%',
  });
});

function webPoint(crop: { x: number; y: number; zoom: number }, size: number, px: number, py: number) {
  const ox = (crop.x / 100) * size;
  const oy = (crop.y / 100) * size;
  return [ox + crop.zoom * (px - ox), oy + crop.zoom * (py - oy)];
}

function nativePoint(transform: ReturnType<typeof avatarNativeTransform>, size: number, px: number, py: number) {
  const [tx, ty, s] = transform as [{ translateX: number }, { translateY: number }, { scale: number }];
  const c = size / 2;
  return [c + tx.translateX + s.scale * (px - c), c + ty.translateY + s.scale * (py - c)];
}

test('native avatar transform puts every image point where the web crop does', () => {
  const crops = [
    { x: 82.43055555555556, y: 10, zoom: 1.8229292608973129 },
    { x: 38.2, y: 59.4, zoom: 1.05 },
    { x: 0, y: 100, zoom: 2.5 },
    { x: 50, y: 50, zoom: 1 },
  ];
  for (const crop of crops) {
    for (const size of [32, 40, 88, 236]) {
      const transform = avatarNativeTransform(crop, size);
      for (const [px, py] of [[0, 0], [size, 0], [0, size], [size, size], [size * 0.3, size * 0.7]]) {
        const [wx, wy] = webPoint(crop, size, px, py);
        const [nx, ny] = nativePoint(transform, size, px, py);
        assert.ok(Math.abs(wx - nx) < 1e-9 && Math.abs(wy - ny) < 1e-9, `${JSON.stringify(crop)} @${size}: (${px},${py})`);
      }
    }
  }
});

test('native avatar transform only uses numbers, normalizes the crop and is identity without one', () => {
  assert.deepEqual(avatarNativeTransform(null, 40), [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }]);
  const clamped = avatarNativeTransform({ x: 150, y: -10, zoom: 9 }, 100);
  assert.deepEqual(clamped, [{ translateX: -75 }, { translateY: 75 }, { scale: 2.5 }]);
  for (const step of avatarNativeTransform({ x: Number.NaN, y: 12.5, zoom: 1.8229292608973129 }, 88)) {
    for (const value of Object.values(step)) assert.ok(typeof value === 'number' && Number.isFinite(value));
  }
});

const FRAME = 240;
const SQUARE = { width: 800, height: 800 };
const LANDSCAPE = { width: 1500, height: 1000 };
const PORTRAIT = { width: 1000, height: 1500 };
type Size = { width: number; height: number };
type Rect = { left: number; top: number; width: number; height: number };

function coverSize(image: Size) {
  const scale = Math.max(FRAME / image.width, FRAME / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

function rendererRect(image: Size, crop: AvatarCrop): Rect {
  const { width, height } = coverSize(image);
  const origin = { x: (FRAME * crop.x) / 100, y: (FRAME * crop.y) / 100 };
  const left = ((FRAME - width) * crop.x) / 100;
  const top = ((FRAME - height) * crop.y) / 100;
  return {
    left: origin.x + crop.zoom * (left - origin.x),
    top: origin.y + crop.zoom * (top - origin.y),
    width: width * crop.zoom,
    height: height * crop.zoom,
  };
}

function editorRect(image: Size, crop: AvatarCrop): Rect {
  const { width, height } = coverSize(image);
  const center = FRAME / 2;
  const offset = avatarPreviewOffset(FRAME, image, crop);
  return {
    left: center + crop.zoom * ((FRAME - width) / 2 - center) + offset.x,
    top: center + crop.zoom * ((FRAME - height) / 2 - center) + offset.y,
    width: width * crop.zoom,
    height: height * crop.zoom,
  };
}

function assertSameRect(actual: Rect, expected: Rect, label: string) {
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    assert.ok(Math.abs(actual[key] - expected[key]) < 1e-6, `${label}: ${key} do editor ${actual[key]} ≠ renderizador ${expected[key]}`);
  }
}

test('a prévia do editor desenha a imagem onde o avatar salvo vai desenhar', () => {
  for (const [name, image] of [['quadrada', SQUARE], ['3:2', LANDSCAPE], ['2:3', PORTRAIT]] as const) {
    for (const zoom of [1, 1.1, 1.75, 2.5]) {
      for (const [x, y] of [[0, 0], [50, 50], [100, 100], [20, 80], [73, 4]]) {
        const crop = { x, y, zoom };
        assertSameRect(editorRect(image, crop), rendererRect(image, crop), `${name} ${JSON.stringify(crop)}`);
      }
    }
  }
});

function placementRect(image: Size | null, crop: AvatarCrop): Rect {
  const placed = avatarCropPlacement(crop, FRAME, image);
  return {
    left: placed.translateX + (placed.width * (1 - placed.scale)) / 2,
    top: placed.translateY + (placed.height * (1 - placed.scale)) / 2,
    width: placed.width * placed.scale,
    height: placed.height * placed.scale,
  };
}

test('the native crop placement draws the image where the saved avatar is drawn', () => {
  for (const [name, image] of [['square', SQUARE], ['3:2', LANDSCAPE], ['2:3', PORTRAIT]] as const) {
    for (const zoom of [1, 1.1, 1.75, 2.5]) {
      for (const [x, y] of [[0, 0], [50, 50], [100, 100], [20, 80], [73, 4]]) {
        const crop = { x, y, zoom };
        assertSameRect(placementRect(image, crop), rendererRect(image, crop), `${name} ${JSON.stringify(crop)}`);
      }
    }
  }
});

test('without the image size the placement treats the image as square, and it clamps the crop', () => {
  assertSameRect(placementRect(null, { x: 10, y: 90, zoom: 2 }), rendererRect(SQUARE, { x: 10, y: 90, zoom: 2 }), 'unknown size');
  assert.deepEqual(avatarCropPlacement({ x: -5, y: 140, zoom: 9 }, FRAME, SQUARE), avatarCropPlacement({ x: 0, y: 100, zoom: 2.5 }, FRAME, SQUARE));
});

test('content position plus the native transform draws any image like the web avatar', () => {
  for (const image of [SQUARE, LANDSCAPE, PORTRAIT]) {
    for (const crop of [{ x: 0, y: 0, zoom: 1 }, { x: 20, y: 80, zoom: 1.8 }, { x: 100, y: 35, zoom: 2.5 }]) {
      const position = avatarContentPosition(crop);
      const cover = coverSize(image);
      const at = { x: ((FRAME - cover.width) * parseFloat(position.left)) / 100, y: ((FRAME - cover.height) * parseFloat(position.top)) / 100 };
      const [left, top] = nativePoint(avatarNativeTransform(crop, FRAME), FRAME, at.x, at.y);
      const expected = rendererRect(image, crop);
      assert.ok(Math.abs(left - expected.left) < 1e-6 && Math.abs(top - expected.top) < 1e-6, `${image.width}x${image.height} ${JSON.stringify(crop)}`);
    }
  }
  assert.deepEqual(avatarContentPosition(null), { left: '50%', top: '50%' });
  assert.deepEqual(avatarContentPosition({ x: -3, y: 112.5 }), { left: '0%', top: '100%' });
});

test('sem tamanho da imagem a prévia trata como quadrada', () => {
  assert.deepEqual(avatarPreviewOffset(FRAME, null, { x: 0, y: 100, zoom: 2 }), avatarPreviewOffset(FRAME, SQUARE, { x: 0, y: 100, zoom: 2 }));
});

test('o deslocamento é o da sobra que o recorte pede', () => {
  assert.deepEqual(avatarPreviewOffset(FRAME, SQUARE, { x: 0, y: 100, zoom: 1 }), { x: 0, y: 0 });
  assert.deepEqual(avatarPreviewOffset(FRAME, SQUARE, { x: 0, y: 100, zoom: 2 }), { x: 120, y: -120 });
  assert.deepEqual(avatarPreviewOffset(FRAME, LANDSCAPE, { x: 0, y: 0, zoom: 1 }), { x: 60, y: 0 });
  assert.deepEqual(avatarPreviewOffset(FRAME, PORTRAIT, { x: 0, y: 100, zoom: 1 }), { x: 0, y: -60 });
  assert.deepEqual(avatarPreviewOffset({ width: 300, height: 400 }, SQUARE, { x: 0, y: 0, zoom: 1 }), { x: 50, y: 0 });
});

test('arrastar move a imagem junto com o dedo', () => {
  for (const [name, image] of [['quadrada', SQUARE], ['3:2', LANDSCAPE], ['2:3', PORTRAIT]] as const) {
    for (const zoom of [1.5, 2]) {
      const start = { x: 50, y: 50, zoom };
      const moved = avatarCropAfterPan(start, { x: 20, y: -15 }, FRAME, image);
      const before = rendererRect(image, start);
      const after = rendererRect(image, moved);
      assert.ok(Math.abs(after.left - before.left - 20) < 1e-6, `${name} zoom ${zoom}: andou ${after.left - before.left} na horizontal`);
      assert.ok(Math.abs(after.top - before.top + 15) < 1e-6, `${name} zoom ${zoom}: andou ${after.top - before.top} na vertical`);
    }
  }
});

test('num eixo sem sobra o arrasto não muda o recorte', () => {
  const start = { x: 30, y: 70, zoom: 1 };
  assert.deepEqual(avatarCropAfterPan(start, { x: 40, y: 40 }, FRAME, SQUARE), start);
  const landscape = avatarCropAfterPan(start, { x: 30, y: 40 }, FRAME, LANDSCAPE);
  assert.equal(landscape.y, 70);
  assert.ok(landscape.x < 30, 'na 3:2 sobra imagem na horizontal');
  const portrait = avatarCropAfterPan(start, { x: 30, y: 40 }, FRAME, PORTRAIT);
  assert.equal(portrait.x, 30);
  assert.ok(portrait.y < 70, 'na 2:3 sobra imagem na vertical');
});

test('o arrasto para na borda da imagem', () => {
  assert.deepEqual(avatarCropAfterPan({ x: 50, y: 50, zoom: 2 }, { x: 1000, y: -1000 }, FRAME, SQUARE), { x: 0, y: 100, zoom: 2 });
});

test('o zoom com pinça mantém o ponto entre os dedos no lugar', () => {
  for (const image of [SQUARE, LANDSCAPE, PORTRAIT]) {
    const start = { x: 40, y: 60, zoom: 1.2 };
    const at = { x: 70, y: 150 };
    const before = rendererRect(image, start);
    const content = { x: (at.x - before.left) / before.width, y: (at.y - before.top) / before.height };
    const zoomed = avatarCropAfterZoom(start, 2, at, FRAME, image);
    const after = rendererRect(image, zoomed);
    assert.equal(zoomed.zoom, 2);
    assert.ok(Math.abs(after.left + content.x * after.width - at.x) < 1e-3, `${image.width}x${image.height}: x`);
    assert.ok(Math.abs(after.top + content.y * after.height - at.y) < 1e-3, `${image.width}x${image.height}: y`);
  }
  assert.equal(avatarCropAfterZoom({ x: 50, y: 50, zoom: 2 }, 9, { x: 0, y: 0 }, FRAME, SQUARE).zoom, 2.5);
});

test('a crop dragged in a wide frame follows the finger on each axis', () => {
  const frame = { width: 360, height: 160 };
  const image = { width: 1000, height: 1000 };
  const start = { x: 50, y: 50, zoom: 1 };
  assert.deepEqual(avatarCropAfterPan(start, { x: 0, y: 100 }, frame, image), { x: 50, y: 0, zoom: 1 });
  assert.deepEqual(avatarCropAfterPan(start, { x: 40, y: 0 }, frame, image), start);
});

test('a área cortada da imagem é a mesma que o editor mostra na moldura', () => {
  const frame = { width: 300, height: 400 };
  assert.deepEqual(croppedImageArea({ x: 50, y: 50, zoom: 1 }, frame, { width: 1000, height: 400 }), { x: 350, y: 0, width: 300, height: 400 });
  assert.deepEqual(croppedImageArea({ x: 100, y: 0, zoom: 2 }, frame, { width: 300, height: 400 }), { x: 150, y: 0, width: 150, height: 200 });
});

test('the enlarged photo asks the host for its large version, and leaves other links alone', () => {
  for (const [small, large] of [
    ['https://images.igdb.com/igdb/image/upload/t_cover_big/co65ac.jpg', 'https://images.igdb.com/igdb/image/upload/t_1080p/co65ac.jpg'],
    ['https://lh3.googleusercontent.com/a/AbC-12=s96-c', 'https://lh3.googleusercontent.com/a/AbC-12=s1024'],
    ['https://cdn.discordapp.com/avatars/1/a.png?size=128', 'https://cdn.discordapp.com/avatars/1/a.png?size=1024'],
    ['https://cdn.discordapp.com/avatars/1/a.png', 'https://cdn.discordapp.com/avatars/1/a.png'],
    ['https://example.com/t_thumb/a.webp', 'https://example.com/t_thumb/a.webp'],
  ]) assert.equal(largestImageUrl(small), large);
});

test('an image becomes an avatar only through an https address', () => {
  assert.equal(imageAvatarUrl('https://images.igdb.com/a.jpg', null), 'https://images.igdb.com/a.jpg');
  assert.equal(imageAvatarUrl('//images.igdb.com/a.jpg', null), '//images.igdb.com/a.jpg');
  assert.equal(imageAvatarUrl('/api/local-catalog/x/cover.webp', 'https://clube.example/'), 'https://clube.example/api/local-catalog/x/cover.webp');
  assert.equal(imageAvatarUrl('/api/local-catalog/x/cover.webp', 'http://localhost:3000'), null);
  assert.equal(imageAvatarUrl('/api/local-catalog/x/cover.webp', null), null);
  assert.equal(imageAvatarUrl('http://insecure.example/a.jpg', null), null);
  assert.equal(imageAvatarUrl(`https://a.example/${'x'.repeat(2048)}`, null), null);
});

test('a 3:4 cover crop is the same share of the image at any decoded size', () => {
  const frame = { width: 300, height: 400 };
  assert.deepEqual(croppedImageFraction({ x: 50, y: 50, zoom: 1 }, frame, { width: 800, height: 800 }), { x: 0.125, y: 0, width: 0.75, height: 1 });
  assert.deepEqual(croppedImageFraction({ x: 0, y: 100, zoom: 2 }, frame, { width: 400, height: 400 }), croppedImageFraction({ x: 0, y: 100, zoom: 2 }, frame, { width: 1600, height: 1600 }));
});

test('the current avatar matches whether it was saved with https or a protocol-relative address', () => {
  assert.equal(sameAvatarUrl('//images.igdb.com/a.jpg', 'https://images.igdb.com/a.jpg'), true);
  assert.equal(sameAvatarUrl('https://images.igdb.com/a.jpg', '//images.igdb.com/a.jpg'), true);
  assert.equal(sameAvatarUrl('https://images.igdb.com/a.jpg', 'https://images.igdb.com/b.jpg'), false);
  assert.equal(sameAvatarUrl('http://images.igdb.com/a.jpg', 'https://images.igdb.com/a.jpg'), false);
  assert.equal(sameAvatarUrl(null, null), false);
  assert.equal(sameAvatarUrl('', ''), false);
});

test('a crop frame fills the room up to its widest size and keeps its aspect ratio', () => {
  assert.deepEqual(cropFrameSize(358, 1, 272), { width: 272, height: 272 });
  assert.deepEqual(cropFrameSize(240, 1, 272), { width: 240, height: 240 });
  assert.deepEqual(cropFrameSize(180, 3 / 4), { width: 180, height: 240 });
  assert.deepEqual(cropFrameSize(360, 9 / 4), { width: 360, height: 160 });
  assert.deepEqual(cropFrameSize(300, 0), { width: 300, height: 300 });
  assert.deepEqual(cropFrameSize(-5, 1), { width: 1, height: 1 });
  assert.deepEqual(cropFrameSize(NaN, 1), { width: 1, height: 1 });
  assert.deepEqual(cropFrameSize(Infinity, 1, 272), { width: 272, height: 272 });
  assert.deepEqual(cropFrameSize(300, 1, NaN), { width: 300, height: 300 });
});

test('two crops are the same when they frame the image the same way', () => {
  assert.equal(sameAvatarCrop({ x: 50, y: 50, zoom: 1 }, DEFAULT_AVATAR_CROP), true);
  assert.equal(sameAvatarCrop(null, DEFAULT_AVATAR_CROP), true);
  assert.equal(sameAvatarCrop({ x: 50, y: 50, zoom: 1.1 }, DEFAULT_AVATAR_CROP), false);
  assert.equal(sameAvatarCrop({ x: 120, y: 0, zoom: 1 }, { x: 100, y: 0, zoom: 1 }), true);
});
