import { apiRoutes, type ApiRequestBody } from '@clube-do-jogo/data';

type ClubPushTransport = {
  request(path: string, init?: RequestInit): Promise<Response>;
};

export type ClubPushInput = {
  clubId: string;
  gameId: string;
  month: string;
  mode: 'current' | 'next';
  closedMonth?: string | null;
};

type PushPostRoute = typeof apiRoutes.pushClubGame | typeof apiRoutes.pushRewards;

async function post(transport: ClubPushTransport, route: PushPostRoute, body: ApiRequestBody<'pushClubGame'> | ApiRequestBody<'pushRewards'>) {
  return await transport.request(route.path, {
    method: route.method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function dispatchClubGamePush(getTransport: () => ClubPushTransport, input: ClubPushInput): Promise<void> {
  let transport: ClubPushTransport;
  try {
    transport = getTransport();
  } catch {
    return;
  }
  const requests: Array<Promise<unknown>> = [
    post(transport, apiRoutes.pushClubGame, { clubId: input.clubId, gameId: input.gameId, month: input.month } satisfies ApiRequestBody<'pushClubGame'>),
  ];
  if (input.mode === 'next' && input.closedMonth) {
    requests.push(post(transport, apiRoutes.pushRewards, { clubId: input.clubId, clubMonth: input.closedMonth } satisfies ApiRequestBody<'pushRewards'>));
  }
  await Promise.allSettled(requests);
}
