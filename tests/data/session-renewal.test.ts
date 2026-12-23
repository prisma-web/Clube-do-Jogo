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
  leaving?: string | null;
}

type Network = 'up' | 'reply lost' | 'down';

const ports: CfAuthPort[] = [];

afterEach(() => {
  for (const port of ports.splice(0)) port.close();
});

const settle = () => new Promise(resolve => setTimeout(resolve, 30));

async function world() {
  const h = createHarness();
  const { refreshToken } = await h.signInWeb(ANA);
  let created = 0;

  const open = (platform: 'web' | 'mobile', device: Device) => {
    const net: { state: Network; unreadable?: boolean; readOnly?: boolean; frozen?: Promise<void> } = { state: 'up' };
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
      ...(platform === 'web' ? { pendingSignOut: { get: () => device.leaving ?? null, set: code => void (device.leaving = code) } } : {}),
      fetch: async (input, init) => {
        if (net.state === 'down') throw new TypeError('offline');
        const cookies = platform === 'web' ? { cookie: `__Host-refresh_token=${device.token}`, origin: WEB_ORIGIN } : {};
        const reply = await h.request(new URL(String(input)).pathname, { ...init, headers: { ...(init?.headers as Record<string, string>), ...cookies } });
        if (net.state === 'reply lost') throw new TypeError('connection reset');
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
      await settle();
      assert.equal(active(), 0);
      assert.equal(await open('web', device).port.session(), null);
    });
  }

  it('reaches the other tabs at their next renewal', async () => {
    const { h, active, other } = await left('down');
    h.advance(RENEWAL_MS);
    assert.equal(await other.port.getAccessToken(), null);
    await settle();
    assert.equal(active(), 0);
  });

  it('is finished before the browser leaves for Google, so the new session stays', async () => {
    const { h, open, active, device, tab } = await left('down');
    await assert.rejects(tab.port.finishSignOut(), unconfirmed);
    tab.net.state = 'up';
    await tab.port.finishSignOut();
    assert.equal(active(), 0);
    device.token = (await h.signInWeb(ANA)).refreshToken;
    assert.ok(await open('web', device).port.session());
    assert.equal(active(), 1);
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
