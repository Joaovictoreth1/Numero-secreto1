import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyGuess, applyHint, dailySecret, newRound } from '../game/rules.js';
import { dailyCard, journalCsv, measureRound, summarizeLevels } from '../game/telemetry.js';

function setup() {
  const fixed = newRound('classic', 7);
  const first = applyGuess(fixed, 2).round;
  const clue = applyHint(first, 'parity').round;
  const second = applyGuess(clue, 5).round;
  return applyGuess(second, 7).round;
}

test('round telemetry measures the choices at the exact step, including gaps caused by hints', () => {
  const summary = measureRound(setup());
  assert.deepEqual(summary, {
    guesses: [
      { step: 1, value: 2, before: 10, after: 8, lower: 1, higher: 8, removed: 2, balanced: false, excess: 3 },
      { step: 3, value: 5, before: 4, after: 2, lower: 1, higher: 2, removed: 2, balanced: true, excess: 0 },
      { step: 4, value: 7, before: 2, after: 1, lower: 0, higher: 1, removed: 1, balanced: true, excess: 0 },
    ],
    balanced: 2,
    hintReduction: 4,
    guessReduction: 5,
  });
});

test('balanced guesses include either median in an even sized interval, not only a preferred tie break', () => {
  const base = newRound('classic', 9);
  for (const guess of [5, 6]) {
    const report = measureRound(applyGuess(base, guess).round);
    assert.equal(report.balanced, 1);
    assert.equal(report.guesses[0].excess, 0);
  }
  const report = measureRound(applyGuess(base, 1).round);
  assert.equal(report.balanced, 0);
  assert.equal(report.guesses[0].excess, 4);
});

test('the level report keeps empty levels and independently classifies an actual loss', () => {
  const won = setup();
  let lost = newRound('orbit', 40);
  for (let guess = 1; guess <= 6; guess++) lost = applyGuess(lost, guess).round;
  assert.deepEqual(summarizeLevels([{ round: won }, { round: lost }]), [
    { id: 'classic', name: 'Clássico', played: 1, won: 1, guesses: 3, balanced: 2, hints: 1, cutByHints: 4 },
    { id: 'orbit', name: 'Órbita', played: 1, won: 0, guesses: 6, balanced: 0, hints: 0, cutByHints: 0 },
    { id: 'eclipse', name: 'Eclipse', played: 0, won: 0, guesses: 0, balanced: 0, hints: 0, cutByHints: 0 },
  ]);
});

test('daily summary is spoiler-free and never offered for unplayed or ordinary rounds', () => {
  const day = '2028-01-19';
  const secret = dailySecret(day, 'eclipse');
  const base = newRound('eclipse', secret, day);
  const hinted = applyHint(base, 'parity').round;
  const won = applyGuess(hinted, secret).round;
  const card = dailyCard(won);
  assert.deepEqual(card.split('\n'), [
    'Número Secreto · Eclipse · 2028-01-19 UTC',
    'Vitória · 1/7 palpites',
    'D ✓',
    '× erro · ✓ acerto · D dica',
  ]);
  assert.equal(dailyCard(base), null);
  assert.equal(dailyCard(setup()), null);
});

test('the CSV is stable, filtered by its input set, and omits actual actions and secrets', () => {
  const result = journalCsv([{ ended: Date.parse('2028-01-01T05:00:00Z'), round: setup() }]);
  assert.deepEqual(result.split('\r\n'), [
    '"Fim UTC";"Modo";"Dia UTC do desafio";"Dificuldade";"Resultado";"Palpites";"Pistas";"Palpites equilibrados";"Descartados por pistas"',
    '"2028-01-01T05:00:00.000Z";"Livre";"";"Clássico";"Vitória";"3";"1";"2";"4"',
    '',
  ]);
  assert.equal(journalCsv([]).split('\r\n').length, 2);
});
