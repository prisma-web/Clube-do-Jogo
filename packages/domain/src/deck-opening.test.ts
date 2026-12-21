import assert from 'node:assert/strict';
import test from 'node:test';
import { BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';
import {
  advanceDeckClock,
  DECK_FINALE,
  DECK_MARK,
  DECK_SHOWS,
  DECK_STEP_MAX_MS,
  deckBeats,
  deckBuildPose,
  deckClockFix,
  deckContactRing,
  deckDark,
  deckFlash,
  deckFlipPose,
  deckGlow,
  deckImpactRings,
  deckKick,
  deckLandAt,
  deckLandRing,
  deckMarkPose,
  deckOpeningMs,
  deckShownSide,
  impactTime,
  phase,
  tossedCard,
  type DeckOpening,
} from './deck-opening';
import { deckRayPose, deckRays, deckStreamCount, placeDust, placeEmbers, placeOrbit, placeStreaks, placeStreams, placeWisps, type Placed } from './deck-particles';
import { DECK_PASS_RATE, DECK_PASS_TAKE_COUNT, deckPassTake, nextDeckPassTake } from './deck-pass';
import { deckSoundRecipe } from './deck-sound';
import { QUICK_DECK_ENTRANCE as E } from './quick-voting-card';
import { renderSound, soundSeconds } from './sound';

const total = deckOpeningMs(false, DECK_SHOWS.quick);
const OPENINGS: readonly DeckOpening[] = ['quick', 'heavy'];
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

test('the clock leans towards the sound without stopping, going back or running past double speed', () => {
  assert.equal(deckClockFix(16, 0), 0);
  assert.equal(deckClockFix(16, -400), -8);
  assert.equal(deckClockFix(16, 400), 16);
  let heard = 180;
  let seen = 0;
  while (heard < 800) {
    heard += 16;
    seen = advanceDeckClock(seen, 16, total, heard - (seen + 16));
  }
  assert.ok(Math.abs(heard - seen) < 1, `${heard} heard, ${seen} seen`);
});

test('the reduced opening is a short fade and the quick one stays within two seconds', () => {
  for (const name of OPENINGS) assert.equal(deckOpeningMs(true, DECK_SHOWS[name]), E.reducedDuration);
  assert.ok(total <= 2000);
  assert.ok(deckOpeningMs(false, DECK_SHOWS.heavy) > total * 2);
});

for (const name of OPENINGS) {
  const show = DECK_SHOWS[name];
  const { build: b, enter, impact } = show;
  const pose = (t: number, behind = 0) => deckBuildPose(t, behind, 7, HEIGHT, show);

  test(`${name}: the beats run in order: energy lands on every button, they are pressed, the card is born, the pile turns and hits`, () => {
    const order = [deckLandAt(0, show), deckLandAt(3, show), b.bubbleAt + b.bubbleMs, b.pressAt, b.contactAt, b.growAt, b.dealAt, enter.flipAt, enter.burstAt, enter.fanAt];
    assert.deepEqual([...order].sort((a, c) => a - c), order);
    assert.ok(b.dealAt + (enter.maxCards - 2) * b.dealStagger < enter.flipAt);
    assert.ok(enter.endAt >= enter.buttonsAt + enter.buttonsStagger * 2 + enter.buttonsDuration);
    assert.ok(enter.burstAt + impact.hold + impact.ms <= enter.endAt);
    const beats = deckBeats(show).map((beat) => beat.at);
    assert.deepEqual(beats, [...beats].sort((a, c) => a - c));
  });

  test(`${name}: the energy ends on the button of its own colour`, () => {
    const width = 300;
    const list = spots(deckStreamCount(show));
    const home = BRAND_SHAPE.offset * DECK_MARK.unit * DECK_MARK.buildScale * width;
    for (let slot = 0; slot < BRAND_BUTTONS.length; slot++) {
      const lead = list[slot * b.streamSprites];
      const distance = (t: number) => {
        placeStreams(list, t, 0, 0, width, show);
        return Math.hypot(lead.x - BRAND_BUTTONS[slot].x * home, lead.y - BRAND_BUTTONS[slot].y * home);
      };
      assert.ok(distance(20) > width * 0.4);
      assert.ok(distance(deckLandAt(slot, show) - 1) < width * 0.03);
    }
    placeStreams(list, b.streamsEnd, 0, 0, width, show);
    assert.equal(drawn(list), 0);
  });

  test(`${name}: each button appears when its energy lands, with a ring of its colour`, () => {
    assert.equal(deckMarkPose(deckLandAt(0, show) - 1, show), null);
    const between = deckMarkPose(deckLandAt(1, show) + 60, show)!;
    assert.ok(between.buttons[0] > 0 && between.buttons[1] > 0);
    assert.deepEqual(between.buttons.slice(2), [0, 0]);
    assert.equal(deckLandRing(deckLandAt(2, show) - 1, 2, show), null);
    assert.ok(deckLandRing(deckLandAt(2, show), 2, show)!.alpha > 0.8);
    assert.equal(deckLandRing(deckLandAt(2, show) + b.landRingMs, 2, show), null);
  });

  test(`${name}: the four buttons sink together, touch the bottom at the contact and come back`, () => {
    assert.equal(deckMarkPose(b.pressAt, show)!.sink, 0);
    assert.equal(deckMarkPose(b.contactAt, show)!.sink, 1);
    assert.ok(deckMarkPose(b.releaseAt + b.releaseMs - 1, show)!.sink < 0.01);
    assert.equal(deckContactRing(b.contactAt - 1, show), null);
    assert.ok(deckContactRing(b.contactAt, show)!.alpha > 0.9);
  });

  test(`${name}: the live logo hands over to the one printed on the card at the same size and place`, () => {
    const at = b.growAt + b.growMs;
    const live = deckMarkPose(at - 0.001, show)!;
    const card = pose(at);
    assert.ok(Math.abs(live.scale - card.s) < 0.01);
    assert.ok(Math.abs(live.jitterX) + Math.abs(live.jitterY) < 1e-9);
    const pivot = HEIGHT / 2;
    const printed = card.y + pivot + ((DECK_MARK.top - 0.5) * HEIGHT - pivot) * card.s;
    assert.ok(Math.abs(live.lift * (DECK_MARK.top - 0.5) * HEIGHT - printed) < 0.5);
    assert.equal(deckMarkPose(at, show), null);
  });

  test(`${name}: the main card is born first and the others only snap in behind it`, () => {
    assert.equal(pose(b.growAt - 1).shown, false);
    assert.equal(pose(b.growAt).shown, true);
    assert.ok(pose(b.growAt).inset > 0);
    for (let behind = 1; behind < enter.maxCards; behind++) {
      assert.equal(pose(b.growAt, behind).shown, false);
      assert.equal(pose(enter.flipAt, behind).shown, true);
    }
    const settled = pose(enter.flipAt);
    assert.deepEqual([settled.s, settled.inset, settled.glare], [1, 0, 0]);
  });

  test(`${name}: the flip starts on the back, shows the game only once and ends flat on the front`, () => {
    const faces = Array.from({ length: 101 }, (_, i) => deckShownSide(deckFlipPose(i / 100, show).angle));
    assert.deepEqual(faces[0], { side: 'back', art: 'back' });
    const first = faces.findIndex((face) => face.art === 'front');
    assert.ok(first > 0 && faces.slice(first).every((face) => face.art === 'front' && face.side === 'front'));
    assert.ok(faces.every((face) => (face.side === 'back') === (face.art === 'back')));
    assert.equal(faces.some((face) => face.art === 'shadow'), show.spin !== null, 'only the long spin passes the front before the reveal, and shows it in shadow');
    assert.deepEqual(deckFlipPose(1, show), { angle: 0, lift: 0, tilt: 0, grow: 1, z: 0 });
  });

  test(`${name}: the impact flashes, kicks and dies inside the opening, so no effect is cut off`, () => {
    const still = ({ x, y }: { x: number; y: number }) => Math.abs(x) + Math.abs(y);
    assert.equal(deckFlash(enter.burstAt, show), impact.flash);
    assert.equal(deckFlash(enter.burstAt + impact.flashMs, show), 0);
    assert.equal(deckGlow(enter.flipAt, show).alpha, 0);
    assert.equal(still(deckKick(enter.burstAt - 1, show)), 0);
    assert.ok(still(deckKick(enter.burstAt, show)) > 0);
    const end = enter.endAt - impact.hold;
    assert.equal(deckGlow(end, show).alpha, 0);
    assert.equal(still(deckKick(end, show)), 0);
    assert.equal(deckDark(enter.burstAt, show), 0);
    assert.deepEqual(deckImpactRings(enter.burstAt - 1, show), []);
    assert.ok(deckImpactRings(enter.burstAt + 20, show).length > 0);
    assert.deepEqual(deckImpactRings(end, show), []);
  });
}

test('only the heavy opening gathers orbiting energy, throws embers and opens rays, and all of it ends in time', () => {
  const show = DECK_SHOWS.heavy;
  const orbit = spots(show.power!.orbit);
  const embers = spots(show.power!.embers);
  const orbiting = (t: number) => (placeOrbit(orbit, t, 0, 0, 300, show), drawn(orbit));
  const flying = (t: number) => (placeEmbers(embers, t, 0, 0, 300, show), drawn(embers));
  assert.equal(orbiting(100), 0);
  assert.equal(orbiting(show.build.streamsEnd - 60), orbit.length);
  assert.equal(orbiting(show.build.contactAt), 0);
  assert.equal(flying(show.enter.burstAt - 1), 0);
  assert.ok(flying(show.enter.burstAt + 60) > embers.length * 0.9);
  assert.equal(flying(show.enter.endAt - show.impact.hold), 0);
  assert.equal(deckRays(show).length, show.power!.rays);
  assert.equal(deckRayPose(show.enter.burstAt - 1, show), null);
  assert.ok(deckRayPose(show.enter.burstAt, show)!.alpha > 0);
  assert.equal(deckRays(DECK_SHOWS.quick).length, 0);
  assert.equal(deckRayPose(E.burstAt, DECK_SHOWS.quick), null);
  assert.equal(deckDark(400, DECK_SHOWS.quick), 0);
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

test('a passing card is a short, soft rustle: no hit at the start, far below the opening, a little different each time', () => {
  const loudest = (samples: Float32Array) => samples.reduce((top, sample) => Math.max(top, Math.abs(sample)), 0);
  const takes = Array.from({ length: DECK_PASS_TAKE_COUNT }, (_, take) => deckPassTake(take));
  assert.equal(takes.length, 3);
  for (const samples of takes) {
    assert.ok(samples.length / DECK_PASS_RATE < 0.2);
    assert.ok(loudest(samples) < loudest(renderSound(deckSoundRecipe('quick'), 44100)) / 4);
    const head = loudest(samples.subarray(0, Math.round(DECK_PASS_RATE * 0.004)));
    assert.ok(head < loudest(samples) / 4, 'it fades in instead of starting with a click');
    assert.ok(Math.abs(samples[samples.length - 1]) < 0.001);
  }
  assert.notDeepEqual(takes[0], takes[1]);
  assert.deepEqual(deckPassTake(DECK_PASS_TAKE_COUNT), takes[0]);
  assert.deepEqual([0, 1, 2].map(nextDeckPassTake), [1, 2, 0]);
});

test('each opening has one track that follows its picture and ends with it; the finale does the same', () => {
  for (const name of OPENINGS) {
    const { build, enter } = DECK_SHOWS[name];
    const recipe = deckSoundRecipe(name);
    const starts = [...recipe.tones, ...recipe.noises].map((part) => part.at * 1000);
    for (const at of [...[0, 1, 2, 3].map((slot) => deckLandAt(slot, DECK_SHOWS[name])), build.contactAt, enter.burstAt]) assert.ok(starts.some((start) => Math.abs(start - at) < 1), `${name}: no sound at ${at} ms`);
    assert.ok(Math.min(...starts) < 200);
    assert.ok(soundSeconds(recipe) * 1000 <= enter.endAt);
  }
  assert.ok(deckSoundRecipe('finale').tones.some((tone) => Math.abs(tone.at * 1000 - DECK_FINALE.impactAt) < 1));
  assert.ok(soundSeconds(deckSoundRecipe('finale')) * 1000 < DECK_FINALE.life);
});
