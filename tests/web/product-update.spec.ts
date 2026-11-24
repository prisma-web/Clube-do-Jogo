import { expect, test } from '@playwright/test';
import { currentProductUpdate, productUpdateStorageKey } from '../../packages/domain/src/product-updates';

const SEEN_KEY = productUpdateStorageKey(currentProductUpdate.id);

test('closing the product update on the first step remembers it was shown', async ({ page }) => {
  await page.goto('/c/clube-do-jogo?novidades=atual');
  const dialog = page.getByRole('dialog', { name: currentProductUpdate.title });
  await expect(dialog.getByRole('heading', { name: currentProductUpdate.steps[0].title })).toBeVisible();

  await dialog.getByRole('button', { name: 'Fechar novidades' }).click();

  await expect(dialog).toBeHidden();
  expect(await page.evaluate(key => window.localStorage.getItem(key), SEEN_KEY)).toBe('true');
});
