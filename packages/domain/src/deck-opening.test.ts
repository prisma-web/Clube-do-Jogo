import assert from 'node:assert/strict';
import test from 'node:test';
import { BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';
import {
  advanceDeckClock,
  DECK_BEATS,
  DECK_BUILD,
  DECK_FINALE,
  DECK_IMPACT,
  DECK_MARK,
  DECK_STEP_MAX_MS,
  deckBuildGlow,
  deckBuildPose,
  deckContactRing,
  deckFlash,
  deckFlipPose,
  deckLandAt,
  deckLandRing,
  deckMarkPose,
  deckOpeningMs,
  impactKick,
  impactTime,
  phase,
  tossedCard,
} from './deck-opening';
import { DECK_STREAM_SPRITES, placeDust, placeStreaks, placeStreams, placeWisps, type Placed } from './deck-particles';
import { deckSoundRecipe } from './deck-sound';
import { QUICK_DECK_ENTRANCE as E } from './quick-voting-card';
import { soundSeconds } from './sound';

const total = deckOpeningMs(false);
const HEIGHT = 420;

function spots(count: number) {
  return Array.from({ length: count }, () => {
    const spot = { size: 0, x: 0, y: 0, set: (scos: number, ssin: number, tx: number, ty: number) => {
      spot.size = Math.hypot(scos, ssin) * 128;
      spot.x = tx + (scos - ssin) * 64;
      spot.y = ty + (ssin + scos) * 64;
    } };
    return spot satisfies Placed;
  });
}

const drawn = (list: readonly { size: number }[]) => list.filter((spot) => spot.size > 0).length;

test('the clock follows the frame time, starts from zero and stops at the end', () => {
  assert.equal(advanceDeckClock(0, 16.7, total), 16.7);
  assert.equal(advanceDeckClock(-1, null, total), 0);
  assert.equal(advanceDeckClock(0, undefined, total), 0);
  assert.equal(advanceDeckClock(40, -5, total), 40);
  assert.equal(advanceDeckClock(total - 10, 40, total), total);
  assert.equal(advanceDeckClock(total, 16, total), total);
});

test('a late frame advances the opening by at most the step cap, so no pose is skipped', () => {
  assert.equal(advanceDeckClock(100, 430, total), 100 + DECK_STEP_MAX_MS);
});

test('the opening ends after the last button enters, or after the short fade with reduced motion', () => {
  assert.equal(total, E.buttonsAt + E.buttonsStagger * 2 + E.buttonsDuration);
  assert.equal(deckOpeningMs(true), E.reducedDuration);
  assert.ok(total <= 2000);
});

test('the beats run in order: energy lands on every button, they are pressed, the card is born, the pile turns and hits', () => {
  const b = DECK_BUILD;
  const order = [deckLandAt(0), deckLandAt(3), b.bubbleAt + b.bubbleMs, b.pressAt, b.contactAt, b.growAt, b.dealAt, E.flipAt, E.burstAt, E.fanAt];
  assert.deepEqual([...order].sort((a, c) => a - c), order);
  assert.ok(b.dealAt + (E.maxCards - 2) * b.dealStagger < E.flipAt);
  assert.deepEqual(DECK_BEATS.map((beat) => beat.at), DECK_BEATS.map((beat) => beat.at).sort((a, c) => a - c));
});

test('the energy ends on the button of its own colour', () => {
  const width = 300;
  const list = spots(DECK_STREAM_SPRITES);
  const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
  for (let slot = 0; slot < BRAND_BUTTONS.length; slot++) {
    const lead = list[slot * DECK_BUILD.streamSprites];
    const distance = (t: number) => {
      placeStreams(list, t, 0, 0, width);
      return Math.hypot(lead.x - BRAND_BUTTONS[slot].x * home, lead.y - BRAND_BUTTONS[slot].y * home);
    };
    assert.ok(distance(20) > width * 0.4);
    assert.ok(distance(deckLandAt(slot) - 1) < width * 0.03);
  }
  placeStreams(list, DECK_BUILD.streamsEnd, 0, 0, width);
  assert.equal(drawn(list), 0);
});

test('each button appears when its energy lands, with a ring of its colour', () => {
  assert.equal(deckMarkPose(deckLandAt(0) - 1), null);
  const between = deckMarkPose(deckLandAt(1) + 60)!;
  assert.ok(between.buttons[0] > 0 && between.buttons[1] > 0);
  assert.deepEqual(between.buttons.slice(2), [0, 0]);
  assert.equal(deckLandRing(deckLandAt(2) - 1, 2), null);
  assert.ok(deckLandRing(deckLandAt(2), 2)!.alpha > 0.8);
  assert.equal(deckLandRing(deckLandAt(2) + DECK_BUILD.landRingMs, 2), null);
});

test('the four buttons sink together, touch the bottom at the contact and come back', () => {
  assert.equal(deckMarkPose(DECK_BUILD.pressAt)!.sink, 0);
  assert.equal(deckMarkPose(DECK_BUILD.contactAt)!.sink, 1);
  assert.ok(deckMarkPose(DECK_BUILD.releaseAt + DECK_BUILD.releaseMs - 1)!.sink < 0.01);
  assert.equal(deckContactRing(DECK_BUILD.contactAt - 1), null);
  assert.ok(deckContactRing(DECK_BUILD.contactAt)!.alpha > 0.9);
});

test('the live logo hands over to the one printed on the card at the same size and place', () => {
  const at = DECK_BUILD.growAt + DECK_BUILD.growMs;
  const live = deckMarkPose(at - 0.001)!;
  const card = deckBuildPose(at, 0, 7, HEIGHT);
  assert.ok(Math.abs(live.scale - card.s) < 0.01);
  const pivot = HEIGHT / 2;
  const printed = card.y + pivot + ((DECK_MARK.top - 0.5) * HEIGHT - pivot) * card.s;
  assert.ok(Math.abs(live.lift * (DECK_MARK.top - 0.5) * HEIGHT - printed) < 0.5);
  assert.equal(deckMarkPose(at), null);
});

test('the main card is born first and the others only snap in behind it', () => {
  assert.equal(deckBuildPose(DECK_BUILD.growAt - 1, 0, 7, HEIGHT).shown, false);
  assert.equal(deckBuildPose(DECK_BUILD.growAt, 0, 7, HEIGHT).shown, true);
  assert.ok(deckBuildPose(DECK_BUILD.growAt, 0, 7, HEIGHT).inset > 0);
  for (let behind = 1; behind < E.maxCards; behind++) {
    assert.equal(deckBuildPose(DECK_BUILD.growAt, behind, 7, HEIGHT).shown, false);
    assert.equal(deckBuildPose(E.flipAt, behind, 7, HEIGHT).shown, true);
  }
  const settled = deckBuildPose(E.flipAt, 0, 7, HEIGHT);
  assert.deepEqual([settled.s, settled.inset, settled.glare], [1, 0, 0]);
});

test('the flip starts on the back and ends flat on the front', () => {
  assert.equal(deckFlipPose(0).angle, -180);
  assert.deepEqual(deckFlipPose(1), { angle: 0, lift: 0, tilt: 0, grow: 1, z: 0 });
});

test('the impact flashes, kicks and dies inside the opening, so no effect is cut off', () => {
  assert.equal(deckFlash(E.burstAt), DECK_IMPACT.flash);
  assert.equal(deckFlash(E.burstAt + DECK_IMPACT.flashMs), 0);
  assert.equal(deckBuildGlow(E.flipAt).alpha, 0);
  assert.equal(Math.abs(impactKick(E.burstAt - 1, E.burstAt, DECK_IMPACT.kickMs, DECK_IMPACT.kick).y), 0);
  assert.notEqual(impactKick(E.burstAt, E.burstAt, DECK_IMPACT.kickMs, DECK_IMPACT.kick).y, 0);
  assert.ok(E.burstAt + DECK_IMPACT.hold + DECK_IMPACT.ms <= total);
});

test('the hit pause holds the impact pose and then carries on late by its length', () => {
  assert.equal(impactTime(1799, 1800, 50), 1799);
  assert.equal(impactTime(1800, 1800, 50), 1800);
  assert.equal(impactTime(1840, 1800, 50), 1800);
  assert.equal(impactTime(1900, 1800, 50), 1850);
  assert.equal(phase(1850, 1800, 100), 0.5);
});

test('wisps only show while the charge gathers', () => {
  const list = spots(24);
  const at = (t: number) => (placeWisps(list, t, 100, 700, 0, 0, 300, 80), drawn(list));
  assert.equal(at(100), 0);
  assert.ok(at(500) > 12);
  assert.equal(at(700), 0);
});

test('streaks and dust start at the impact and are gone when their life ends', () => {
  const list = spots(24);
  for (const place of [(t: number) => placeStreaks(list, t, 1000, 400, 0, 0, 300, 120), (t: number) => placeDust(list, t, 1000, 400, 0, 0, 300, 100, 70)]) {
    const at = (t: number) => (place(t), drawn(list));
    assert.equal(at(999), 0);
    assert.equal(at(1000), 24);
    assert.equal(at(1400), 0);
  }
});

test('every thrown card stays drawn until it has left the screen, within the finale', () => {
  for (const [width, height, cardWidth] of [[360, 780, 304], [412, 915, 356], [800, 1280, 420]]) {
    const reach = (Math.hypot(cardWidth, cardWidth * (88 / 63)) * DECK_FINALE.cardScale) / 2;
    const fromY = height * 0.4;
    for (let i = 0; i < DECK_FINALE.cards; i++) {
      let hiddenAt: number | null = null;
      for (let t = 0; t <= DECK_FINALE.life; t += 8) {
        const card = tossedCard(i, t, width, height, fromY, reach);
        if (card.shown) assert.equal(hiddenAt, null);
        else if (t > DECK_FINALE.impactAt + DECK_FINALE.hold + i * DECK_FINALE.cardStagger) {
          hiddenAt ??= t;
          assert.ok(card.y - reach >= height);
        }
      }
      assert.equal(tossedCard(i, DECK_FINALE.life - DECK_FINALE.hold, width, height, fromY, reach).shown, false);
    }
  }
});

test('the sounds follow the picture: energy until the flip, impact inside the opening, finale inside its animation', () => {
  const build = deckSoundRecipe('build');
  const starts = [...build.tones, ...build.noises].map((part) => part.at * 1000);
  for (const at of [0, ...[0, 1, 2, 3].map(deckLandAt), DECK_BUILD.contactAt, DECK_BUILD.dealAt]) assert.ok(starts.some((start) => Math.abs(start - at) < 1), `no sound at ${at} ms`);
  assert.ok(Math.max(...starts) < E.burstAt);
  assert.equal(deckSoundRecipe('impact').noises[0].at, 0);
  assert.ok(deckSoundRecipe('finale').tones.some((tone) => Math.abs(tone.at * 1000 - DECK_FINALE.impactAt) < 1));
  assert.ok(soundSeconds(deckSoundRecipe('finale')) * 1000 < DECK_FINALE.life);
});
