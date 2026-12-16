import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeChoices, medianCoverage, suggestedChoices } from '../game/analysis.js';
import { drills } from '../game/drills.js';
import { analyzeEvidence, checkPrediction, describeEvidence, splitOptions, validEvidence } from '../game/evidence.js';
import { levels } from '../game/rules.js';
import { compareStrategies, policies, simulate } from '../game/strategy.js';

test('workshop scenarios have distinct IDs, informative cuts and independently known solutions', () => {
  const solutions = {
    'even-window': [4, 6, 8],
    'inclusive-edge': [19, 21],
    'skipped-center': [54, 55, 57, 58],
    'single-target': [28],
    'first-edge': [1],
    'last-edge': [96, 100],
    'two-removals': [30, 32, 33, 35, 36],
    'overlapping': [65, 67],
    'alternating-last': [32, 34, 36],
    'near-middle': [3, 7],
  };
  assert.equal(new Set(drills.map(({ id }) => id)).size, drills.length);
  for (const { id, level, clues, hint } of drills) {
    const result = analyzeEvidence(level, clues);
    assert.deepEqual(result.viable, solutions[id], id);
    assert.ok(hint);
    assert.equal(result.timeline.length, clues.length);
    assert.ok(result.timeline.every(({ removed }) => removed.length > 0), id);
  }
});

test('the caderno applies inclusive, exclusive, and not-equal cuts in order', () => {
  const steps = [
    { kind: 'through', value: 7 },
    { kind: 'above', value: 3 },
    { kind: 'unlike', value: 6 },
  ];
  const result = analyzeEvidence('classic', steps);
  assert.deepEqual(result.viable, [4, 5, 7]);
  assert.deepEqual(result.timeline, [
    { retained: 7, removed: [8, 9, 10] },
    { retained: 4, removed: [1, 2, 3] },
    { retained: 3, removed: [6] },
  ]);
  assert.equal(describeEvidence(steps[0]), 'Até (inclusive) 7');
  assert.equal(describeEvidence({ kind: 'even' }), 'Par');
  assert.equal(validEvidence({ kind: 'above', value: 0 }, 10), false);
  assert.equal(validEvidence({ kind: 'above', value: '4' }, 10), false);
  assert.equal(validEvidence({ kind: 'constructor' }, 10), false);
  assert.throws(() => analyzeEvidence('unknown', []), RangeError);
  assert.throws(() => analyzeEvidence('classic', [{ kind: 'through', value: 12 }]), RangeError);
});

test('single-clue recovery analyzes true independent alternatives, not just the last clue', () => {
  const clues = [{ kind: 'above', value: 8 }, { kind: 'below', value: 4 }, { kind: 'even' }];
  const result = analyzeEvidence('classic', clues);
  assert.deepEqual(result.viable, []);
  assert.deepEqual(result.recoveries, [
    { index: 0, viable: [2] },
    { index: 1, viable: [10] },
  ]);
  assert.deepEqual(analyzeEvidence('classic', [...clues, { kind: 'odd' }]).recoveries, []);
});

test('splits use the rank of each remaining number after gaps, not numeric distance', () => {
  assert.deepEqual(splitOptions([2, 10, 12, 40]), [
    { guess: 10, lower: 1, higher: 2, worst: 2 },
    { guess: 12, lower: 2, higher: 1, worst: 2 },
    { guess: 2, lower: 0, higher: 3, worst: 3 },
    { guess: 40, lower: 3, higher: 0, worst: 3 },
  ]);
  assert.deepEqual(splitOptions([]), []);
});

test('answer validation distinguishes incomplete, impossible and malformed predictions', () => {
  const expected = [4, 6, 8];
  assert.deepEqual(checkPrediction('8; 04 6,  6', expected), { kind: 'correct', missing: [], extra: [] });
  assert.deepEqual(checkPrediction('6 10 4 1', expected), { kind: 'different', missing: [8], extra: [1, 10] });
  assert.equal(checkPrediction('   ', expected).kind, 'empty');
  for (const raw of ['-1', '0', '4.0', '0x4', '4,', '1e2', '1234']) {
    assert.equal(checkPrediction(raw, expected).kind, 'format', raw);
  }
});

test('observed median simulations match bounded exact coverage for every small domain', () => {
  function success(items, secret, turns) {
    if (turns === 0) return false;
    const center = (items.length - 1) >> 1;
    const choice = items[center];
    if (choice === secret) return true;
    return success(secret < choice ? items.slice(0, center) : items.slice(center + 1), secret, turns - 1);
  }
  for (let count = 0; count <= 100; count++) {
    const candidates = Array.from({ length: count }, (_, index) => 2 * index + 1);
    for (let turns = 0; turns <= 7; turns++) {
      assert.equal(medianCoverage(count, turns), candidates.filter((secret) => success(candidates, secret, turns)).length);
    }
  }
  assert.throws(() => medianCoverage(-1, 3), RangeError);
  assert.throws(() => analyzeChoices([1], 0), RangeError);
});

test('a guess consumes a turn, while a first hint can leave more secrets reachable', () => {
  const candidates = [1, 2, 4, 7, 9, 10];
  const direct = analyzeChoices(candidates, 1, false);
  assert.equal(direct.length, 6);
  assert.ok(direct.every(({ wins }) => wins === 1));
  assert.equal(direct[0].guess, 4);
  const advanced = analyzeChoices(candidates, 1, true);
  assert.equal(advanced[0].wins, 2);
  assert.deepEqual(advanced.filter(({ hint }) => hint).map(({ hint }) => hint).sort(), ['parity', 'split']);
  const parity = advanced.find(({ hint }) => hint === 'parity');
  assert.deepEqual(parity.branches.map(({ candidates: branch }) => branch), [[2, 4, 10], [1, 7, 9]]);
  assert.deepEqual(parity.branches.map(({ wins }) => wins), [1, 1]);
});

test('analysis omissions handle inconsistent or already-determined states', () => {
  assert.deepEqual(analyzeChoices([], 1, true), []);
  assert.equal(analyzeChoices([4], 1, true).length, 1);
  const even = analyzeChoices([2, 4, 6], 2, true);
  assert.equal(even.some(({ hint }) => hint === 'parity'), false);
  assert.equal(even.some(({ hint }) => hint === 'split'), true);
});

test('the short list keeps an available hint as a meaningful alternative', () => {
  const candidates = Array.from({ length: 10 }, (_, index) => index + 1);
  const choices = analyzeChoices(candidates, 7, true);
  assert.equal(suggestedChoices(choices).length, 5);
  assert.equal(suggestedChoices(choices).some(({ hint }) => hint), true);
  const without = analyzeChoices(candidates, 7, false);
  assert.deepEqual(suggestedChoices(without), without.slice(0, 5));
});

test('strategy comparison applies the actual game limits for every secret', () => {
  for (const [level, { max, limit }] of Object.entries(levels)) {
    const comparisons = compareStrategies(level);
    assert.equal(comparisons.length, Object.keys(policies).length);
    const midpoint = comparisons.find(({ id }) => id === 'middle');
    assert.equal(midpoint.wins, max);
    assert.ok(midpoint.worstSuccess <= limit);
    for (const comparison of comparisons) {
      const played = Array.from({ length: max }, (_, index) => simulate(level, index + 1, comparison.id));
      const winners = played.filter(({ outcome }) => outcome === 'won');
      assert.equal(comparison.wins, winners.length);
      assert.equal(comparison.average, winners.reduce((sum, { attempts }) => sum + attempts, 0) / winners.length);
      assert.equal(comparison.worstSuccess, Math.max(...winners.map(({ attempts }) => attempts)));
      assert.ok(played.every(({ used }) => !used.length));
    }
  }
  assert.throws(() => simulate('classic', 1, 'constructor'), RangeError);
  assert.throws(() => compareStrategies('wrong'), RangeError);
});
