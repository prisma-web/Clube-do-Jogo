import assert from 'node:assert/strict';
import test from 'node:test';
import { AVATAR_IMAGE, checkMediaImage, CLUB_PICTURE_IMAGE, imageBytesProblem, imageSideProblem, mediaImageLabels, mediaImageType } from './media-image';

test('picked image types are read the way the server stores them', () => {
  assert.equal(mediaImageType('image/png'), 'image/png');
  assert.equal(mediaImageType(' IMAGE/WEBP '), 'image/webp');
  assert.equal(mediaImageType('image/jpg'), 'image/jpeg');
  assert.equal(mediaImageType('image/heic'), null);
  assert.equal(mediaImageType(undefined), null);
});

test('the limit messages name the rule of each kind of picture', () => {
  assert.equal(imageBytesProblem(AVATAR_IMAGE), 'A imagem passou de 200 KB. Escolha outra imagem.');
  assert.equal(imageSideProblem(AVATAR_IMAGE), 'A imagem passou de 512 px. Escolha outra imagem.');
  assert.equal(imageBytesProblem(CLUB_PICTURE_IMAGE), 'A imagem passou de 435 KB. Escolha outra imagem.');
  assert.equal(mediaImageLabels.keptMetadata, 'Não foi possível tirar a localização e os dados da câmera desta imagem. Escolha outra imagem.');
});

test('the server check answers with the shared copy', () => {
  assert.deepEqual(checkMediaImage(new Uint8Array(), AVATAR_IMAGE), { problem: mediaImageLabels.empty });
  assert.deepEqual(checkMediaImage(new Uint8Array([1, 2, 3, 4]), AVATAR_IMAGE), { problem: mediaImageLabels.wrongType });
  assert.deepEqual(checkMediaImage(new Uint8Array(AVATAR_IMAGE.maxBytes + 1), AVATAR_IMAGE), { problem: imageBytesProblem(AVATAR_IMAGE) });
});
