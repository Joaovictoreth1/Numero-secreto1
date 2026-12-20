import { expect, test } from '@playwright/test';
import { guide, ready, root } from './fixtures.js';

const prediction = (page) => page.getByRole('textbox', { name: 'Candidatos restantes' });
const drillStatus = (page) => page.locator('#drill-feedback');
const evidenceRows = (page) => page.locator('#evidence-list li');
const stepStatus = (page) => page.locator('#worksheet-status');

async function add(page, kind, value) {
  await page.getByLabel('Sinal', { exact: true }).selectOption(kind);
  if (value !== undefined) await page.getByLabel('Número de referência').fill(value);
  await page.getByRole('button', { name: 'Adicionar sinal' }).click();
}

test('the strategy laboratory simulates the selected policy without changing the live round', async ({ page }) => {
  await ready(page, { path: root + '#laboratorio' });
  const budget = page.locator('#budget');
  await expect(budget).toHaveText('0 de 4 palpites');
  await page.getByLabel('Dificuldade da simulação').selectOption('eclipse');
  const table = page.locator('#strategies');
  await expect(table).toContainText('100/100 vitórias');
  await expect(table).toContainText('7/100 vitórias');
  await page.getByLabel('Segredo de exemplo').fill('100');
  await page.getByLabel('Estratégia', { exact: true }).selectOption('first');
  await page.getByRole('button', { name: 'Simular rodada' }).click();
  await expect(page.locator('#simulation-result')).toHaveText('Derrota com 7 palpite(s).');
  await expect(page.locator('#simulation-steps li')).toHaveCount(7);
  await page.getByLabel('Estratégia', { exact: true }).selectOption('middle');
  await page.getByRole('button', { name: 'Simular rodada' }).click();
  await expect(page.locator('#simulation-result')).toHaveText('Vitória com 7 palpite(s).');
  await expect(page.locator('#simulation-steps li').last()).toContainText('100: acertou!');
  await expect(budget).toHaveText('0 de 4 palpites');
  await expect(page.locator('#record-list li')).toHaveCount(0);
});

test('the lab handles bad input and clears obsolete simulation when its level changes', async ({ page }) => {
  await ready(page, { path: root + '#laboratorio' });
  const secret = page.getByLabel('Segredo de exemplo');
  await secret.fill('1.9');
  await page.getByRole('button', { name: 'Simular rodada' }).click();
  await expect(secret).toBeFocused();
  await expect(secret).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#simulation-result')).toContainText('1 a 10');
  await secret.fill('5');
  await secret.press('Enter');
  await expect(page.locator('#simulation-steps li')).toHaveCount(1);
  await page.getByLabel('Dificuldade da simulação').selectOption('orbit');
  await expect(page.locator('#simulation-steps li')).toHaveCount(0);
  await expect(page.locator('#simulation-result')).toContainText('Simule de novo');
  await expect(secret).not.toHaveAttribute('aria-invalid', 'true');
});

test('the training desk validates sets, offers corrections and resets across scenarios', async ({ page }) => {
  await page.goto(guide + '#treino');
  await expect(page.locator('#drill-clues li')).toHaveText(['Maior que 3', 'Menor que 9', 'Par']);
  await prediction(page).fill('3, 4 6');
  await prediction(page).press('Enter');
  await expect(drillStatus(page)).toContainText('faltam 1; descartados: 3');
  await prediction(page).fill('6, 4; 8');
  await prediction(page).press('Enter');
  await expect(drillStatus(page)).toHaveText('Lista correta: 4, 6, 8.');
  await page.getByLabel('Cenário', { exact: true }).selectOption('inclusive-edge');
  await expect(prediction(page)).toHaveValue('');
  await expect(drillStatus(page)).toBeEmpty();
  await page.getByText('Receber uma orientação', { exact: true }).click();
  await expect(page.locator('#drill-hint')).toContainText('o 21 continue');
  await page.getByRole('button', { name: 'Mostrar solução' }).click();
  await expect(drillStatus(page)).toHaveText('Solução: 19, 21.');
});

test('the worksheet explains contradictory boundaries and supports undo without losing focus', async ({ page }) => {
  await page.goto(guide + '#caderno');
  await add(page, 'above', '8');
  await expect(evidenceRows(page).first()).toContainText('8 removidos · 2 restantes');
  await add(page, 'below', '4');
  await expect(page.getByRole('heading', { name: 'Pistas incompatíveis' })).toBeVisible();
  await expect(page.locator('#conflict-recovery')).toContainText('1 (3), 2 (2)');
  await expect(page.locator('#worksheet-summary')).toHaveText('Sem candidatos.');
  await expect(page.locator('#decision-tool')).toBeHidden();
  await page.getByRole('button', { name: /^Remover sinal 2:/ }).click();
  await expect(page.getByRole('button', { name: /^Remover sinal 1:/ })).toBeFocused();
  await expect(page.locator('#worksheet-remaining')).toHaveText('9, 10');
  await page.getByRole('button', { name: 'Restaurar última edição' }).click();
  await expect(stepStatus(page)).toHaveText('Edição desfeita.');
  await expect(page.getByRole('heading', { name: 'Pistas incompatíveis' })).toBeVisible();
});

test('a new worksheet range can be undone and ignored numbers cannot become evidence', async ({ page }) => {
  await page.goto(guide + '#caderno');
  await add(page, 'above', '11');
  await expect(stepStatus(page)).toContainText('1 a 10');
  await expect(page.getByLabel('Número de referência')).toBeFocused();
  await expect(evidenceRows(page)).toHaveCount(0);

  await add(page, 'even');
  await expect(page.getByLabel('Número de referência')).toBeHidden();
  await expect(page.locator('#worksheet-remaining')).toHaveText('2, 4, 6, 8, 10');
  await page.getByLabel('Alcance do caderno').selectOption('orbit');
  await expect(page.locator('#worksheet-map .viable')).toHaveCount(40);
  await page.getByRole('button', { name: 'Restaurar última edição' }).click();
  await expect(page.getByLabel('Alcance do caderno')).toHaveValue('classic');
  await expect(page.locator('#worksheet-map .viable')).toHaveCount(5);
  await page.getByRole('button', { name: 'Limpar caderno' }).click();
  await expect(evidenceRows(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Restaurar última edição' })).toBeFocused();
});

test('the decision coach illustrates possible outcomes if a clue costs no guess', async ({ page }) => {
  await page.goto(guide + '#caderno');
  await page.getByText('Explore as consequências da próxima ação', { exact: true }).click();
  await page.getByLabel('Palpites restantes', { exact: true }).selectOption('1');
  await expect(page.locator('#decision-explanation')).toContainText('1 de 10');
  await page.getByLabel('Considerar uma pista').check();
  const action = page.getByLabel('Ação inicial');
  await action.selectOption({ label: 'Pedir paridade · 2 cobertos' });
  await expect(page.locator('#decision-explanation')).toContainText('2 de 10');
  await expect(page.locator('#decision-outcomes li')).toHaveText([
    'Número par: 1 de 5 cobertos.',
    'Número ímpar: 1 de 5 cobertos.',
  ]);
  await page.getByLabel('Desfecho para inspecionar').selectOption({ label: 'Número ímpar' });
  await expect(page.locator('#decision-map .viable')).toHaveText(['1', '3', '5', '7', '9']);
  await expect(page.locator('#decision-candidates')).toContainText('Candidatos: 1, 3, 5, 7, 9.');
});

test('guide tabs retain checks completed in either tab', async ({ page, context }) => {
  const other = await context.newPage();
  const first = (tab) => tab.getByRole('row').filter({ hasText: 'Alcance clássico e paridade' });
  const second = (tab) => tab.getByRole('row').filter({ hasText: 'Uma fronteira inclusiva' });
  await page.goto(guide + '#treino');
  await other.goto(guide + '#treino');
  await expect(second(other)).toContainText('Não iniciado');
  await prediction(page).fill('4, 6, 8');
  await prediction(page).press('Enter');
  await expect(first(page)).toContainText('Concluído sem ajuda');
  await other.getByLabel('Cenário', { exact: true }).selectOption('inclusive-edge');
  await prediction(other).fill('19, 21');
  await prediction(other).press('Enter');
  await expect(second(other)).toContainText('Concluído sem ajuda');
  await page.reload();
  await expect(first(page)).toContainText('Concluído sem ajuda');
  await expect(second(page)).toContainText('Concluído sem ajuda');
});

test('training records correct independent and assisted sessions separately across reloads', async ({ page }) => {
  await page.goto(guide + '#treino');
  const training = page.locator('#training-progress');
  const first = training.getByRole('row').filter({ hasText: 'Alcance clássico e paridade' });
  const second = training.getByRole('row').filter({ hasText: 'Uma fronteira inclusiva' });
  const select = page.getByLabel('Cenário', { exact: true });
  await prediction(page).fill('4, 6');
  await prediction(page).press('Enter');
  await expect(first).toContainText('Em prática');
  await page.getByRole('button', { name: 'Mostrar solução' }).click();
  await select.selectOption('inclusive-edge');
  await select.selectOption('even-window');
  await prediction(page).fill('4, 6, 8');
  await prediction(page).press('Enter');
  await expect(first).toContainText('Concluído com ajuda');
  await page.getByRole('button', { name: 'Próximo sem solução independente' }).click();
  await expect(select).toBeFocused();
  await expect(select).toHaveValue('inclusive-edge');
  await prediction(page).fill('19, 21');
  await prediction(page).press('Enter');
  await expect(second).toContainText('Concluído sem ajuda');
  await page.reload();
  await expect(first).toContainText('Concluído com ajuda');
  await expect(second).toContainText('Concluído sem ajuda');
  await page.getByRole('button', { name: 'Apagar progresso de treino' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Apagar progresso de treino?' });
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  await expect(second).toContainText('Concluído sem ajuda');
  await page.getByRole('button', { name: 'Apagar progresso de treino' }).click();
  await confirmation.getByRole('button', { name: 'Confirmar' }).click();
  await expect(select).toBeFocused();
  await expect(first).toContainText('Não iniciado');
  await expect(second).toContainText('Não iniciado');
});

test('loading a training scenario into the worksheet can be undone to restore existing evidence', async ({ page }) => {
  await page.goto(guide + '#caderno');
  await add(page, 'odd');
  const chooseDrill = page.getByLabel('Cenário', { exact: true });
  await chooseDrill.selectOption('inclusive-edge');
  await page.getByRole('button', { name: 'Analisar cenário no caderno' }).click();
  await expect(page.getByRole('heading', { name: 'Caderno de evidências' })).toBeFocused();
  await expect(stepStatus(page)).toContainText('Cenário carregado');
  await expect(page.getByLabel('Alcance do caderno')).toHaveValue('orbit');
  await expect(evidenceRows(page)).toHaveCount(3);
  await expect(page.locator('#worksheet-remaining')).toHaveText('19, 21');
  await page.getByRole('button', { name: 'Restaurar última edição' }).click();
  await expect(page.getByLabel('Alcance do caderno')).toHaveValue('classic');
  await expect(evidenceRows(page)).toHaveCount(1);
  await expect(page.locator('#worksheet-remaining')).toHaveText('1, 3, 5, 7, 9');
});
