import { expect, test } from '@playwright/test';
import { dailySecret } from '../game/rules.js';
import { choose, enter, field, note, ready, today, turns } from './fixtures.js';

test('classical defaults match the announced interval and accept the correct boundary', async ({ page }) => {
  await ready(page, { roll: 0.99 });
  await expect(page.locator('#range')).toContainText('1 a 10');
  await expect(page.locator('#budget')).toHaveText('0 de 4 palpites');
  await expect(page.locator('#candidate-summary')).toHaveText('10 candidatos, de 1 a 10.');
  await enter(page, 10);
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
  await expect(note(page)).toHaveAttribute('role', 'status');
  await expect(note(page)).toHaveAttribute('aria-atomic', 'true');
  await expect(page.getByRole('button', { name: 'Novo jogo livre' })).toBeFocused();
  await expect(field(page)).toBeDisabled();
});

test('changing difficulty controls input ranges, limits and candidate counts together', async ({ page }) => {
  await ready(page, { roll: 0.99 });
  await choose(page, 'orbit');
  await expect(field(page)).toBeFocused();
  await expect(page.locator('#range')).toContainText('1 a 40');
  await expect(page.locator('#budget')).toHaveText('0 de 6 palpites');
  await expect(page.locator('#candidate-map .viable')).toHaveCount(40);
  await choose(page, 'eclipse');
  await expect(page.locator('#range')).toContainText('1 a 100');
  await expect(page.locator('#budget')).toHaveText('0 de 7 palpites');
  await expect(page.locator('#candidate-map .viable')).toHaveCount(100);
  await enter(page, 100);
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
});

test('invalid, repeated and impossible guesses leave the same budget and do not enter the log', async ({ page }) => {
  await ready(page);
  await enter(page, '2.5');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(note(page)).toContainText('número inteiro');
  await expect(page.locator('#budget')).toHaveText('0 de 4 palpites');
  await enter(page, 4);
  await expect(note(page)).toContainText('o segredo é maior');
  await expect(field(page)).not.toHaveAttribute('aria-invalid', 'true');
  await enter(page, 9);
  await expect(note(page)).toContainText('o segredo é menor');
  await enter(page, 4);
  await expect(note(page)).toHaveText('Esse número já foi tentado.');
  await enter(page, 2);
  await expect(note(page)).toContainText('já foi descartado');
  await expect(page.locator('#budget')).toHaveText('2 de 4 palpites');
  await expect(turns(page)).toHaveCount(2);
});

test('arrows traverse only viable numbers and Enter submits the focused field', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Paridade', exact: true }).click();
  await expect(note(page)).toContainText('Dica: número ímpar.');
  await expect(page.locator('#candidate-map .viable')).toHaveText(['1', '3', '5', '7', '9']);
  await field(page).focus();
  await field(page).press('ArrowUp');
  await expect(field(page)).toHaveValue('1');
  await field(page).press('ArrowUp');
  await field(page).press('ArrowUp');
  await expect(field(page)).toHaveValue('5');
  await field(page).press('ArrowDown');
  await expect(field(page)).toHaveValue('3');
  await field(page).press('Enter');
  await expect(note(page)).toContainText('o segredo é maior');
  await expect(page.locator('#candidate-map .viable')).toHaveText(['5', '7', '9']);
  await expect(field(page)).toBeFocused();
});

test('hints have independent budgets, same-round deduplication and useful readable candidates', async ({ page }) => {
  await ready(page);
  await choose(page, 'orbit');
  const parity = page.getByRole('button', { name: 'Paridade', exact: true });
  const midpoint = page.getByRole('button', { name: 'Metade do intervalo', exact: true });
  await parity.click();
  await expect(page.getByRole('button', { name: 'Paridade · usada' })).toHaveAttribute('aria-disabled', 'true');
  await midpoint.click();
  await expect(note(page)).toContainText('Dica: número acima de 19.');
  await expect(page.locator('#hint-budget')).toHaveText('0 de 2 pistas disponíveis.');
  await expect(page.locator('#budget')).toHaveText('0 de 6 palpites');
  await expect(turns(page)).toHaveCount(2);
  await page.getByText('Lista completa de candidatos', { exact: true }).click();
  await expect(page.locator('#candidate-list')).toHaveText('21, 23, 25, 27, 29, 31, 33, 35, 37, 39');
});

test('a lost game can restart, but its terminal row remains in the history', async ({ page }) => {
  await ready(page);
  for (const value of [1, 2, 3, 4]) await enter(page, value);
  await expect(note(page)).toContainText('O número era 7.');
  await expect(field(page)).toBeDisabled();
  await expect(page.locator('#record-list li')).toHaveCount(1);
  await expect(page.locator('#record-list')).toContainText('Derrota');
  await page.getByRole('button', { name: 'Novo jogo livre' }).click();
  await expect(field(page)).toBeFocused();
  await expect(page.locator('#budget')).toHaveText('0 de 4 palpites');
  await expect(turns(page)).toHaveCount(0);
  await expect(page.locator('#record-list li')).toHaveCount(1);
});

test('cancelling a configuration change retains attempts, confirming restarts with the new range', async ({ page }) => {
  await ready(page);
  await enter(page, 1);
  await choose(page, 'eclipse');
  const modal = page.getByRole('dialog', { name: 'Trocar de rodada?' });
  await expect(modal.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#range')).toContainText('1 a 10');
  await expect(turns(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Iniciar rodada' }).click();
  await modal.getByRole('button', { name: 'Confirmar' }).click();
  await expect(field(page)).toBeFocused();
  await expect(page.locator('#range')).toContainText('1 a 100');
  await expect(turns(page)).toHaveCount(0);
  await expect(page.locator('#record-list li')).toHaveCount(0);
});

test('the daily round resumes after changing modes and a completed puzzle is not played twice', async ({ page }) => {
  await ready(page);
  const secret = dailySecret(today, 'classic');
  await choose(page, 'classic', 'daily');
  await expect(page.locator('#round-label')).toContainText(today);
  await page.getByRole('button', { name: 'Paridade', exact: true }).click();
  await choose(page, 'orbit');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.locator('#round-label')).toHaveText('Órbita / Livre');
  await page.reload();
  await expect(page.locator('#round-label')).toHaveText('Órbita / Livre');
  await choose(page, 'classic', 'daily');
  await expect(note(page)).toContainText('retomado');
  await expect(turns(page)).toHaveCount(1);
  await enter(page, secret);
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
  await choose(page, 'classic', 'daily');
  await expect(note(page)).toContainText('já registrado');
  await expect(field(page)).toBeDisabled();
  await expect(page.locator('#record-list li')).toHaveCount(1);
  await expect(page.locator('#calendar li').last()).toContainText('1 vit. / 1 jog.');
});

test('active round and logs are available after a normal reload', async ({ page }) => {
  await ready(page);
  await enter(page, 4);
  await expect(turns(page)).toHaveCount(1);
  await page.reload();
  await expect(note(page)).toContainText('Rodada retomada.');
  await expect(turns(page)).toHaveCount(1);
  await enter(page, 7);
  await expect(note(page)).toHaveText('Acertou em 2 palpites!');
  await page.reload();
  await expect(field(page)).toBeDisabled();
  await expect(page.locator('#record-list li')).toHaveCount(1);
});

test('two tabs lock the same daily challenge on the first recorded result', async ({ page, context }) => {
  const other = await context.newPage();
  const stale = await context.newPage();
  await stale.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation()));
  await ready(page);
  await ready(other);
  await ready(stale);
  await choose(page, 'classic', 'daily');
  await choose(other, 'classic', 'daily');
  await choose(stale, 'classic', 'daily');
  await expect(field(other)).toBeEnabled();
  await enter(page, dailySecret(today, 'classic'));
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
  await expect(field(other)).toBeDisabled();
  await expect(note(other)).toContainText('Acertou em 1 palpite!');
  await expect(other.locator('#record-list li')).toHaveCount(1);
  await expect(other.locator('#record-list li')).toContainText('1 palpite(s)');
  await expect(field(stale)).toBeEnabled();
  await enter(stale, dailySecret(today, 'classic') === 1 ? 2 : 1);
  await expect(field(stale)).toBeDisabled();
  await expect(note(stale)).toContainText('Acertou em 1 palpite!');
  await other.reload();
  await expect(field(other)).toBeDisabled();
  await expect(other.locator('#record-list li')).toContainText('1 palpite(s)');
});

test('saving a free round in another tab does not erase the daily draft', async ({ page, context }) => {
  const other = await context.newPage();
  await ready(page);
  await ready(other);
  await choose(page, 'classic', 'daily');
  await page.getByRole('button', { name: 'Paridade', exact: true }).click();
  await expect(turns(page)).toHaveCount(1);
  await choose(other, 'orbit');
  await expect(other.locator('#round-label')).toHaveText('Órbita / Livre');
  await page.reload();
  await choose(page, 'classic', 'daily');
  await expect(turns(page)).toHaveCount(1);
  await expect(turns(page).first()).toContainText('Dica:');
});

test('blocked storage gives a clear notice while the active tab still plays and tracks results', async ({ page }) => {
  await ready(page, { storage: false });
  await expect(page.locator('#storage-status')).toContainText('só nesta aba');
  await enter(page, 7);
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
  await expect(page.locator('#record-list li')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#record-list li')).toHaveCount(0);
});

test('a free draw does not immediately repeat its previous secret after reload', async ({ page }) => {
  await ready(page);
  await enter(page, 7);
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
  await page.reload();
  await page.getByRole('button', { name: 'Novo jogo livre' }).click();
  await enter(page, 7);
  await expect(note(page)).not.toContainText('Acertou');
  await expect(page.locator('#budget')).toHaveText('1 de 4 palpites');
  await expect(page.locator('#record-list li')).toHaveCount(1);
});

test('out-of-range input is not truncated into an accepted boundary guess', async ({ page }) => {
  await ready(page, { roll: 0.99 });
  await choose(page, 'eclipse');
  await enter(page, '1000');
  await expect(field(page)).toHaveValue('1000');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(note(page)).toContainText('no intervalo da dificuldade');
  await expect(page.locator('#budget')).toHaveText('0 de 7 palpites');
  await expect(turns(page)).toHaveCount(0);
  await enter(page, '100');
  await expect(note(page)).toHaveText('Acertou em 1 palpite!');
});
