import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appChannels, isLandingPath, nextTalk, showsAppBanner, testflightUrl } from '../../apps/web/src/lib/landing';
import { SESSION_TTL_MS } from '@clube-do-jogo/domain';
import { landingRedirect, MEMBER_HINT_COOKIE, rememberMember } from '../../apps/web/src/lib/member-hint';
import { clubFlowAsked, CREATE_CLUB_PATH, JOIN_CLUB_PATH } from '../../apps/web/src/lib/club-flows';
import { speakers, talks } from '../../apps/web/src/components/landing/landing-data';

test('the hero never repeats a conversation and reaches every one of them', () => {
  const seen = new Set<number>();
  let current = 0;
  for (let step = 0; step < 400; step += 1) {
    const value = (step * 0.61803398875) % 1;
    const next = nextTalk(current, talks.length, () => value);
    assert.notEqual(next, current);
    assert.ok(next >= 0 && next < talks.length);
    seen.add(next);
    current = next;
  }
  assert.equal(seen.size, talks.length);
  assert.equal(nextTalk(13, talks.length, () => 0.999999), 12);
  assert.equal(nextTalk(0, talks.length, () => 0), 1);
  assert.equal(nextTalk(0, 1, () => 0.5), 0);
});

test('each speaker has a colour of their own, so a colour always means the same person', () => {
  const colors = Object.values(speakers);
  assert.equal(new Set(colors).size, colors.length);
  assert.equal(talks.length, 14);
  for (const talk of talks) for (const line of talk) assert.ok(colors.includes(line.color), line.text);
  assert.equal(talks[6][0].color, talks[6][1].color, 'the same person writing twice keeps the colour');
});

test('only a TestFlight invite link turns the iPhone option on', () => {
  assert.equal(testflightUrl('https://testflight.apple.com/join/AbC123xy'), 'https://testflight.apple.com/join/AbC123xy');
  assert.equal(testflightUrl('  https://testflight.apple.com/join/AbC123xy\n'), 'https://testflight.apple.com/join/AbC123xy');
  for (const raw of [undefined, '', 'http://testflight.apple.com/join/AbC', 'https://evil.example/join/AbC', 'https://testflight.apple.com/join/', 'https://testflight.apple.com/join/AbC?x=1']) {
    assert.equal(testflightUrl(raw), null, String(raw));
  }
});

test('the copy names only the channels that exist', () => {
  assert.equal(appChannels(true).line, 'Android, iPhone e navegador');
  assert.equal(appChannels(false).line, 'Android e navegador');
  assert.doesNotMatch(appChannels(false).appAnswer, /Android e iPhone/);
  assert.match(appChannels(false).appAnswer, /iPhone chega em breve/);
});

test('the app banner is for Android visitors who have not closed it', () => {
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
  assert.equal(showsAppBanner(android, null), true);
  assert.equal(showsAppBanner(android, '1'), false);
  assert.equal(showsAppBanner(iphone, null), false);
});

test('the landing lives at / and /sobre, and only / sends members to Início', () => {
  assert.equal(isLandingPath('/'), true);
  assert.equal(isLandingPath('/sobre'), true);
  assert.equal(isLandingPath('/inicio'), false);
  assert.equal(landingRedirect('/', true), '/inicio');
  assert.equal(landingRedirect('/', false), null);
  assert.equal(landingRedirect('/sobre', true), null);
});

class CookieJar {
  readonly writes: string[] = [];
  private readonly values = new Map<string, string>();

  constructor(initial: string) {
    for (const pair of initial.split('; ').filter(Boolean)) {
      const [name, value] = pair.split('=');
      this.values.set(name, value);
    }
  }

  get cookie() {
    return [...this.values].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  set cookie(text: string) {
    this.writes.push(text);
    const [pair, ...attributes] = text.split('; ');
    const [name, value] = pair.split('=');
    if (attributes.includes('max-age=0')) this.values.delete(name);
    else this.values.set(name, value);
  }
}

function inBrowser(cookies: string, protocol: string, run: (jar: CookieJar) => void) {
  const jar = new CookieJar(cookies);
  Object.defineProperty(globalThis, 'document', { value: jar, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: { protocol }, configurable: true });
  try {
    run(jar);
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'location');
  }
}

const sessionSeconds = SESSION_TTL_MS / 1000;

test('a visitor who never signed in gets no member hint written', () => {
  inBrowser('tema=neon', 'https:', (jar) => {
    rememberMember(false);
    assert.deepEqual(jar.writes, []);
    assert.equal(jar.cookie, 'tema=neon');
  });
});

test('signing in sets the hint for as long as the session lasts, secure over HTTPS', () => {
  inBrowser('', 'https:', (jar) => {
    rememberMember(true);
    assert.deepEqual(jar.writes, [`${MEMBER_HINT_COOKIE}=1; path=/; max-age=${sessionSeconds}; samesite=lax; secure`]);
    assert.equal(jar.cookie, `${MEMBER_HINT_COOKIE}=1`);
  });
  inBrowser('', 'http:', (jar) => {
    rememberMember(true);
    assert.deepEqual(jar.writes, [`${MEMBER_HINT_COOKIE}=1; path=/; max-age=${sessionSeconds}; samesite=lax`]);
  });
});

test('signing out clears the hint and leaves the other cookies alone', () => {
  inBrowser(`tema=neon; ${MEMBER_HINT_COOKIE}=1`, 'https:', (jar) => {
    rememberMember(false);
    assert.deepEqual(jar.writes, [`${MEMBER_HINT_COOKIE}=; path=/; max-age=0; samesite=lax; secure`]);
    assert.equal(jar.cookie, 'tema=neon');
  });
});

test('the landing links open the existing club flows', () => {
  assert.equal(clubFlowAsked(new URL(`https://x${CREATE_CLUB_PATH}`).searchParams), 'create');
  assert.equal(clubFlowAsked(new URL(`https://x${JOIN_CLUB_PATH}`).searchParams), 'join');
  assert.equal(clubFlowAsked(new URLSearchParams('')), null);
  assert.equal(clubFlowAsked(new URLSearchParams('criar=outra')), null);
});
