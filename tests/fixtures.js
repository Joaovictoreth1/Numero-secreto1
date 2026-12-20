import { expect } from '@playwright/test';
import { makeRecord } from '../game/records.js';
import { applyGuess, newRound } from '../game/rules.js';

export const root = '/Numero-secreto1/';
export const guide = root + 'guia.html';
export const today = '2028-01-19';
export const instant = new Date(today + 'T22:00:00Z');
export const field = (page) => page.getByRole('textbox', { name: 'Seu palpite', exact: true });
export const note = (page) => page.locator('#announcement');
export const turns = (page) => page.locator('#turn-log li');

export async function enter(page, value) {
  await field(page).fill(String(value));
  await field(page).press('Enter');
}

export async function ready(page, { storage = true, roll = 0.65, path = root } = {}) {
  await page.clock.setFixedTime(instant);
  await page.addInitScript(({ storageAvailable, result }) => {
    Math.random = () => result;
    if (!storageAvailable) Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('No storage', 'SecurityError'); },
    });
  }, { storageAvailable: storage, result: roll });
  await page.goto(path);
  await expect(page.locator('#interactive')).toBeVisible();
}

export async function choose(page, level, mode = 'free') {
  const settings = page.locator('#settings');
  await settings.getByLabel('Dificuldade', { exact: true }).selectOption(level);
  await settings.getByLabel('Modo', { exact: true }).selectOption(mode);
  await settings.getByRole('button', { name: 'Iniciar rodada' }).click();
}

export function sampleRecords(instant, count) {
  const game = [2, 7].reduce((round, value) => applyGuess(round, value).round, newRound('classic', 7));
  return Array.from({ length: count }, (_, index) =>
    makeRecord('test-' + index, instant.getTime() - index * 86_400_000, game));
}
