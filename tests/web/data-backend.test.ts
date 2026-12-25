import { expect, test as base, type Page } from '@playwright/test';
import { themes } from '@clube-do-jogo/domain';
import { CLUB, fakeBackends, GAME, MEETING_ID, MEMBER, REWARD_GRANT, type Backend } from './fixtures/data-backends';
import { hydrated } from './hydration';

type Net = Awaited<ReturnType<typeof fakeBackends>>;

const test = base.extend<{ net: Net }>({
  net: [
    async ({ page, context, baseURL }, use, info) => {
      const net = await fakeBackends(page, context, info.project.name as Backend, baseURL!);
      await use(net);
      expect(net.strays(), 'requests to the other backend').toEqual([]);
    },
    { auto: true },
  ],
});

const CLUB_PAGE = '/c/clube-da-ana';

async function press(page: Page, name: string | RegExp) {
  const button = page.getByRole('button', { name }).first();
  await hydrated(button);
  await button.click();
}

async function expectWrite(net: Net, rpc: string, worker: { path: string; action: string }) {
  if (test.info().project.name === 'supabase') return expect.poll(() => net.sent('POST', `rpc/${rpc}`).length).toBe(1);
  return expect
    .poll(() => net.sent('POST', `/v1/realtime/writes/${worker.path}`).map((call) => (call.body as { action: string }).action))
    .toEqual([worker.action]);
}

test('personal notes are read, written and deleted in the active backend', async ({ page, net }) => {
  await page.goto(`/jogos/${GAME}/anotacoes`);
  const field = page.getByRole('textbox', { name: 'Nova anotação' });
  await hydrated(field);
  await expect.poll(() => net.sent('GET', 'game_notes').length).toBeGreaterThan(0);
  await expect.poll(() => net.sent('GET', 'club_cycles').length).toBeGreaterThan(0);
  await field.fill('O Caronte me deu desconto');
  await press(page, 'Adicionar');
  await expect.poll(() => net.sent('POST', 'game_notes').map((call) => (call.body as { body?: string }).body)).toEqual(['O Caronte me deu desconto']);
  await press(page, 'Opções da anotação');
  await page.getByRole('menuitem', { name: /Excluir|Apagar/ }).click();
  await expect.poll(() => net.sent('DELETE', 'game_notes').length, { timeout: 30_000 }).toBe(1);
});

test('an invite link is previewed and redeemed in the active backend', async ({ page, net }) => {
  await page.goto('/convite/abcdefghijklmnopqrstuvwxyz0123456789abcdefg');
  await press(page, 'Entrar no clube');
  await expectWrite(net, 'redeem_club_invite', { path: 'club-memberships', action: 'redeem' });
  expect(net.sent('POST', 'rpc/preview_club_invite').length).toBeGreaterThan(0);
  await expect(page).toHaveURL(new RegExp(`${CLUB_PAGE}`));
});

test('a club is created and joined by code in the active backend', async ({ page, net }) => {
  await page.goto('/clubes');
  await press(page, /^Entrar com código/);
  const join = page.getByRole('dialog', { name: 'Entrar com código' });
  await join.getByRole('textbox', { name: 'Código do convite' }).fill('K7QXM2PA');
  await join.getByRole('button', { name: 'Continuar' }).click();
  await expect(join.getByRole('button', { name: 'Entrar no clube' })).toBeVisible();
  expect(net.sent('POST', 'rpc/preview_club_invite').length).toBe(1);
  await page.keyboard.press('Escape');
  await expect(join).toBeHidden();

  await press(page, /^Criar clube/);
  const create = page.getByRole('dialog', { name: 'Criar clube' });
  await create.getByRole('textbox', { name: 'Nome do clube' }).fill('Clube da Ana');
  await create.getByRole('button', { name: 'Criar clube' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/create_club').map((call) => (call.body as { club_name: string }).club_name)).toEqual(['Clube da Ana']);
});

test('club invites, settings, reports and meetings write to the active backend', async ({ page, net }, info) => {
  await page.goto(`${CLUB_PAGE}/convites`);
  await press(page, 'Criar convite');
  await page.getByRole('dialog', { name: 'Novo convite' }).getByRole('button', { name: 'Criar convite' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/create_club_invite').map((call) => (call.body as { target_club: string }).target_club)).toEqual([CLUB]);

  await page.goto(`${CLUB_PAGE}/configuracoes`);
  const invites = page.getByRole('switch', { name: 'Membros podem convidar' });
  await expect(invites).toBeEnabled();
  await invites.click();
  await press(page, 'Salvar');
  await expect(page.getByText('Configurações salvas')).toBeVisible();

  await page.goto(`${CLUB_PAGE}/moderacao`);
  const report = page.getByRole('textbox', { name: 'O que aconteceu?' });
  await hydrated(report);
  await report.fill('Mensagens ofensivas na conversa do clube');
  await press(page, 'Enviar denúncia');
  await expect.poll(() => net.sent('POST', 'club_reports').length).toBe(1);

  await page.goto(`${CLUB_PAGE}/encontros`);
  await press(page, 'Novo encontro');
  await page.getByRole('dialog', { name: 'Novo encontro' }).getByRole('button', { name: 'Criar encontro' }).click();
  await expect(page).toHaveURL(new RegExp(`/encontros/${MEETING_ID}$`));
  expect(net.sent('POST', 'rpc/club_meetings_overview').length).toBeGreaterThan(0);

  if (info.project.name === 'cloudflare') {
    expect(net.sent('POST', '/v1/realtime/writes/club-settings')).toHaveLength(1);
    expect(net.sent('POST', '/v1/realtime/writes/club-meetings').map((call) => (call.body as { action: string }).action)).toEqual(['create']);
  } else {
    expect(net.sent('PATCH', 'club_settings')).toHaveLength(1);
    expect(net.sent('POST', 'rpc/create_club_meeting')).toHaveLength(1);
  }
});

test('account preferences, rewards and blocked people use the active backend', async ({ page, net }) => {
  await page.goto('/conta/privacidade');
  await press(page, 'Desbloquear');
  await expect.poll(() => net.sent('DELETE', 'user_blocks').length).toBe(1);
  expect(net.sent('GET', 'user_blocks').length).toBeGreaterThan(0);
  expect(net.sent('GET', 'user_reward_grants').length).toBeGreaterThan(0);
  expect(net.sent('GET', 'account_preferences').length).toBeGreaterThan(0);

  await page.goto('/conta/preferencias');
  const scale = page.getByRole('radiogroup', { name: 'Notas' }).getByRole('radio', { checked: false }).first();
  await hydrated(scale);
  await scale.click();
  await expect.poll(() => net.sent('POST', 'account_preferences').length + net.sent('PATCH', 'account_preferences').length).toBe(1);
});

test('view filters are stored under the signed-in member of the active backend', async ({ page }) => {
  await page.goto('/conta/preferencias');
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('clube-do-jogo:view:last-scope'))).toBe(MEMBER);
});

test('the club page and its voting tab read the active backend', async ({ page, net }) => {
  await page.goto(CLUB_PAGE);
  await expect.poll(() => net.sent('POST', 'rpc/club_meetings_overview').length).toBeGreaterThan(0);
  await page.goto(`${CLUB_PAGE}?aba=votacao`);
  await expect.poll(() => net.sent('GET', 'games').some((call) => call.query.includes(`custom_club_id=eq.${CLUB}`))).toBe(true);
});

test('searching for a game reads the club\'s own games from the active backend and adds a new one there', async ({ page, net }) => {
  await page.route('**/api/search?*', (route) => route.fulfill({ json: [] }));
  await page.goto(`${CLUB_PAGE}?aba=votacao&modal=vote-game`);
  const search = page.getByRole('dialog', { name: 'Adicionar jogo à votação' }).getByLabel('Nome do jogo');
  await hydrated(search);
  await search.fill('Hades');
  await expect
    .poll(() => net.sent('GET', 'games').some((call) => call.query.includes('title=ilike.') && call.query.includes(CLUB)))
    .toBe(true);

  await press(page, 'Adicionar jogo personalizado ao Clube da Ana');
  await page.getByRole('dialog', { name: 'Adicionar jogo personalizado' }).getByRole('button', { name: 'Adicionar ao clube' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/create_custom_game').map((call) => (call.body as { game_title: string }).game_title)).toEqual(['Hades']);
});

test('the club picture, its art and archiving use the active backend', async ({ page, net }, info) => {
  await page.goto(`${CLUB_PAGE}/configuracoes`);
  await press(page, 'Ajustar foto');
  expect(net.sent('GET', 'club_pictures').length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Usar foto' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/set_club_picture_crop').length).toBe(1);

  await press(page, 'Trocar imagem');
  const picture = page.getByRole('dialog', { name: 'Imagem do clube' });
  await picture.getByRole('radio', { checked: false }).first().click();
  if (info.project.name === 'cloudflare') await expect.poll(() => net.sent('POST', '/v1/realtime/writes/club-settings').length).toBe(1);
  else await expect.poll(() => net.sent('PATCH', 'club_settings').length).toBe(1);
  await picture.getByRole('button', { name: 'Remover foto' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/set_club_picture').length).toBe(1);
  await expect(picture).toBeHidden();

  await press(page, 'Arquivar clube');
  await page.getByRole('alertdialog', { name: 'Arquivar Clube da Ana?' }).getByRole('button', { name: 'Arquivar' }).click();
  await expect.poll(() => net.sent('POST', 'rpc/archive_club').map((call) => (call.body as { target_club: string }).target_club)).toEqual([CLUB]);
});

test('a member is promoted in the active backend', async ({ page, net }) => {
  await page.goto(`${CLUB_PAGE}?aba=membros`);
  await press(page, 'Ações para Bruno');
  await page.getByRole('menuitem', { name: 'Tornar administrador' }).click();
  await expectWrite(net, 'manage_club_member', { path: 'club-memberships', action: 'manage' });
});

test('a meeting is created from the club page in the active backend', async ({ page, net }) => {
  await page.goto(CLUB_PAGE);
  await press(page, 'Novo encontro');
  await page.getByRole('dialog', { name: 'Novo encontro' }).getByRole('button', { name: 'Criar encontro' }).click();
  await expectWrite(net, 'create_club_meeting', { path: 'club-meetings', action: 'create' });
});

test('a meeting proposal is approved in the active backend', async ({ page, net }) => {
  await page.goto(`${CLUB_PAGE}/encontros/${MEETING_ID}`);
  await press(page, 'Aprovar');
  await expectWrite(net, 'approve_club_meeting', { path: 'club-meetings', action: 'approve' });
});

test('a reward is marked as seen in the active backend', async ({ page, net }) => {
  net.tables.user_reward_grants = [REWARD_GRANT];
  await page.goto(CLUB_PAGE);
  await press(page, 'Agora não');
  await expectWrite(net, 'acknowledge_reward_grant', { path: 'reward-grants', action: 'acknowledge' });
});

test('leaving the account signs out of the active backend', async ({ page, net }, info) => {
  await page.goto('/conta');
  await press(page, 'Sair da conta');
  await expect.poll(() => net.sent('POST', info.project.name === 'cloudflare' ? '/v1/auth/logout' : '/auth/v1/logout').length).toBe(1);
});

test.describe('the email code sign-in', () => {
  const START = '/v1/auth/email/start';
  const VERIFY = '/v1/auth/email/verify';
  const code = (page: Page) => page.getByRole('textbox', { name: 'Código de oito dígitos' });

  test.beforeEach(({ net }, info) => {
    test.skip(info.project.name !== 'cloudflare', 'only the Worker sends codes');
    net.signIn.signedOut = true;
  });

  async function askForCode(page: Page, path: string) {
    await page.goto(path);
    await press(page, 'Entrar com código por e-mail');
    await expect(page.getByRole('heading', { name: 'Entrar com código' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeFocused();
    await page.getByRole('textbox', { name: 'E-mail' }).fill('caio@hotmail.com');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible();
  }

  test('signs the member in and opens the page they came for', async ({ page, net }) => {
    await askForCode(page, '/entrar?next=%2Fclubes');
    expect(net.sent('POST', START).map((call) => call.body)).toEqual([{ email: 'caio@hotmail.com' }]);
    await expect(page.getByText('Se caio@hotmail.com tiver uma conta, o código chega em instantes')).toBeVisible();
    await expect(code(page)).toBeFocused();
    await expect(code(page)).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(page.getByRole('button', { name: /^Reenviar código em \d+ s$/ })).toBeDisabled();

    net.signIn.verify = { status: 401, json: { error: 'invalid_code' } };
    await code(page).fill('00000000');
    await press(page, 'Entrar');
    await expect(page.getByRole('alert').filter({ hasText: 'Código incorreto ou vencido' })).toBeVisible();
    await expect(code(page)).toHaveValue('');

    net.signIn.verify = { status: 200, json: { access_token: 'cloudflare-access', token_type: 'bearer', expires_in: 900, user: { id: MEMBER, email: 'ana@example.com' } } };
    await code(page).pressSequentially('0425 1783');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/clubes');
    await expect(page.getByRole('heading', { name: 'Clube da Ana' })).toBeVisible();
    expect(net.sent('POST', VERIFY).map((call) => call.body)).toEqual([
      { email: 'caio@hotmail.com', code: '00000000', platform: 'web' },
      { email: 'caio@hotmail.com', code: '04251783', platform: 'web' },
    ]);
  });

  test('keeps a code already sent usable when asking again is limited, and walks back to Google', async ({ page, net }) => {
    net.signIn.start = { status: 429, json: { error: 'rate_limited' }, headers: { 'retry-after': '1800' } };
    await askForCode(page, '/entrar');
    await expect(page.getByText('Nenhum código novo foi enviado. Se você já recebeu um, digite-o abaixo.')).toBeVisible();
    await expect(page.getByText('Muitos pedidos seguidos. Para pedir outro código, espere 30 min.')).toBeVisible();
    await expect(page.getByText('o código chega em instantes')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reenviar código em 30 min' })).toBeDisabled();
    await press(page, 'Usar outro e-mail');
    await expect(page.getByRole('textbox', { name: 'E-mail' })).toHaveValue('caio@hotmail.com');
    await press(page, 'Voltar');
    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  });

  test('the code step offers support without losing the step', async ({ page, context }) => {
    await askForCode(page, '/entrar');
    const [support] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Não recebeu o código?' }).click()]);
    await expect(support.getByRole('heading', { name: 'O código não chega' })).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible();
  });

  test('shows all eight digits on the narrowest phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await askForCode(page, '/entrar');
    await code(page).fill('88888888');
    const overflow = await code(page).evaluate((input) => input.scrollWidth - input.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('stays hidden while the Worker does not offer it', async ({ page, net }) => {
    net.signIn.methods = ['google'];
    await page.goto('/entrar');
    await hydrated(page.getByRole('button', { name: 'Continuar com Google' }));
    await expect.poll(() => net.sent('GET', '/v1/auth/methods').length).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Entrar com código por e-mail' })).toHaveCount(0);
  });
});

test('a browser that already had push keeps it: the Worker renews it on the first start, the site routes stay as they were', async ({ page, net }, info) => {
  const site: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/push/')) site.push(`${request.method()} ${pathname}`);
  });
  await page.addInitScript(() => {
    const subscription = (endpoint: string, key: ArrayBuffer) => ({
      endpoint,
      options: { applicationServerKey: key, userVisibleOnly: true },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: 'p256dh', auth: 'auth' } }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    });
    let current: ReturnType<typeof subscription> | null = subscription('https://fcm.googleapis.com/fcm/send/retired', new Uint8Array(65).fill(9).buffer);
    const registration = {
      pushManager: {
        getSubscription: async () => current,
        subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array<ArrayBuffer> }) => {
          current = subscription('https://fcm.googleapis.com/fcm/send/renewed', applicationServerKey.slice().buffer);
          return current;
        },
      },
    };
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', { value: async () => registration });
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
  });
  await page.goto('/conta/notificacoes');
  const saved = () => net.sent('POST', '/v1/push/subscribe').map((call) => (call.body as { endpoint: string }).endpoint);
  if (info.project.name === 'cloudflare') {
    await expect.poll(saved).toEqual(['https://fcm.googleapis.com/fcm/send/renewed']);
    await expect(page.getByText('Ativadas')).toBeVisible();
    expect(net.sent('DELETE', '/v1/push/subscribe').map((call) => (call.body as { endpoint: string }).endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/retired']);
    expect(site).toEqual([]);
    return;
  }
  await expect(page.getByRole('button', { name: 'Ativar' })).toBeEnabled();
  expect(new Set(site)).toEqual(new Set(['POST /api/push/subscribe/status']));
  expect(saved()).toEqual([]);
});

test.describe('a session renewal the server does not answer', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'cloudflare', 'only the Cloudflare mode renews through cf-api'));

  const login = (page: Page) => page.getByRole('button', { name: 'Continuar com Google' });
  const enter = (page: Page) => page.getByRole('link', { name: 'Entrar', exact: true });
  const problem = (page: Page) => page.getByRole('heading', { name: 'Não foi possível abrir sua conta agora' });

  for (const refresh of ['hang', 'down'] as const) {
    for (const path of ['/clubes', '/inicio', '/convite/ABCD2345']) {
      test(`${refresh === 'hang' ? 'hanging' : 'failing'} on ${path} offers another try instead of the login, and the try opens the account`, async ({ page, net, context, baseURL }, info) => {
        await context.addCookies([{ name: 'clube-membro', value: '1', url: baseURL! }]);
        net.signIn.refresh = refresh;
        await page.goto(path);
        await expect(problem(page)).toBeVisible();
        await expect(login(page)).toHaveCount(0);
        await expect(enter(page)).toHaveCount(0);
        await expect(page.getByText('Entre para usar o código')).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('retry.png') });
        net.signIn.refresh = 'answer';
        await press(page, 'Tentar de novo');
        await expect(problem(page)).toHaveCount(0);
        await expect(enter(page)).toHaveCount(0);
        await expect(page.getByText('Entre para usar o código')).toHaveCount(0);
        if (path === '/clubes') await expect(page.getByRole('heading', { name: 'Clube da Ana' })).toBeVisible();
      });
    }
  }

  test('a clear refusal on the new try leads to the login', async ({ page, net, context, baseURL }) => {
    await context.addCookies([{ name: 'clube-membro', value: '1', url: baseURL! }]);
    net.signIn.refresh = 'down';
    await page.goto('/clubes');
    await expect(problem(page)).toBeVisible();
    net.signIn.refresh = 'answer';
    net.signIn.signedOut = true;
    await press(page, 'Tentar de novo');
    await expect(login(page)).toBeVisible();
  });

  test('a member who cannot recover the session can still choose to sign in again', async ({ page, net, context, baseURL }) => {
    await context.addCookies([{ name: 'clube-membro', value: '1', url: baseURL! }]);
    net.signIn.refresh = 'down';
    await page.goto('/clubes');
    await page.getByRole('link', { name: 'Entrar de novo' }).click();
    await expect(login(page)).toBeVisible();
    net.signIn.refresh = 'answer';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('heading', { name: 'Clube da Ana' })).toBeVisible();
    await expect(page).toHaveURL(/\/clubes$/);
  });

  for (const [screen, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]] as const) {
    test(`hanging with the account open on the ${screen} shows one notice, and the screens come back with the session`, async ({ page, net }, info) => {
      await page.setViewportSize(viewport);
      net.signIn.expiresIn = 3;
      await page.goto('/clubes');
      await expect(page.getByRole('heading', { name: 'Clube da Ana' })).toBeVisible();
      net.signIn.refresh = 'hang';
      await page.getByRole('link', { name: /Clube da Ana/ }).first().click();
      const notice = page.getByRole('status').filter({ hasText: 'Sua conta não respondeu' });
      await expect(notice).toBeVisible({ timeout: 40_000 });
      await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(1);
      await expect(problem(page)).toHaveCount(0);
      await expect(login(page)).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('notice.png') });
      Object.assign(net.signIn, { refresh: 'answer', expiresIn: 900 });
      await press(page, 'Tentar de novo');
      await expect(notice).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`${CLUB_PAGE}$`));
      await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
    });
  }

  test('signing out without an answer from the server leaves the account here, also after a reload', async ({ page, net }) => {
    net.signIn.logout = 'hang';
    await page.goto('/conta');
    await press(page, 'Sair da conta');
    await expect(login(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Avisos' }).getByText('Você saiu neste aparelho, mas o servidor não confirmou o fim da sessão.')).toBeVisible();
    net.signIn.logout = 'answer';
    await page.reload();
    await expect(login(page)).toBeVisible();
    await expect.poll(() => net.sent('POST', '/v1/auth/logout').length).toBe(2);
  });

  test('a visitor keeps the public page', async ({ page, net }) => {
    net.signIn.refresh = 'down';
    await page.goto('/inicio');
    await expect(page.getByText('Não foi possível restaurar sua sessão.')).toBeVisible();
    await expect(problem(page)).toHaveCount(0);
    await expect(enter(page).first()).toBeVisible();
  });
});

const CYCLE = { id: '66666666-6666-4666-8666-666666666666', club_id: CLUB, month: '2026-12', game_id: GAME, status: 'active', started_at: '2026-12-01T12:00:00.000Z', ends_at: null, closed_at: null, selected_by: MEMBER, game: { id: GAME, title: 'Hades', image_url: null, release_year: 2020, duration_hours: null, platforms: [], custom_club_id: null } };
const FIRST_GAME = 'Escolha o primeiro jogo do clube';
const CLAIMS_EMPTY = /Escolha o primeiro jogo|O clube ainda não começou|A estante está vazia|Ainda não há conversa|começa junto com o primeiro ciclo|Ciclo não encontrado/;

for (const [screen, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]] as const) {
  test.describe(`club cycles on the ${screen}`, () => {
    test.use({ viewport });

    const retry = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Tentar de novo' }).first();
    const showsFailure = async (page: Page, path: string) => {
      await page.goto(`${CLUB_PAGE}${path}`);
      await expect(retry(page), path).toBeVisible();
      await expect(page.getByText(CLAIMS_EMPTY), path).toHaveCount(0);
    };

    test('a failed read never looks like a club without games, and trying again opens the club', async ({ page, net }) => {
      net.tables.club_cycles = [CYCLE];
      net.down.add('club_cycles');
      for (const path of ['?aba=votacao', '?aba=estante', '']) await showsFailure(page, path);
      await hydrated(retry(page));
      net.down.clear();
      await retry(page).click();
      await expect(page.getByRole('main').getByText('Hades').first()).toBeVisible();
      await expect(retry(page)).toHaveCount(0);
    });

    test('a failed read is an error in the conversation and in a past cycle too', async ({ page, net }) => {
      net.down.add('club_cycles');
      for (const path of ['/conversa', '/ciclos/2026-11']) await showsFailure(page, path);
    });

    test('a failed read keeps showing the copy saved on this device', async ({ page, net }) => {
      net.tables.club_cycles = [CYCLE];
      await page.goto(CLUB_PAGE);
      await expect(page.getByRole('main').getByText('Hades').first()).toBeVisible();
      net.down.add('club_cycles');
      const before = net.sent('GET', 'club_cycles').length;
      await page.reload();
      await expect.poll(() => net.sent('GET', 'club_cycles').length).toBeGreaterThan(before);
      await expect(page.getByRole('main').getByText('Hades').first()).toBeVisible();
      await expect(page.getByText(FIRST_GAME)).toHaveCount(0);
    });

    test('a club known to have no cycles opens from its saved copy while the read is on its way', async ({ page, net }) => {
      net.tables.club_cycles = [];
      await page.goto(CLUB_PAGE);
      await expect(page.getByText(FIRST_GAME)).toBeVisible();
      let asked = false;
      await page.route(/\/club_cycles\?/, () => {
        asked = true;
        return new Promise(() => undefined);
      });
      await page.reload();
      await expect(page.getByText(FIRST_GAME)).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => asked).toBe(true);
      await expect(page.getByText(FIRST_GAME)).toBeVisible();
    });

    test('an empty copy saved on this device does not stand in for a failed read', async ({ page, net }) => {
      net.tables.club_cycles = [];
      await page.goto(CLUB_PAGE);
      await expect(page.getByText(FIRST_GAME)).toBeVisible();
      net.down.add('club_cycles');
      await page.reload();
      await expect(retry(page)).toBeVisible();
      await expect(page.getByText(FIRST_GAME)).toHaveCount(0);
    });
  });
}

const LIST = '55555555-5555-4555-8555-555555555555';
const LIST_OWNER = '77777777-7777-4777-8777-777777777777';
const LIST_TITLES = ['RPGs', 'Jogos estranhamente parecidos que quase ninguém terminou, em ordem de saudade'];
const listGame = { id: GAME, title: 'Hades', image_url: null, release_year: 2020, platforms: [], custom_club_id: null };
const listRow = (title: string, owner_id: string) => ({ id: LIST, owner_id, title, description: null, ranked: false, visibility: 'public', created_at: CYCLE.started_at, updated_at: CYCLE.started_at });

test.describe('the actions of a list on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  async function expectActionsInside(page: Page, title: string, names: RegExp[]) {
    await page.goto(`/listas/${LIST}`);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    const actions = [...names.map((name) => page.getByRole('main').getByRole('button', { name }).or(page.getByRole('main').getByRole('link', { name }))), page.getByRole('button', { name: 'Exibição' })];
    for (const action of actions) await expect(action).toBeVisible();
    for (const theme of themes) {
      await page.evaluate((id) => (document.documentElement.dataset.theme = id), theme.id);
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(async () => {
          document.body.getBoundingClientRect();
          await document.fonts.ready;
        });
        const heading = (await page.getByRole('heading', { name: title }).locator('xpath=ancestor::header').boundingBox())!;
        for (const action of actions) {
          await expect
            .poll(async () => {
              const box = (await action.boundingBox())!;
              return Math.max(heading.x - box.x, box.x + box.width - heading.x - heading.width);
            }, { message: `${await action.innerText() || 'Exibição'} in ${theme.id} at ${width} px`, timeout: 5_000 })
            .toBeLessThanOrEqual(0.5);
        }
      }
    }
  }

  for (const title of LIST_TITLES) {
    test(`stay inside the page for a visitor: ${title}`, async ({ page, net }, info) => {
      test.skip(info.project.name !== 'cloudflare', 'the visitor list comes from the site route, the same in both modes');
      net.signIn.signedOut = true;
      await page.route(`**/api/lists/${LIST}`, (route) =>
        route.fulfill({ json: { list: listRow(title, LIST_OWNER), owner: { id: LIST_OWNER, name: 'Bruno', avatar_url: null }, items: [{ game: listGame, position: 1, note: null }] } }),
      );
      await expectActionsInside(page, title, [/^Entrar para seguir/, /^Compartilhar$/]);
    });

    test(`stay inside the page for the owner: ${title}`, async ({ page, net }) => {
      net.tables.game_lists = [{ ...listRow(title, MEMBER), items: [{ position: 1, note: null, game: listGame }] }];
      await expectActionsInside(page, title, [/^Adicionar jogo$/, /^Organizar$/]);
    });
  }
});
