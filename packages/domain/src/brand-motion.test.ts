import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BRAND_COMBOS,
  BRAND_FINISH_MS,
  BRAND_PLAY,
  brandBandSlot,
  brandButtonRings,
  brandCharge,
  brandChargeStep,
  brandFinishPose,
  brandLogoRings,
  brandPerimeterBand,
  brandPlayPose,
  brandPressPose,
  brandSoundLevel,
  brandStrikeHaptic,
  brandStrikeVibrationMs,
  BRAND_SOUND_CHARGE,
  brandPlimRecipe,
  planBrandPlay,
  roundedRectPoint,
  brandRectWedges,
} from './brand-motion';

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('a carga só começa depois de um toque rápido e enche em um segundo', () => {
  assert.equal(brandCharge(0), 0);
  assert.equal(brandCharge(150), 0);
  assert.equal(brandCharge(575), 0.5);
  assert.equal(brandCharge(1000), 1);
  assert.equal(brandCharge(5000), 1);
  assert.deepEqual([0, 0.24, 0.25, 0.5, 0.99, 1].map(brandChargeStep), [0, 0, 1, 2, 3, 4]);
});

test('o clique cresce com a carga: som, vibração e pulso', () => {
  assert.deepEqual([0, 0.3, 0.5, 1].map(brandSoundLevel), ['normal', 'normal', 'medium', 'strong']);
  assert.deepEqual([0, 0.5, 1].map(brandStrikeHaptic), ['light', 'lift', 'strong']);
  assert.equal(brandStrikeVibrationMs(0), 10);
  assert.equal(brandStrikeVibrationMs(1), 40);
  assert.equal(brandLogoRings(0).length, 1);
  assert.equal(brandLogoRings(1).length, 2);
  assert.ok(brandLogoRings(1)[0].reach > brandLogoRings(0)[0].reach);
  assert.ok(brandButtonRings(1)[0].width > brandButtonRings(0)[0].width);
  assert.equal(brandButtonRings(0.5).length, 1);
});

test('as faixas de cor seguem a direção: lilás em cima, verde à direita, coral embaixo, amarelo à esquerda', () => {
  assert.deepEqual([brandBandSlot(0, -1), brandBandSlot(1, 0), brandBandSlot(0, 1), brandBandSlot(-1, 0)], [0, 1, 2, 3]);
  assert.deepEqual([0, 0.1, 0.13, 0.25, 0.5, 0.75, 0.9].map(brandPerimeterBand), [0, 0, 1, 1, 2, 3, 0]);
});

test('o carregamento alterna combo e troca, sem repetir o mesmo combo em seguida', () => {
  const plan = planBrandPlay(seeded(7));
  assert.ok(plan.durationMs >= BRAND_PLAY.minPlanMs);
  for (let i = 1; i < plan.combos.length; i++) assert.notEqual(plan.combos[i], plan.combos[i - 1]);
  assert.equal(plan.moves.length, plan.combos.length);
  for (const move of plan.moves) {
    const during = plan.presses.filter((press) => press.at > move.at && press.at < move.at + move.ms);
    assert.equal(during.length, 0);
  }
  for (const press of plan.presses) assert.ok(press.down >= 15 && press.down <= 85, `aperto rápido: ${press.down}`);
  assert.ok(BRAND_COMBOS.length >= 14);
});

test('a pose começa com os botões em casa e trocas levam um botão por cima do outro', () => {
  const plan = planBrandPlay(seeded(3));
  const rest = brandPlayPose(plan, 0);
  assert.deepEqual(rest.x, [0, 1, 0, -1]);
  assert.deepEqual(rest.y, [-1, 0, 1, 0]);
  const swap = plan.moves.find((move) => move.kind === 'swap');
  assert.ok(swap);
  const mid = brandPlayPose(plan, swap.at + swap.ms / 2);
  assert.notEqual(mid.over, -1);
  assert.ok(mid.scale[mid.over] > 1);
  const end = brandPlayPose(plan, swap.at + swap.ms + 1);
  const xs = end.x.map((v) => Math.round(v * 1000) / 1000).sort();
  assert.deepEqual(xs, [-1, 0, 0, 1]);
});

test('um aperto afunda o botão e solta um mini pulso da cor dele', () => {
  const plan = planBrandPlay(seeded(11));
  const press = plan.presses[0];
  const pose = brandPlayPose(plan, press.at + press.down + 5);
  const owner = pose.rings[0].button;
  assert.ok(pose.scale[owner] < 0.8);
  assert.equal(pose.rings.length >= 1, true);
  const later = brandPlayPose(plan, press.at + press.down + press.hold + press.up + 500);
  assert.ok(later.scale.every((s) => s >= 0.5));
});

test('o loop continua depois do fim do plano com os botões em posições válidas', () => {
  const plan = planBrandPlay(seeded(5));
  const pose = brandPlayPose(plan, plan.durationMs * 3 + 10);
  const spots = pose.x.map((x, i) => `${Math.round(x)},${Math.round(pose.y[i])}`).sort();
  assert.deepEqual(spots, ['-1,0', '0,-1', '0,1', '1,0']);
});

test('saída: aperto final, recolhe para o centro e some', () => {
  assert.equal(brandFinishPose(0).buttonScale, 1);
  assert.ok(brandFinishPose(80).buttonScale < 0.7);
  assert.equal(brandFinishPose(BRAND_FINISH_MS).opacity, 0);
  assert.equal(brandFinishPose(BRAND_FINISH_MS).done, true);
  assert.equal(brandFinishPose(BRAND_FINISH_MS - 200).gather > 0, true);
});

test('o clique grande afunda, achata o balão e volta', () => {
  const down = brandPressPose(70);
  assert.equal(down.scale, 0.55);
  assert.ok(down.squashX > 1 && down.squashY < 1);
  const back = brandPressPose(70 + 320);
  assert.equal(back.scale, 1);
  assert.equal(back.flash, 0);
});

test('o plim carregado ganha uma nota grave, final mais longo e, no máximo, um brilho', () => {
  const plain = brandPlimRecipe(0);
  const full = brandPlimRecipe(1);
  assert.equal(plain.tones.length, 2);
  assert.equal(full.tones.length, 4);
  assert.ok(full.gain > plain.gain);
  assert.ok(full.tones.some((tone) => tone.from < 700));
  assert.equal(brandPlimRecipe(BRAND_SOUND_CHARGE.medium).tones.length, 3);
});

test('o contorno de um botão divide as quatro cores em partes iguais do perímetro', () => {
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
  assert.ok(near(roundedRectPoint(200, 44, 12, 0), { x: 100, y: 0 }));
  assert.ok(near(roundedRectPoint(200, 44, 12, 0.25), { x: 200, y: 22 }));
  assert.ok(near(roundedRectPoint(200, 44, 12, 0.5), { x: 100, y: 44 }));
  assert.ok(near(roundedRectPoint(200, 44, 12, 0.75), { x: 0, y: 22 }));
  assert.ok(near(roundedRectPoint(200, 44, 999, 0.25), { x: 200, y: 22 }));
  const wedges = brandRectWedges(200, 44, 12);
  assert.equal(wedges.length, 4);
  const top = roundedRectPoint(200, 44, 12, -1 / 8);
  assert.equal(top.y, 0);
  assert.ok(top.x > 0 && top.x < 100);
});

test('a saída no meio de uma troca encaixa cada botão numa casa diferente', () => {
  const plan = planBrandPlay(seeded(9));
  for (const move of plan.moves) {
    for (const k of [0.25, 0.5, 0.75]) {
      const pose = brandPlayPose(plan, move.at + move.ms * k);
      assert.deepEqual([...pose.settled].sort(), [0, 1, 2, 3]);
    }
  }
});
