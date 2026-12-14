import { expect, type Locator } from '@playwright/test';

export async function hydrated(target: Locator) {
  await expect
    .poll(
      () =>
        target.evaluate(element =>
          [document.body, element].every(node => Object.keys(node).some(key => key.startsWith('__reactProps$'))),
        ),
      { message: 'the root committed hydration and this element has React props', timeout: 30_000, intervals: [50] },
    )
    .toBe(true);
}
