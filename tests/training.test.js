import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drills } from '../game/drills.js';
import { loadTraining, nextDrill, readTraining, recordCheck, saveTraining, trainingKey, trainingSummary } from '../game/training.js';

const id = drills[0].id;
const other = drills[1].id;

test('progress distinguishes incorrect predictions, assisted completions, and independent completions', () => {
  const before = new Map();
  const attempted = recordCheck(before, id, { correct: false, assistance: false });
  const guided = recordCheck(attempted, id, { correct: true, assistance: true });
  const solved = recordCheck(guided, id, { correct: true, assistance: false });
  assert.equal(before.size, 0);
  assert.equal(trainingSummary(attempted).rows[0].status, 'started');
  assert.equal(trainingSummary(guided).rows[0].status, 'assisted');
  assert.equal(trainingSummary(solved).rows[0].status, 'independent');
  assert.deepEqual(solved.get(id), { checks: 3, independent: true, assisted: true });
  assert.equal(trainingSummary(solved).pending, drills.length - 1);
  assert.equal(recordCheck(solved, 'unknown', { correct: true, assistance: false }), solved);
});

test('a later incorrect or assisted answer cannot downgrade a previously independent completion', () => {
  let progress = recordCheck(new Map(), id, { correct: true, assistance: false });
  progress = recordCheck(progress, id, { correct: false, assistance: false });
  progress = recordCheck(progress, id, { correct: true, assistance: true });
  const result = trainingSummary(progress);
  assert.equal(result.independent, 1);
  assert.equal(result.started, 0);
  assert.equal(result.assisted, 0);
  assert.equal(result.rows[0].checks, 3);
});

test('next unfinished scenario traverses the catalog and wraps, including assisted ones', () => {
  let progress = recordCheck(new Map(), id, { correct: true, assistance: true });
  progress = recordCheck(progress, other, { correct: true, assistance: false });
  assert.equal(nextDrill(progress, id), drills[2].id);
  assert.equal(nextDrill(progress, drills.at(-1).id), id);
  for (const { id: scenario } of drills) progress = recordCheck(progress, scenario, { correct: true, assistance: false });
  assert.equal(nextDrill(progress, id), null);
  assert.equal(trainingSummary(progress).pending, 0);
});

test('next unfinished scenario never reopens the only remaining current drill', () => {
  let progress = new Map();
  for (const { id: scenario } of drills.slice(1)) {
    progress = recordCheck(progress, scenario, { correct: true, assistance: false });
  }
  assert.equal(nextDrill(progress, id), null);
});

test('persistent training validates IDs, limits counts and ignores duplicates and impossible status flags', () => {
  const imported = readTraining(JSON.stringify({
    version: 1,
    entries: [
      { id, checks: 1500, independent: true, assisted: 'true' },
      { id, checks: 1, independent: false, assisted: true },
      { id: other, checks: -3, independent: true },
      { id: 'constructor', checks: 3, independent: true },
      null,
    ],
  }));
  assert.deepEqual([...imported], [[id, { checks: 999, independent: true, assisted: false }]]);
  assert.equal(recordCheck(imported, id, { correct: false, assistance: false }).get(id).checks, 999);
  assert.equal(readTraining('{broken').size, 0);
  assert.equal(readTraining('{"version":3,"entries":[]}').size, 0);
});

test('storage failure does not change training results kept in memory', () => {
  const progress = recordCheck(new Map(), other, { correct: true, assistance: false });
  assert.equal(saveTraining(null, progress), false);
  assert.deepEqual(loadTraining({ getItem() { throw new Error(); } }), new Map());
  let persisted;
  const storage = {
    setItem(key, text) {
      assert.equal(key, trainingKey);
      persisted = text;
    },
    getItem(key) {
      assert.equal(key, trainingKey);
      return persisted;
    },
  };
  assert.equal(saveTraining(storage, progress), true);
  assert.deepEqual(loadTraining(storage), progress);
});
