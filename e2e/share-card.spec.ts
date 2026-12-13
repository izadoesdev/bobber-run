import { test, expect, sail, landFish } from './fixtures';

// A catch worth showing off (here: a new species) offers Share on its card; without a share sheet it saves the
// picture and copies the link.
test('a new species offers Share, which saves a picture of the catch', async ({ page }) => {
  await sail(page);
  await landFish(page);
  const share = page.locator('.card .share');
  await expect(share).toBeVisible();
  const download = page.waitForEvent('download');
  await page.evaluate(() => {
    (navigator as { canShare?: unknown }).canShare = undefined;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.body.dataset.shared = text; } } });
  });
  await share.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^bobber-run-.+\.png$/);
  await expect(page.locator('body')).toHaveAttribute('data-shared', /\?catch=/);
  await expect(page.locator('.toast')).toContainText('Picture saved and link copied');
});

test('Share opens immediately, then retries a failed postcard when permission is denied', async ({ page }) => {
  const postcard = Promise.withResolvers<void>();
  await page.route(/\/assets\/postcard-[\w-]+\.js$/, async route => { await postcard.promise; await route.abort(); }, { times: 1 });
  await sail(page);
  await page.evaluate(() => {
    navigator.share = async data => {
      document.body.dataset.native = data?.url;
      throw new DOMException('Not allowed', 'NotAllowedError');
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.body.dataset.copied = text; } } });
  });
  await landFish(page);
  const download = page.waitForEvent('download');
  await page.locator('.card .share').click();
  await expect(page.locator('body')).toHaveAttribute('data-native', /\?catch=/);
  await expect(page.locator('body')).toHaveAttribute('data-copied', /\?catch=/);
  postcard.resolve();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});
