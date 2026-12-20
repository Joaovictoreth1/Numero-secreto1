import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { backup, makeRecord, storageKey } from '../game/records.js';
import { applyGuess, dailySecret, newRound } from '../game/rules.js';
import { choose, enter, instant, ready, sampleRecords, today } from './fixtures.js';

const rows = (page) => page.locator('#record-list li');
const openTransfer = (page) => page.getByText('Gerenciar dados locais', { exact: true }).click();
const metric = (page, name) => page.locator('#metrics > div')
  .filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
const importButton = (page) => page.getByRole('button', { name: 'Importar histórico' });
const transferStatus = (page) => page.locator('#transfer-status');

async function upload(page, contents, name = 'historico.json') {
  await page.getByLabel('Arquivo para importar').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  });
  await importButton(page).click();
}

test('importing a completed daily locks the matching active round immediately', async ({ page }) => {
  await ready(page);
  await choose(page, 'classic', 'daily');
  const secret = dailySecret(today, 'classic');
  const { round } = applyGuess(newRound('classic', secret, today), secret);
  await openTransfer(page);
  await upload(page, backup([makeRecord('daily-import', instant.getTime(), round)]));
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('#guess')).toBeDisabled();
  await expect(page.locator('#announcement')).toContainText('Acertou em 1 palpite!');
});

test('history and the lab initialize when Map.groupBy is unavailable', async ({ page }) => {
  await page.addInitScript(() => { delete Map.groupBy; });
  await ready(page);
  await expect(page.locator('#calendar li')).toHaveCount(7);
  await enter(page, 7);
  await expect(rows(page)).toHaveCount(1);
});

test('filters do not change game state and the diary computes stats on the same subset', async ({ page }) => {
  await ready(page);
  await enter(page, 7);
  await choose(page, 'orbit');
  await enter(page, 3);
  await enter(page, 27);
  await expect(metric(page, 'Rodadas')).toHaveText('2');
  await expect(metric(page, 'Média nas vitórias')).toHaveText('1,5');
  await page.getByRole('button', { name: 'Novo jogo livre' }).click();
  for (const number of [1, 2, 3, 4, 5, 6]) await enter(page, number);
  await expect(metric(page, 'Derrotas')).toHaveText('1');
  await page.getByLabel('Resultado', { exact: true }).selectOption('won');
  const filters = page.locator('#filters');
  await filters.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(metric(page, 'Derrotas')).toHaveText('0');
  await filters.getByLabel('Dificuldade', { exact: true }).selectOption('orbit');
  await filters.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(metric(page, 'Melhor vitória')).toHaveText('2');
  await filters.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(rows(page)).toHaveCount(3);
});

test('history pagination and date filters keep records and controls in sync', async ({ page }) => {
  const records = sampleRecords(instant, 9);
  await page.addInitScript(({ key, records }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ records }));
  }, { key: storageKey, records });
  await ready(page);
  const next = page.getByRole('button', { name: 'Próxima página' });
  const previous = page.getByRole('button', { name: 'Página anterior' });
  await expect(rows(page)).toHaveCount(6);
  await expect(previous).toHaveAttribute('aria-disabled', 'true');
  await next.click();
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('#page-status')).toHaveText('Página 2 de 2');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByLabel('Desde (UTC)').fill('2028-01-18');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('#page-status')).toHaveText('Página 1 de 1');
});

test('the replay stays in the dialog, exposes steps by keyboard and restores opener focus', async ({ page }) => {
  await ready(page);
  await enter(page, 4);
  await page.getByRole('button', { name: 'Paridade', exact: true }).click();
  await enter(page, 7);
  const opener = page.getByRole('button', { name: 'Reproduzir: Clássico, Vitória' });
  await opener.click();
  const modal = page.getByRole('dialog', { name: 'Reprodução da rodada' });
  await expect(modal.getByRole('button', { name: 'Fechar' })).toBeFocused();
  await expect(page.locator('#replay-position')).toHaveText('Etapa 0 de 3');
  await expect(page.locator('#replay-signal')).not.toContainText('Segredo:');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#replay-signal')).toContainText('4: o segredo é maior.');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#replay-signal')).toContainText('Dica: número ímpar.');
  await expect(page.locator('#replay-signal')).toContainText('Candidatos: 5, 7, 9.');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#replay-signal')).toContainText('Segredo: 7.');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#replay-position')).toHaveText('Etapa 2 de 3');
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(opener).toBeFocused();
});

test('local JSON export round-trips, duplicate imports do not multiply results, and erase needs consent', async ({ page }) => {
  await ready(page);
  await enter(page, 7);
  await openTransfer(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar histórico JSON' }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('numero-secreto-2028-01-19.json');
  const contents = await readFile(await download.path(), 'utf8');
  expect(JSON.parse(contents).rounds).toHaveLength(1);
  await upload(page, contents);
  await expect(rows(page)).toHaveCount(1);
  await expect(transferStatus(page)).toContainText('1 rodadas guardadas');
  const erase = page.getByRole('button', { name: 'Apagar histórico' });
  const prompt = page.getByRole('dialog', { name: 'Apagar o histórico?' });
  await erase.click();
  await prompt.getByRole('button', { name: 'Cancelar' }).click();
  await expect(rows(page)).toHaveCount(1);
  await erase.click();
  await prompt.getByRole('button', { name: 'Confirmar' }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#guess')).toBeDisabled();
  await upload(page, contents);
  await expect(rows(page)).toHaveCount(1);
});

test('an invalid or oversized import keeps previously saved records and the active round', async ({ page }) => {
  await ready(page);
  await enter(page, 7);
  await page.getByRole('button', { name: 'Novo jogo livre' }).click();
  await enter(page, 2);
  await openTransfer(page);
  for (const body of ['{not json', ' '.repeat(180001)]) {
    await upload(page, body);
    await expect(transferStatus(page)).toContainText('Nada foi alterado');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('#budget')).toHaveText('1 de 4 palpites');
  }
  await upload(page, backup(sampleRecords(instant, 2)));
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('#budget')).toHaveText('1 de 4 palpites');
});

test('the replay explains balance without changing history, and copies only spoiler-free daily markers', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await ready(page);
  await choose(page, 'orbit', 'daily');
  const secret = dailySecret(today, 'orbit');
  const first = secret === 40 ? 1 : 40;
  await enter(page, first);
  await page.getByRole('button', { name: 'Paridade', exact: true }).click();
  await enter(page, secret);
  await page.getByRole('button', { name: 'Reproduzir: Órbita, Vitória' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#replay-analysis')).toContainText('19 candidato(s) a mais');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#replay-analysis')).toBeHidden();
  await page.getByText('Compartilhar resultado sem revelar o segredo', { exact: true }).click();
  const card = page.getByRole('textbox', { name: 'Cartão do desafio diário' });
  await expect(card).toHaveValue(/Vitória · 2\/6 palpites\n× D ✓/);
  await card.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#replay-position')).toHaveText('Etapa 2 de 3');
  await page.getByRole('button', { name: 'Copiar cartão' }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await card.inputValue());
  expect(copied).not.toContain('Segredo:');
});

test('the efficiency table and CSV export follow the same history filters', async ({ page }) => {
  await ready(page);
  await enter(page, 7);
  await choose(page, 'orbit');
  await enter(page, 20);
  await enter(page, 27);
  await page.getByText('Eficiência por dificuldade', { exact: true }).click();
  const table = page.getByRole('table', { name: 'Comparação dentro do recorte' });
  const orbit = table.getByRole('row').filter({ hasText: 'Órbita' });
  await expect(orbit.getByRole('cell')).toHaveText(['1', '1 (100%)', '1 de 2', '0', '0']);
  await page.locator('#filters').getByLabel('Dificuldade').selectOption('orbit');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(table.getByRole('row').filter({ hasText: 'Clássico' }).getByRole('cell').first()).toHaveText('0');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar recorte CSV' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('recorte-2028-01-19.csv');
  const contents = await readFile(await file.path(), 'utf8');
  expect(contents).toContain('";"Órbita";"Vitória";"2";"0";"1";"0"');
  expect(contents).not.toContain('Clássico');
  expect(contents).not.toContain('Segredo');
});
