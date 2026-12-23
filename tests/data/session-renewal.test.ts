import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { createHarness, WEB_ORIGIN } from '../../apps/cf-api/test/harness';
import { createCfAuthPort, type CfAuthPort } from '../../packages/data/src';

const ANA = { sub: 'google-ana', email: 'ana@gmail.com', email_verified: true, name: 'Ana' };
const RENEWAL_MS = 14 * 60_000 + 1_000;
const COOKIE = /__Host-refresh_token=([^;]*)/;

interface Device {
  token: string | null;
  codes: string | null;
  opened?: string | null;
  leaving?: string | null;
  lock?: Promise<unknown>;
}

type Network = 'up' | 'reply lost' | 'down';

const ports: CfAuthPort[] = [];

afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

const settle = () => new Promise(resolve => setTimeout(resolve, 30));

async function endedOnServer(active: () => unknown) {
  for (let attempt = 0; attempt < 60 && active() !== 0; attempt += 1) await settle();
  assert.equal(active(), 0);
}

function browserSession(device: Device, net: { readOnly?: boolean }) {
  const write = (change: Partial<Device>) => {
    if (!net.readOnly) Object.assign(device, change);
    return !net.readOnly;
  };
  return {
    opened: () => device.opened ?? null,
    left: () => device.leaving ?? null,
    open: (sessionId: string) => void write({ opened: sessionId, leaving: null }),
    leave: () => write({ leaving: device.opened ?? '' }),
    ended: () => void write({ leaving: null }),
    exclusive<T>(run: () => Promise<T>): Promise<T> {
      const answer = (device.lock ?? Promise.resolve()).then(run, run);
      device.lock = answer.catch(() => undefined);
      return answer;
    },
  };
}

async function world() {
  const h = createHarness();
  const { refreshToken } = await h.signInWeb(ANA);
  let created = 0;

  const open = (platform: 'web' | 'mobile', device: Device) => {
    const net: { state: Network; unreadable?: boolean; readOnly?: boolean; frozen?: Promise<void>; travelling?: Record<string, Promise<void>> } = { state: 'up' };
    const port = createCfAuthPort({
      baseUrl: 'https://api.test',
      platform,
      now: h.now,
      refreshTokenStore: {
        get: async () => device.token,
        set: async token => {
          if (net.readOnly) throw new Error('Keychain locked');
          device.token = token;
        },
        clear: async () => void (device.token = null),
      },
      renewalCodes: {
        create: () => `renewal-code-number-${(created += 1)}`,
        async update(change) {
          if (net.unreadable) throw new Error('locked');
          device.codes = change(device.codes) ?? device.codes;
        },
      },
      ...(platform === 'web' ? { browserSession: browserSession(device, net) } : {}),
      fetch: async (input, init) => {
        if (net.state === 'down') throw new TypeError('offline');
        const cookies = platform === 'web' ? { cookie: `__Host-refresh_token=${device.token}`, origin: WEB_ORIGIN } : {};
        const { pathname } = new URL(String(input));
        const reply = await h.request(pathname, { ...init, headers: { ...(init?.headers as Record<string, string>), ...cookies } });
        if (net.state === 'reply lost') throw new TypeError('connection reset');
        await net.travelling?.[pathname];
        const cookie = COOKIE.exec(reply.headers.get('set-cookie') ?? '')?.[1];
        if (platform === 'web' && cookie !== undefined) device.token = cookie || null;
        await net.frozen;
        return reply;
      },
    });
    ports.push(port);
    return { port, net };
  };

  const active = () => h.sqlite.prepare('SELECT count(*) AS n FROM auth_sessions WHERE revoked_at IS NULL').get()?.n;
  return { h, open, active, device: { token: refreshToken, codes: null } as Device };
}

for (const platform of ['web', 'mobile'] as const) {
  describe(`the ${platform} client against the Worker`, () => {
    it('stays signed in when the reply is lost and the client only comes back much later', async () => {
      const { h, open, active, device } = await world();
      const before = open(platform, device);
      before.net.state = 'reply lost';
      await assert.rejects(before.port.session());
      before.port.close();
      h.advance(24 * 60 * 60_000);
      const after = open(platform, device);
      assert.ok(await after.port.session());
      h.advance(RENEWAL_MS);
      assert.ok(await after.port.getAccessToken());
      assert.equal(active(), 1);
    });

    it('stays signed in when the reply is lost and the device cannot read its code at the next start', async () => {
      const { h, open, active, device } = await world();
      const before = open(platform, device);
      before.net.state = 'reply lost';
      await assert.rejects(before.port.session());
      before.port.close();
      h.advance(24 * 60 * 60_000);
      const after = open(platform, device);
      after.net.unreadable = true;
      await assert.rejects(after.port.session());
      after.net.unreadable = false;
      assert.ok(await after.port.session());
      assert.equal(active(), 1);
    });

    it('stays signed in through a long run of renewals with lost replies and dead networks', async () => {
      const { h, open, active, device } = await world();
      const client = open(platform, device);
      const states: Network[] = ['up', 'reply lost', 'up', 'down', 'reply lost', 'reply lost', 'up', 'up', 'reply lost', 'down', 'up'];
      for (const [turn, state] of [...states, ...states].entries()) {
        client.net.state = state;
        const token = await client.port.getAccessToken().catch(() => 'unavailable');
        assert.notEqual(token, null, `turn ${turn}`);
        h.advance(turn % 3 ? RENEWAL_MS : 20_000);
      }
      client.net.state = 'up';
      assert.ok(await client.port.getAccessToken());
      assert.equal(active(), 1);
    });

    for (const first of ['member', 'copy'] as const) {
      it(`ends the session when a stolen copy is used and the ${first} renews first`, async () => {
        const { h, open, active, device } = await world();
        const member = open(platform, device);
        assert.ok(await member.port.session());
        h.advance(RENEWAL_MS);
        assert.ok(await member.port.getAccessToken());
        const copy = open(platform, { ...device });
        h.advance(RENEWAL_MS);
        for (const client of first === 'member' ? [member, copy] : [copy, member]) {
          await client.port.getAccessToken();
          h.advance(RENEWAL_MS);
        }
        assert.equal(active(), 0);
        assert.equal(await member.port.getAccessToken(), null);
        assert.equal(await copy.port.getAccessToken(), null);
      });
    }

    it('signs out on the server after a lost reply', async () => {
      const { h, open, active, device } = await world();
      const client = open(platform, device);
      assert.ok(await client.port.session());
      h.advance(RENEWAL_MS);
      client.net.state = 'reply lost';
      await client.port.getAccessToken().catch(() => null);
      h.advance(10 * 60_000);
      client.net.state = 'up';
      await client.port.signOut();
      assert.equal(active(), 0);
    });
  });
}

describe('a sign-out the server did not confirm', () => {
  const unconfirmed = { code: 'sign_out_unconfirmed' };
  const left = async (state: Network) => {
    const { h, open, active, device } = await world();
    const [tab, other] = [open('web', device), open('web', device)];
    assert.ok(await tab.port.session());
    assert.ok(await other.port.session());
    tab.net.state = state;
    await assert.rejects(tab.port.signOut(), unconfirmed);
    return { h, open, active, device, tab, other };
  };

  for (const state of ['down', 'reply lost'] as const) {
    it(`stays signed out on the web after a reload and ends on the server, here with the network ${state}`, async () => {
      const { open, active, device, tab } = await left(state);
      tab.port.close();
      const offline = open('web', device);
      offline.net.state = 'down';
      assert.equal(await offline.port.session(), null);
      await settle();
      const reloaded = open('web', device);
      assert.equal(await reloaded.port.session(), null);
      await endedOnServer(active);
      assert.equal(await open('web', device).port.session(), null);
    });
  }

  it('reaches the other tabs at their next renewal', async () => {
    const { h, active, other } = await left('down');
    h.advance(RENEWAL_MS);
    assert.equal(await other.port.getAccessToken(), null);
    await endedOnServer(active);
  });

  it('is finished before the browser leaves for Google', async () => {
    const { h, open, active, device, tab } = await left('down');
    await tab.port.finishSignOut();
    assert.equal(active(), 1);
    tab.net.state = 'up';
    await tab.port.finishSignOut();
    assert.equal(active(), 0);
    device.token = (await h.signInWeb(ANA)).refreshToken;
    assert.ok(await open('web', device).port.session());
    assert.equal(active(), 1);
  });

  it('never ends the session Google opened in the meantime in another tab', async () => {
    const { h, open, device } = await left('down');
    device.token = (await h.signInWeb(ANA)).refreshToken;
    const back = open('web', device);
    assert.ok(await back.port.session());
    await settle();
    assert.ok(await open('web', device).port.session());
    h.advance(RENEWAL_MS);
    assert.ok(await back.port.getAccessToken());
  });

  it('keeps the code of a lost renewal, so signing out in a second tab ends the session', async () => {
    const { h, open, active, device } = await world();
    const [tab, other] = [open('web', device), open('web', device)];
    assert.ok(await tab.port.session());
    assert.ok(await other.port.session());
    h.advance(RENEWAL_MS);
    tab.net.state = 'reply lost';
    await assert.rejects(tab.port.getAccessToken({ forceRefresh: true }));
    h.advance(20_000);
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    await other.port.signOut();
    assert.equal(active(), 0);
  });

  it('keeps the code of a lost renewal through a second try in the same tab and an offline reload', async () => {
    const { h, open, active, device } = await world();
    const tab = open('web', device);
    assert.ok(await tab.port.session());
    h.advance(RENEWAL_MS);
    tab.net.state = 'reply lost';
    await assert.rejects(tab.port.getAccessToken({ forceRefresh: true }));
    h.advance(20_000);
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    await assert.rejects(tab.port.signOut(), unconfirmed);
    tab.port.close();
    const offline = open('web', device);
    offline.net.state = 'down';
    assert.equal(await offline.port.session(), null);
    offline.port.close();
    assert.equal(await open('web', device).port.session(), null);
    await endedOnServer(active);
  });

  const emailCode = async (h: Awaited<ReturnType<typeof world>>['h'], port: CfAuthPort) => {
    await port.startEmailCode(ANA.email);
    for (let attempt = 0; attempt < 60 && !h.email.sent.length; attempt += 1) await settle();
    return /^\d{8}/.exec(String((h.email.sent.at(-1) as { subject?: string }).subject))![0];
  };

  it('stays signed out after a reload when the tab still had the session another tab had replaced', async () => {
    const { h, open, active, device } = await world();
    const [stale, other] = [open('web', device), open('web', device)];
    assert.ok(await stale.port.session());
    assert.ok(await other.port.session());
    await other.port.signOut();
    await other.port.verifyEmailCode(ANA.email, await emailCode(h, other.port));
    stale.net.state = 'down';
    await assert.rejects(stale.port.signOut(), unconfirmed);
    assert.equal(await open('web', device).port.session(), null);
    await endedOnServer(active);
  });

  it('gives way to a sign-in another tab was finishing, and says the old session was not ended', async () => {
    const { h, open, device, tab, other } = await left('down');
    tab.net.state = 'up';
    const code = await emailCode(h, tab.port);
    const slow = Promise.withResolvers<void>();
    tab.net.travelling = { '/v1/auth/email/verify': slow.promise };
    const signingIn = tab.port.verifyEmailCode(ANA.email, code);
    await settle();
    const leaving = assert.rejects(other.port.signOut(), unconfirmed);
    await settle();
    slow.resolve();
    assert.ok(await signingIn);
    await leaving;
    h.advance(RENEWAL_MS);
    assert.ok(await tab.port.getAccessToken());
    assert.ok(await open('web', device).port.session());
  });

  it('is dropped by a reloaded tab that waited while another tab signed in', async () => {
    const { h, open, device } = await world();
    const [tab, other] = [open('web', device), open('web', device)];
    assert.ok(await tab.port.session());
    assert.ok(await other.port.session());
    const code = await emailCode(h, other.port);
    const slow = Promise.withResolvers<void>();
    other.net.travelling = { '/v1/auth/email/verify': slow.promise };
    const signingIn = other.port.verifyEmailCode(ANA.email, code);
    await settle();
    const leaving = assert.rejects(tab.port.signOut(), unconfirmed);
    assert.equal(await open('web', device).port.session(), null);
    await settle();
    slow.resolve();
    assert.ok(await signingIn);
    await leaving;
    await settle();
    assert.ok(await open('web', device).port.session());
  });

  it('still ends the newest session when a late renewal of the one before it answers in another tab', async () => {
    const { h, open, active, device } = await world();
    const [slow, tab] = [open('web', device), open('web', device)];
    assert.ok(await slow.port.session());
    assert.ok(await tab.port.session());
    h.advance(RENEWAL_MS);
    const late = Promise.withResolvers<void>();
    slow.net.travelling = { '/v1/auth/refresh': late.promise };
    const old = device.token;
    const renewing = slow.port.getAccessToken().catch(() => null);
    await settle();
    device.token = old;
    await tab.port.signOut();
    await tab.port.verifyEmailCode(ANA.email, await emailCode(h, tab.port));
    const newest = device.token;
    late.resolve();
    await renewing;
    device.token = newest;
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    assert.equal(await open('web', device).port.session(), null);
    await endedOnServer(active);
  });

  it('is not forgotten when a late renewal of an older session answers after it', async () => {
    const { h, open, active, device } = await world();
    const [slow, tab] = [open('web', device), open('web', device)];
    assert.ok(await slow.port.session());
    h.advance(RENEWAL_MS);
    const late = Promise.withResolvers<void>();
    slow.net.travelling = { '/v1/auth/refresh': late.promise };
    const old = device.token;
    const renewing = slow.port.getAccessToken();
    await settle();
    device.token = old;
    await tab.port.signOut();
    await tab.port.verifyEmailCode(ANA.email, await emailCode(h, tab.port));
    const newest = device.token;
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    late.resolve();
    await renewing;
    device.token = newest;
    assert.equal(await open('web', device).port.session(), null);
    await endedOnServer(active);
  });

  it('leaves a Google sign-in alone when two tabs had opened the same session at once', async () => {
    const { h, open, device } = await world();
    const [tab, other] = [open('web', device), open('web', device)];
    assert.ok((await Promise.all([tab.port.session(), other.port.session()])).every(Boolean));
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    device.token = (await h.signInWeb(ANA)).refreshToken;
    assert.ok(await open('web', device).port.session());
  });

  it('stays signed out after a reload when a late renewal put the cookie of an older session back', async () => {
    const { h, open, device } = await world();
    const [slow, tab] = [open('web', device), open('web', device)];
    assert.ok(await slow.port.session());
    h.advance(RENEWAL_MS);
    const late = Promise.withResolvers<void>();
    slow.net.travelling = { '/v1/auth/refresh': late.promise };
    const renewing = slow.port.getAccessToken();
    await settle();
    tab.net.state = 'down';
    await assert.rejects(tab.port.session());
    tab.net.state = 'up';
    assert.ok(await tab.port.verifyEmailCode(ANA.email, await emailCode(h, tab.port)));
    late.resolve();
    assert.ok(await renewing);
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    assert.equal(await open('web', device).port.session(), null);
  });

  it('stays signed out after a reload when the renewals of two sessions crossed and neither was recorded', async () => {
    const { h, open, device } = await world();
    const [slow, tab] = [open('web', device), open('web', device)];
    const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    slow.net.travelling = { '/v1/auth/refresh': first.promise };
    const renewing = slow.port.session();
    await settle();
    device.token = (await h.signInWeb(ANA)).refreshToken;
    tab.net.travelling = { '/v1/auth/refresh': second.promise };
    const opening = tab.port.session();
    await settle();
    first.resolve();
    assert.ok(await renewing);
    second.resolve();
    assert.ok(await opening);
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), unconfirmed);
    assert.equal(await open('web', device).port.session(), null);
  });

  it('does not stop the account Google opened from being asked for again after a failed first renewal', async () => {
    const { h, open, device } = await left('down');
    device.token = (await h.signInWeb(ANA)).refreshToken;
    const back = open('web', device);
    back.net.state = 'down';
    assert.equal(await back.port.session(), null);
    back.net.state = 'up';
    assert.ok(await back.port.retry());
  });

  it('is confirmed for both tabs when they sign out together', async () => {
    const { open, active, device } = await world();
    const [tab, other] = [open('web', device), open('web', device)];
    assert.ok(await tab.port.session());
    assert.ok(await other.port.session());
    await Promise.all([tab.port.signOut(), other.port.signOut()]);
    assert.equal(active(), 0);
    assert.equal(await open('web', device).port.session(), null);
  });

  it('answered late in one tab, does not clear the cookie of a sign-in made in another', async () => {
    const { h, open, active, device, tab } = await left('down');
    tab.net.state = 'up';
    const code = await emailCode(h, tab.port);
    const late = Promise.withResolvers<void>();
    const reloaded = open('web', device);
    reloaded.net.travelling = { '/v1/auth/logout': late.promise };
    assert.equal(await reloaded.port.session(), null);
    await settle();
    const signingIn = tab.port.verifyEmailCode(ANA.email, code);
    await settle();
    late.resolve();
    assert.ok(await signingIn);
    await settle();
    assert.equal(active(), 1);
    assert.ok(await open('web', device).port.session());
  });

  it('is not reported as done here when the browser cannot remember it', async () => {
    const { open, device } = await world();
    const tab = open('web', device);
    assert.ok(await tab.port.session());
    tab.net.readOnly = true;
    tab.net.state = 'down';
    await assert.rejects(tab.port.signOut(), { code: 'sign_out_failed' });
  });
});

describe('an app whose device refuses to save the new token', () => {
  const failing = async (renewals: number) => {
    const { h, open, active, device } = await world();
    const app = open('mobile', device);
    app.net.readOnly = true;
    for (let turn = 0; turn < renewals; turn += 1) {
      assert.ok(await app.port.getAccessToken());
      h.advance(RENEWAL_MS);
    }
    return { h, open, active, device, app };
  };

  for (const renewals of [1, 2, 5]) {
    it(`stays signed in when it reopens after ${renewals} failed saves in a row`, async () => {
      const { h, open, active, device, app } = await failing(renewals);
      app.port.close();
      h.advance(24 * 60 * 60_000);
      const reopened = open('mobile', device);
      assert.ok(await reopened.port.session());
      h.advance(RENEWAL_MS);
      assert.ok(await reopened.port.getAccessToken());
      assert.equal(active(), 1);
    });
  }

  it('goes on with the newest token once the device saves again', async () => {
    const { h, active, device, app } = await failing(3);
    const kept = device.token;
    app.net.readOnly = false;
    for (let turn = 0; turn < 3; turn += 1) {
      assert.ok(await app.port.getAccessToken());
      h.advance(RENEWAL_MS);
    }
    assert.notEqual(device.token, kept);
    assert.equal(active(), 1);
  });

  for (const first of ['member', 'copy'] as const) {
    it(`still ends the session when a stolen copy is used and the ${first} renews first`, async () => {
      const { h, open, active, device, app } = await failing(2);
      const copy = open('mobile', { token: device.token, codes: null });
      for (const client of first === 'member' ? [app, copy] : [copy, app]) {
        await client.port.getAccessToken();
        h.advance(RENEWAL_MS);
      }
      assert.equal(active(), 0);
      assert.equal(await app.port.getAccessToken(), null);
      assert.equal(await copy.port.getAccessToken(), null);
    });
  }
});

describe('two tabs of the same browser', () => {
  it('stay signed in when one freezes with the new cookie and wakes up while the other waits for a lost reply', async () => {
    const { h, open, active, device } = await world();
    const [frozen, other] = [open('web', device), open('web', device)];
    let wake: () => void = () => undefined;
    frozen.net.frozen = new Promise(resolve => (wake = resolve));
    const sleeping = frozen.port.session();
    await settle();
    h.advance(70_000);
    other.net.state = 'reply lost';
    await assert.rejects(other.port.session());
    wake();
    assert.ok(await sleeping);
    await settle();
    other.net.state = 'up';
    h.advance(11_000);
    assert.ok(await other.port.session());
    assert.equal(active(), 1);
  });

  it('stay signed in through renewals, lost replies and reloads', async () => {
    const { h, open, active, device } = await world();
    let tabs = [open('web', device), open('web', device)];
    for (let turn = 0; turn < 24; turn += 1) {
      tabs[turn % 2].net.state = turn % 5 === 0 ? 'reply lost' : 'up';
      tabs[(turn + 1) % 2].net.state = 'up';
      const tokens = await Promise.all(tabs.map(tab => tab.port.getAccessToken().catch(() => 'unavailable')));
      assert.equal(tokens.includes(null), false, `turn ${turn}`);
      if (turn % 4 === 3) {
        tabs[turn % 2].port.close();
        tabs = tabs.with(turn % 2, open('web', device));
      }
      h.advance(turn % 3 ? RENEWAL_MS : 5_000);
    }
    assert.equal(active(), 1);
  });
});
