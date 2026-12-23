import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_TTL_MS } from '@clube-do-jogo/domain';
import { MEMBER_HINT_COOKIE, rememberMember } from '../../apps/web/src/lib/member-hint';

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
