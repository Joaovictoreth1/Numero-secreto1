import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyGuess, applyHint, dailySecret, hintAvailability, levels, newRound, nextCandidate,
  parseGuess, restoreRound, utcDay, validDay,
} from '../game/rules.js';
import { describeAction, describeCandidates, replay } from '../game/replay.js';

test('difficulty ranges and budgets are genuine and distinct', () => {
  assert.deepEqual(Object.keys(levels), ['classic', 'orbit', 'eclipse']);
  assert.deepEqual(Object.values(levels).map(({ max }) => max), [10, 40, 100]);
  assert.deepEqual(Object.values(levels).map(({ limit }) => limit), [4, 6, 7]);
  assert.deepEqual(Object.values(levels).map(({ hints }) => hints), [1, 2, 2]);
  assert.throws(() => newRound('constructor', 1), RangeError);
  assert.throws(() => newRound('classic', 0), RangeError);
  assert.throws(() => newRound('classic', 11), RangeError);
});

test('manual input rejects all but whole decimal integers in the active range', () => {
  for (const invalid of ['', ' ', '-', '+2', '1e1', '2.0', '3,5', '0xA', '１', 'Infinity', null, 3, '-2', '0', '41']) {
    assert.equal(parseGuess(invalid, 40), null, String(invalid));
  }
  assert.equal(parseGuess(' 030 ', 40), 30);
  assert.equal(parseGuess('40', 40), 40);
  assert.equal(parseGuess('100', 100), 100);
  assert.equal(parseGuess('40', 10), null);
});

test('strict boundaries never discard the true secret or accept already eliminated guesses', () => {
  const first = newRound('orbit', 23);
  const higher = applyGuess(first, 9);
  assert.deepEqual(higher.action, { kind: 'guess', value: 9, result: 'higher' });
  assert.equal(higher.round.candidates[0], 10);
  assert.equal(higher.round.candidates.at(-1), 40);
  const lower = applyGuess(higher.round, 28);
  assert.equal(lower.action.result, 'lower');
  assert.deepEqual(lower.round.candidates, Array.from({ length: 18 }, (_, index) => index + 10));
  assert.equal(lower.round.attempts, 2);
  for (const [value, expected] of [[28, 'repeated'], [3, 'excluded'], [40, 'excluded'], [0, 'range'], [2.5, 'range']]) {
    assert.deepEqual(applyGuess(lower.round, value), { round: lower.round, error: expected });
  }
  assert.equal(first.attempts, 0);
  assert.deepEqual(first.actions, []);
  assert.equal(first.candidates.length, 40);
});

test('the last permitted guess can win, and a loss reveals a secret only via final state', () => {
  let win = newRound('classic', 4);
  let loss = newRound('classic', 10);
  for (const number of [1, 2, 3]) {
    win = applyGuess(win, number).round;
    loss = applyGuess(loss, number).round;
  }
  assert.equal(win.outcome, 'playing');
  assert.equal(loss.outcome, 'playing');
  win = applyGuess(win, 4).round;
  loss = applyGuess(loss, 4).round;
  assert.equal(win.outcome, 'won');
  assert.equal(loss.outcome, 'lost');
  assert.equal(win.attempts, 4);
  assert.equal(loss.attempts, 4);
  assert.deepEqual(win.candidates, [4]);
  assert.deepEqual(loss.candidates, [5, 6, 7, 8, 9, 10]);
  assert.deepEqual(applyGuess(loss, 10), { round: loss, error: 'finished' });
  assert.deepEqual(applyHint(win, 'parity'), { round: win, error: 'finished' });
});

test('parity removes alternating candidates and uses one hint without spending a guess', () => {
  for (const [secret, parity, expected] of [
    [13, 1, [11, 13, 15, 17]],
    [14, 0, [12, 14, 16, 18]],
  ]) {
    let round = newRound('orbit', secret);
    round = applyGuess(round, 10).round;
    round = applyGuess(round, 19).round;
    const hint = applyHint(round, 'parity');
    assert.deepEqual(hint.action, { kind: 'parity', value: parity });
    assert.deepEqual(hint.round.candidates, expected);
    assert.deepEqual(hint.round.used, ['parity']);
    assert.equal(hint.round.attempts, 2);
    assert.equal(hintAvailability(hint.round, 'parity'), 'used');
  }
});

test('the midpoint follows current candidates and keeps its inclusive lower edge', () => {
  let round = newRound('orbit', 13);
  round = applyGuess(round, 9).round;
  round = applyGuess(round, 18).round;
  round = applyHint(round, 'parity').round;
  const split = applyHint(round, 'split');
  assert.deepEqual(split.action, { kind: 'split', pivot: 13, value: 'lower' });
  assert.deepEqual(split.round.candidates, [11, 13]);
  assert.equal(split.round.attempts, 2);
  assert.equal(round.candidates.length, 4);
});

test('budget, unknown clues, and redundant clues cannot change round data', () => {
  const base = newRound('classic', 7);
  assert.deepEqual(applyHint(base, 'toString'), { round: base, error: 'unknown' });
  const withHint = applyHint(base, 'parity').round;
  assert.equal(hintAvailability(withHint, 'split'), 'budget');
  const singleton = applyGuess(applyGuess(base, 6).round, 8).round;
  assert.deepEqual(singleton.candidates, [7]);
  assert.deepEqual(applyHint(singleton, 'parity'), { round: singleton, error: 'redundant' });
  assert.deepEqual(applyHint(singleton, 'split'), { round: singleton, error: 'redundant' });
  assert.equal(applyGuess(singleton, 7).round.outcome, 'won');
});

test('guess and hint invariants hold for every supported secret and both hint orders', () => {
  for (const [id, { max, limit }] of Object.entries(levels)) {
    for (let secret = 1; secret <= max; secret++) {
      for (const order of [['parity', 'split'], ['split', 'parity']]) {
        let round = newRound(id, secret);
        for (const kind of order) {
          const result = applyHint(round, kind);
          if (result.error) continue;
          assert.ok(result.round.candidates.includes(secret));
          assert.ok(result.round.candidates.length < round.candidates.length);
          assert.equal(result.round.attempts, round.attempts);
          round = result.round;
        }
        while (round.outcome === 'playing') {
          const guess = round.candidates[(round.candidates.length - 1) >> 1];
          const result = applyGuess(round, guess);
          assert.ok(result.round.candidates.includes(secret));
          assert.equal(result.round.attempts, round.attempts + 1);
          round = result.round;
        }
        assert.equal(round.outcome, 'won');
        assert.ok(round.attempts <= limit);
        assert.deepEqual(restoreRound(round), round);
      }
    }
  }
});

test('UTC date switches at midnight regardless of the local offset and validates leap days', () => {
  assert.equal(utcDay(Date.parse('2028-02-28T23:59:59Z')), '2028-02-28');
  assert.equal(utcDay(Date.parse('2028-02-29T00:00:00Z')), '2028-02-29');
  assert.equal(utcDay(Date.parse('2028-02-28T22:30:00-03:00')), '2028-02-29');
  assert.equal(validDay('2028-02-29'), true);
  for (const invalid of ['2027-02-29', '2028-02-30', '2028-13-01', '2028-2-1', '2028-02-01Z', null]) {
    assert.equal(validDay(invalid), false);
  }
});

test('daily puzzles are deterministic per day and level, not constant over a sample of days', () => {
  for (const [id, { max }] of Object.entries(levels)) {
    const numbers = new Set();
    for (let day = 1; day <= 25; day++) {
      const key = '2028-01-' + String(day).padStart(2, '0');
      const result = dailySecret(key, id);
      assert.equal(dailySecret(key, id), result);
      assert.ok(result >= 1 && result <= max);
      assert.equal(newRound(id, result, key).day, key);
      numbers.add(result);
    }
    assert.ok(numbers.size > 1);
  }
  assert.throws(() => dailySecret('2028-06-31', 'classic'), RangeError);
  const day = '2028-01-03';
  const secret = dailySecret(day, 'classic');
  assert.throws(() => newRound('classic', secret % 10 + 1, day), RangeError);
});

test('round restoration derives outcome, attempts and candidate list from actions', () => {
  const record = {
    level: 'classic',
    secret: 5,
    day: null,
    actions: [
      { kind: 'guess', value: 3, result: 'lower' },
      { kind: 'parity', value: 0 },
      { kind: 'guess', value: 5 },
    ],
    attempts: 999,
    outcome: 'lost',
    candidates: [1],
  };
  const result = restoreRound(record);
  assert.equal(result.outcome, 'won');
  assert.equal(result.attempts, 2);
  assert.deepEqual(result.used, ['parity']);
  assert.deepEqual(result.candidates, [5]);
  assert.equal(result.actions[0].result, 'higher');
  assert.equal(result.actions[1].value, 1);
});

test('round restoration rejects impossible sequences without returning partial state', () => {
  const fields = { level: 'classic', secret: 6, day: null };
  const guess = (value) => ({ kind: 'guess', value });
  for (const actions of [
    null, [guess(8), guess(8)], [guess(8), guess(9)], [guess(6), guess(5)],
    [{ kind: 'parity' }, { kind: 'split' }], [{ kind: 'constructor' }], [null],
    [guess('3')], Array.from({ length: 10 }, () => guess(3)),
  ]) {
    assert.equal(restoreRound({ ...fields, actions }), null);
  }
});

test('candidate stepping clamps at either end and jumps over gaps', () => {
  assert.equal(nextCandidate([2, 4, 10], 0, 1), 2);
  assert.equal(nextCandidate([2, 4, 10], 4, 1), 10);
  assert.equal(nextCandidate([2, 4, 10], 8, -1), 4);
  assert.equal(nextCandidate([2, 4, 10], 2, -1), 2);
  assert.equal(nextCandidate([2, 4, 10], 10, 1), 10);
  assert.equal(nextCandidate([2, 4, 10], Infinity, -1), 10);
  assert.equal(nextCandidate([], 1, -1), null);
});

test('replay has an initial frame and recomputes every public clue consistently', () => {
  const first = newRound('orbit', 20);
  const afterGuess = applyGuess(first, 35).round;
  const afterHint = applyHint(afterGuess, 'parity').round;
  const ending = applyGuess(afterHint, 20).round;
  const frames = replay(ending);
  assert.deepEqual(frames.map(({ round }) => round), [first, afterGuess, afterHint, ending]);
  assert.equal(frames[0].action, null);
  assert.equal(describeAction(frames[1].action), '35: o segredo é menor.');
  assert.equal(describeAction(frames[2].action), 'Dica: número par.');
  assert.equal(describeAction(frames[3].action), '20: acertou!');
  assert.equal(describeCandidates(frames[3].round.candidates), '1 candidato: 20.');
  assert.equal(describeCandidates([]), 'Sem candidatos.');
});
