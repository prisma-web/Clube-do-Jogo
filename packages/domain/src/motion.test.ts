import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FEEDBACK_EVENTS, WEB_VIBRATION_MS, feedbackKind } from './motion-feedback';
import {
  EFFECT_BUDGET,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  MOTION_STAGGER_MAX,
  MOTION_STAGGER_MS,
  MOTION_TIMINGS,
  advanceMotionClock,
  cssCubicBezier,
  loopPhase,
  motionStagger,
  pingPongPhase,
} from './motion';

test('every timing names an easing that exists', () => {
  for (const [name, timing] of Object.entries(MOTION_TIMINGS)) {
    assert.ok(timing.easing in MOTION_EASINGS, name);
    assert.ok(timing.duration > 0 && timing.duration <= 500, name);
  }
});

test('micro-interactions stay between 120 and 500 ms', () => {
  const durations = [...Object.values(MOTION_TIMINGS), ...Object.values(MOTION_SPRINGS)].map((item) => item.duration);
  assert.ok(Math.min(...durations) >= 120);
  assert.ok(Math.max(...durations) <= 500);
});

test('springs are critically damped or softer, never ringing forever', () => {
  for (const spring of Object.values(MOTION_SPRINGS)) assert.ok(spring.dampingRatio >= 0.6 && spring.dampingRatio <= 1);
});

test('the web easings are the same curves as the domain', () => {
  const css = readFileSync(new URL('../../../apps/web/src/styles/tokens.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`--ease-out-expo: ${escape(cssCubicBezier('outExpo'))};`));
  assert.match(css, new RegExp(`--ease-out-soft: ${escape(cssCubicBezier('outSoft'))};`));
  assert.match(css, new RegExp(`--ease-sheet: ${escape(cssCubicBezier('sheet'))};`));
});

test('cssCubicBezier writes a CSS timing function', () => {
  assert.equal(cssCubicBezier('outExpo'), 'cubic-bezier(0.16, 1, 0.3, 1)');
});

test('stagger grows by the step and stops at the cap', () => {
  assert.equal(motionStagger(0), 0);
  assert.equal(motionStagger(3), 3 * MOTION_STAGGER_MS);
  assert.equal(motionStagger(99), MOTION_STAGGER_MAX * MOTION_STAGGER_MS);
  assert.equal(motionStagger(-2), 0);
  assert.equal(motionStagger(2, 40), 80);
});

test('a loop phase wraps into [0, 1) and honours the offset', () => {
  assert.equal(loopPhase(0, 1000), 0);
  assert.equal(loopPhase(250, 1000), 0.25);
  assert.equal(loopPhase(1250, 1000), 0.25);
  assert.equal(loopPhase(0, 1000, 0.4), 0.4);
  assert.equal(loopPhase(700, 1000, 0.4), 0.10000000000000009);
  assert.equal(loopPhase(5, 0), 0);
});

test('a ping-pong phase goes up then down like an alternating repeat', () => {
  assert.equal(pingPongPhase(0, 1000), 0);
  assert.equal(pingPongPhase(500, 1000), 0.5);
  assert.equal(pingPongPhase(1000, 1000), 1);
  assert.equal(pingPongPhase(1500, 1000), 0.5);
  assert.equal(pingPongPhase(2000, 1000), 0);
});

test('the motion clock advances by the frame time, capped, and ignores bad frames', () => {
  assert.equal(advanceMotionClock(100, 8.3), 108.3);
  assert.equal(advanceMotionClock(100, 400), 150);
  assert.equal(advanceMotionClock(100, 400, 20), 120);
  assert.equal(advanceMotionClock(100, null), 100);
  assert.equal(advanceMotionClock(100, -5), 100);
  assert.equal(advanceMotionClock(100, Number.NaN), 100);
});

test('effect budget keeps persistent effects and pixel density low', () => {
  assert.ok(EFFECT_BUDGET.persistentPerScreen <= 2);
  assert.equal(EFFECT_BUDGET.dprCap, 2);
});

test('every feedback event maps to a haptic with a web vibration', () => {
  for (const event of Object.keys(FEEDBACK_EVENTS) as (keyof typeof FEEDBACK_EVENTS)[]) assert.ok(feedbackKind(event) in WEB_VIBRATION_MS, event);
  assert.equal(feedbackKind('voteCast'), 'light');
  assert.equal(feedbackKind('checkOff'), 'light');
  assert.equal(feedbackKind('select'), 'tick');
  assert.equal(feedbackKind('refuse'), 'warn');
});

function escape(text: string) {
  return text.replace(/[()]/g, '\\$&');
}
