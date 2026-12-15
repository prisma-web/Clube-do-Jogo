import type { Page } from '@playwright/test';
import { DEMO_CLUB } from '@clube-do-jogo/data';
import { quickVotingClosedKey } from '@clube-do-jogo/domain';
import { demoProfiles } from '@clube-do-jogo/domain/demo';

export async function keepQuickVotingClosed(page: Page) {
  await page.addInitScript(
    key => window.localStorage.setItem(key, String(Date.now())),
    quickVotingClosedKey(demoProfiles[0].id, DEMO_CLUB.id),
  );
}
