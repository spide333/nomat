import { test, expect } from '@playwright/test';

/** Wait for React to hydrate the page (checks for __reactProps on any input/button). */
async function waitForReact(page: import('@playwright/test').Page) {
  await page.waitForFunction(
    () => {
      const el = document.querySelector('input, button');
      return el ? Object.keys(el).some(k => k.startsWith('__reactProps')) : false;
    },
    { timeout: 15_000 },
  );
}

test('two guests reach lobby and host can start a round', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();

  // Host creates room
  await host.goto('/play/create');
  await waitForReact(host);
  await host.locator('input').click();
  await host.locator('input').pressSequentially('alice');
  await host.locator('button[type=submit]').click();
  await host.waitForURL(/\/room\/[A-HJ-NP-Z2-9]{6}$/, { timeout: 10_000 });
  const url = host.url();
  const code = url.split('/').pop()!;

  // Guest joins
  await guest.goto('/play/join');
  await waitForReact(guest);
  await guest.locator('input').first().click();
  await guest.locator('input').first().pressSequentially(code);
  await guest.locator('input').nth(1).click();
  await guest.locator('input').nth(1).pressSequentially('bob');
  await guest.locator('button[type=submit]').click();
  await guest.waitForURL(`**/room/${code}`, { timeout: 10_000 });

  // Both see 2 players in lobby (allow time for realtime broadcast)
  await expect(host.locator('h2')).toContainText('참가자 (2)', { timeout: 15_000 });
  await expect(guest.locator('h2')).toContainText('참가자 (2)', { timeout: 15_000 });

  // Host starts game
  await host.locator('button:has-text("게임 시작")').click();

  // Both see Round 1 within 10s
  await expect(host.locator('text=Round 1')).toBeVisible({ timeout: 10_000 });
  await expect(guest.locator('text=Round 1')).toBeVisible({ timeout: 10_000 });

  // The timer should tick — capture two snapshots
  await host.waitForTimeout(1500);
  const elapsed1 = await host.locator('text=/\\d+s \\/ \\d+s/').first().textContent();
  await host.waitForTimeout(1500);
  const elapsed2 = await host.locator('text=/\\d+s \\/ \\d+s/').first().textContent();
  expect(elapsed1).not.toBe(elapsed2);

  // Clean up
  await hostContext.close();
  await guestContext.close();
});
