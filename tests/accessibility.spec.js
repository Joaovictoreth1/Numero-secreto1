import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choose, enter, guide, ready, root } from './fixtures.js';

async function printViolations(page) {
  const findings = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return findings.violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)]);
}

async function enlarge(page) {
  return page.evaluate(() => {
    const elements = [...document.querySelectorAll('html, body, body *')].filter((element) => element instanceof HTMLElement);
    const sizes = elements.map((element) => parseFloat(getComputedStyle(element).fontSize));
    elements.forEach((element, index) => { element.style.fontSize = sizes[index] * 2 + 'px'; });
    return {
      width: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    };
  });
}

test('keyboard focus is visible and axe finds no violations in the playable entry or the guide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Pular para o conteúdo' });
  await expect(skip).toBeFocused();
  expect(await skip.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe('3px');
  await page.keyboard.press('Enter');
  await expect(page.locator('#principal')).toBeFocused();
  await page.getByRole('link', { name: 'Laboratório', exact: true }).click();
  await expect(page.locator('#lab')).toBeVisible();
  expect(await printViolations(page)).toEqual([]);
  await page.goto(guide);
  await expect(page.locator('#worksheet')).toBeVisible();
  expect(await printViolations(page)).toEqual([]);
});

test('a 360 px viewport and text at 200% keep the responsive layout inside the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await choose(page, 'eclipse');
  await enter(page, 66);
  await page.getByText('Eficiência por dificuldade', { exact: true }).click();
  await page.getByText('Gerenciar dados locais', { exact: true }).click();
  await page.getByRole('link', { name: 'Laboratório', exact: true }).click();
  await expect(page.locator('#lab')).toBeVisible();

  const main = await enlarge(page);
  expect(main.page).toBeLessThanOrEqual(main.width + 1);
  expect(main.body).toBeLessThanOrEqual(main.width + 1);
  await page.goto(guide + '#caderno');
  await page.getByText('Explore as consequências da próxima ação', { exact: true }).click();
  const help = await enlarge(page);
  expect(help.page).toBeLessThanOrEqual(help.width + 1);
  expect(help.body).toBeLessThanOrEqual(help.width + 1);
});

test('reduced motion and script-free visits use the local SVG and static instructions', async ({ page, browser, baseURL }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await expect(page.locator('.signal-stage img')).toBeVisible();
  await expect(page.locator('.model')).toHaveCount(0);
  expect(requests.some((url) => url.endsWith('/scene.js'))).toBe(false);
  expect(requests.every((url) => new URL(url).origin === baseURL)).toBe(true);

  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const fallback = await context.newPage();
    await fallback.goto(root);
    await expect(fallback.locator('.signal-stage img')).toBeVisible();
    const staticHelp = fallback.locator('noscript p');
    await expect(staticHelp).toContainText('Ative JavaScript para jogar.');
    await staticHelp.locator('a').click();
    await expect(fallback.getByRole('heading', { name: 'Regras da rodada' })).toBeVisible();
    await expect(fallback.locator('#treino noscript p')).toContainText('Com JavaScript desligado, aplique este cenário no papel:');
  } finally {
    await context.close();
  }
});

test('the local 3D scene enhances on demand and returns to static when motion is limited', async ({ page }) => {
  await ready(page);
  await expect(page.locator('.model')).toBeVisible();
  await expect(page.locator('.model .orbit')).toHaveCount(4);
  await page.getByRole('link', { name: 'Diário', exact: true }).click();
  await expect(page.locator('#diario')).toHaveClass(/revealed/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.model')).toBeHidden();
  await expect(page.locator('.signal-stage img')).toBeVisible();
});

test('all static image, style and archive references resolve under the project prefix', async ({ page, request }) => {
  const errors = [];
  page.on('response', (response) => { if (response.status() >= 400) errors.push(response.url()); });
  await ready(page);
  await page.goto(guide);
  await expect(page.locator('#training')).toBeVisible();
  expect(errors).toEqual([]);
  for (const file of ['img/bg.png', 'img/JS Game_files/style.css', 'img/JS Game_files/style (2).css']) {
    const response = await request.get(root + file);
    expect(response.ok(), file).toBe(true);
    if (file.endsWith('.css')) expect(await response.text()).toContain("url('../bg.png')");
  }
});
