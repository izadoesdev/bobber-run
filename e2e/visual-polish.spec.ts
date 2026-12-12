import { test, expect, sail, dockHome } from './fixtures';

test('Float typography is local, smooth and switchable without losing the pixel option @both', async ({ page }, info) => {
  await sail(page);
  await page.evaluate(() => { const { G } = window.BR; G.story = { i: 99, base: { ...G.stats }, shown: true }; });
  if (info.project.name === 'phone') await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  else await page.keyboard.press('Escape');
  const settings = page.locator('.menu .item').filter({ hasText: /^Settings$/i });
  if (info.project.name === 'phone') await settings.tap();
  else await settings.click();
  const font = page.locator('.item').filter({ has: page.locator('span').getByText('Font', { exact: true }) });
  await expect(font).toContainText('Float');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('#ui').evaluate(e => getComputedStyle(e).fontFamily)).toContain('Onest');
  expect(await page.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).toContain('Lilita');
  // a face that actually loaded, not just a family name the browser can stand in for
  const loaded = (family: string) => page.evaluate(f => Array.from(document.fonts.values()).some(face => face.family.replace(/["']/g, '') === f && face.status === 'loaded'), family);
  await expect.poll(() => loaded('Lilita')).toBe(true);
  await expect.poll(() => loaded('Onest')).toBe(true);

  for (const [name, family] of [['Pixel', 'Jersey'], ['Plain', 'system-ui'], ['Float', 'Lilita']]) {
    await font.scrollIntoViewIfNeeded();
    const box = await font.boundingBox();
    const position = { x: box!.width - 15, y: box!.height / 2 };
    if (info.project.name === 'phone') await font.tap({ position });
    else await font.click({ position });
    await expect(font).toContainText(name);
    expect(await page.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).toContain(family);
    if (name === 'Pixel') await expect.poll(() => loaded('Jersey')).toBe(true);
    expect(await page.locator('#ui').evaluate(e => getComputedStyle(e).fontFamily)).toContain(name === 'Plain' ? 'system-ui' : 'Onest');
    if (info.project.name === 'phone') expect(await page.locator('#touch').evaluate(e => getComputedStyle(e).fontFamily)).toContain(family);
  }
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.BR?.SET.font)).toBe('harbour');
});

test('a saved pixel-font preference is still honoured', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bobber-run-settings', JSON.stringify({ font: 'pixel' })));
  await sail(page);
  await expect(page.locator('#ui')).toHaveClass(/pixel/);
  expect(await page.locator('.hud-bar .coins').evaluate(e => getComputedStyle(e).fontFamily)).toContain('Jersey');
});

test('every boat has a labelled, uncropped portrait, including the tallest rigs', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await sail(page);
  const ids = await page.evaluate(() => Object.keys(window.BR.MODELS.BOAT_MODELS));
  for (const id of ids) {
    await page.evaluate(id => { const { G } = window.BR; G.boatId = id; G.mode = 'ship'; }, id);
    const portrait = page.locator(`.boat-portrait[data-boat="${id}"]`);
    await expect(portrait.getByRole('img', { name: /three-quarter view/ })).toBeVisible();
    await expect(portrait.locator('figcaption')).not.toBeEmpty();
    await expect.poll(() => portrait.locator('canvas').evaluate(canvas => {
      const ctx = canvas.getContext('2d')!, { width, height } = canvas;
      const { data } = ctx.getImageData(0, 0, width, height);
      let left = width, top = height, right = -1, bottom = -1;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] < 128) continue;
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      const fits = left > 2 && top > 2 && right < width - 3 && bottom < height - 3 && right - left > width * 0.2;
      return fits ? 'fits' : { width, height, left, top, right, bottom };
    }), { message: `${id} portrait fits inside its canvas` }).toBe('fits');
  }
  await page.screenshot({ path: test.info().outputPath('superyacht-portrait.png'), animations: 'disabled' });
});

test('the shipyard has legible thumbnails and a separate scrolling detail body @both', async ({ page }, info) => {
  await sail(page);
  await dockHome(page);
  await page.evaluate(() => {
    const { G, GAME } = window.BR;
    G.toasts = [];
    GAME.setTab(GAME.portTabs(G.menu.port).indexOf('SHIPYARD'));
  });
  const thumb = page.locator('.boat-thumb').first();
  await expect(thumb).toBeVisible();
  const bounds = await thumb.boundingBox();
  expect(bounds!.width).toBeGreaterThanOrEqual(40);
  const footer = await page.locator('.d-foot').boundingBox(), body = await page.locator('.detail > .d-body').boundingBox();
  expect(body!.y + body!.height).toBeLessThanOrEqual(footer!.y);
  await expect(page.locator('.detail > .d-body')).toContainText('Quiet oars');
  if (info.project.name === 'desktop') await expect(page.locator('.boat-portrait')).toBeVisible();
  await page.screenshot({ path: info.outputPath('shipyard.png'), animations: 'disabled' });
});

test('portrait shipyard and journal keep their controls inside the viewport @phone', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 851 });
  await sail(page);
  await dockHome(page);
  await page.evaluate(() => {
    const { G, GAME } = window.BR;
    G.toasts = [];
    GAME.setTab(GAME.portTabs(G.menu.port).indexOf('SHIPYARD'));
  });
  await expect(page.getByRole('button', { name: /Leave port/i })).toBeVisible();
  expect(await page.locator('.screen').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  expect(await page.locator('.boat-portrait figcaption').evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12);
  await page.screenshot({ path: test.info().outputPath('portrait-shipyard.png'), animations: 'disabled' });
  const detail = page.locator('.detail > .d-body');
  await detail.scrollIntoViewIfNeeded();
  expect((await detail.boundingBox())!.height).toBeGreaterThan(60);
  await expect(detail).toContainText('Quiet oars');
  const action = page.locator('.detail .d-foot');                     // the boat you sail says so in place of a button
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText('You are sailing this boat');
  await expect(action).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: test.info().outputPath('portrait-shipyard-detail.png'), animations: 'disabled' });
  await page.getByRole('button', { name: /Leave port/i }).tap();
  await expect.poll(() => page.evaluate(() => window.BR.G.mode)).toBe('play');
  await page.evaluate(() => { window.BR.G.regionsSeen.push('volcanic'); });
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await page.getByRole('button', { name: 'Journal', exact: true }).tap();
  expect(await page.evaluate(() => { window.BR.tick(0); return window.BR.G.mode; })).toBe('journal');
  await expect(page.getByRole('button', { name: 'Close journal' })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/touch/);
  await expect(page.locator('.detail')).toContainText('tap Cast');
  expect(await page.locator('.journal-list').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('portrait-harbour-journal.png'), animations: 'disabled' });
});

test('the phone rail follows all seven services and leaves transactions in view @phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await sail(page);
  await dockHome(page);
  const tabs = await page.evaluate(() => {
    const { G, SET, apply, NET, GAME } = window.BR;
    NET.on = true;
    G.projects = ['pier', 'market'];
    SET.ui = 1.5;
    SET.contrast = true;
    apply();
    return GAME.portTabs(G.menu.port);
  });
  expect(tabs).toHaveLength(7);
  for (const [i, tab] of tabs.entries()) {
    await page.evaluate(i => window.BR.GAME.setTab(i), i);
    const selected = page.locator('.tab.on');
    await expect(selected).toHaveAttribute('data-track', `port-tab-${tab}`);
    await expect(selected).toBeInViewport({ ratio: 1 });
    await expect(page.locator('[data-track=port-leave]')).toBeInViewport({ ratio: 1 });
    // a selected row with an action keeps its button in view; a finished harbour project has none
    const action = page.locator('.d-foot button');
    const acts = await page.evaluate(() => {
      const { G, GAME } = window.BR;
      const it = GAME.portItems(G.menu.port)[G.menu.sel] as { kind: string; action?: string; pr?: { id: string } } | undefined;
      return !!it?.action && !(it.kind === 'project' && (G.projects as string[]).includes(it.pr?.id ?? ''));
    });
    if (acts) await expect(action).toBeInViewport({ ratio: 1 });
    else await expect(action).toHaveCount(0);
  }
  // Completed projects are disabled, but the selected one still needs the inverted row.
  const row = page.locator('.port .item.sel.off');
  await expect(row).toHaveCSS('background-color', 'rgb(41, 35, 69)');
  await expect(row).toHaveCSS('color', 'rgb(255, 254, 252)');
});

test('the market quotes the real batch total when each successive fish pays less', async ({ page }) => {
  await sail(page);
  await dockHome(page);
  const { total, low, high } = await page.evaluate(() => {
    const { G, GAME } = window.BR;
    G.active = [];
    G.hold = Array.from({ length: 3 }, () => ({ sp: 0, kg: 1, value: 100, trophy: false }));
    G.menu.sel = GAME.portItems(G.menu.port).findIndex((r: { kind: string }) => r.kind === 'sell');
    const each = GAME.fishValue(G.hold[0]);
    const prices = [0, 1, 2].map(i => Math.round(each * GAME.priceAt(G.menu.port, 0, i)));   // each fish sold lowers the next one's price
    return { total: prices.reduce((sum, v) => sum + v, 0), low: Math.min(...prices), high: Math.max(...prices) };
  });
  const usd = (v: number) => '$' + v.toLocaleString('en-US');
  await expect(page.locator('.ledger .row').first()).toContainText('× 3');
  await expect(page.locator('.ledger .row').first()).toContainText(`${usd(low)}–${usd(high)} each`);
  const sell = page.locator('[data-track=port-sell]');
  await expect(sell).toContainText(`$${total}`);
  await sell.click();
  await expect(page.locator('.sale-receipt')).toHaveText(`Sold 3 fish for $${total}`);
});
