import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  backup, backupLimit, cleanState, load, localBackend, makeRecord, maxRecords,
  mergeRecords, persist, queryRecords, readBackup, storageKey,
} from '../game/records.js';
import { applyGuess, applyHint, dailySecret, newRound } from '../game/rules.js';
import { dailyProgress, summarize } from '../game/statistics.js';

const base = Date.parse('2028-04-02T00:00:00Z');
const makeGuess = (items, initial) => items.reduce((round, value) => applyGuess(round, value).round, initial);
const freeWin = (id, time, guesses = [5]) => makeRecord(id, time, makeGuess(guesses, newRound('classic', 5)));
const freeLoss = (id, time) => makeRecord(id, time, makeGuess([1, 3, 5, 8], newRound('classic', 10)));

function dailyRecord(id, time, day, level) {
  const secret = dailySecret(day, level);
  return makeRecord(id, time, applyGuess(newRound(level, secret, day), secret).round);
}

function memory() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

test('local persistence replays active clues and stores all completed records', () => {
  const backend = memory();
  const state = cleanState(null);
  state.level = 'orbit';
  state.active = applyHint(newRound('orbit', 25), 'parity').round;
  state.records = [freeWin('one', base), freeLoss('two', base - 1)];
  assert.equal(persist(backend, state), true);
  assert.deepEqual(load(backend), state);
  assert.ok(backend.getItem(storageKey).includes('"kind":"parity"'));
});

test('blocked storage, malformed JSON and invalid fields do not break the game', () => {
  assert.equal(localBackend({ get localStorage() { throw new Error('blocked'); } }), null);
  assert.equal(persist(null, {}), false);
  const failing = { setItem() { throw new Error('quota'); }, getItem() { throw new Error('read'); } };
  assert.equal(persist(failing, {}), false);
  assert.deepEqual(load(failing), cleanState(null));
  const backend = memory();
  backend.setItem(storageKey, 'not-json');
  assert.deepEqual(load(backend), cleanState(null));
  backend.setItem(storageKey, '{"mode":"bogus","level":"constructor","records":[{}],"active":{}}');
  assert.deepEqual(load(backend), cleanState(null));
});

test('unfinished daily drafts keep only valid playing rounds indexed by their real level', () => {
  const day = '2028-04-02';
  const playing = newRound('orbit', dailySecret(day, 'orbit'), day);
  const finishing = newRound('classic', dailySecret(day, 'classic'), day);
  const saved = cleanState({
    mode: 'daily',
    level: 'orbit',
    active: playing,
    dailyDrafts: {
      orbit: playing,
      eclipse: playing,
      classic: applyGuess(finishing, finishing.secret).round,
      unknown: playing,
    },
  });
  assert.equal(saved.mode, 'daily');
  assert.deepEqual(saved.active, playing);
  assert.deepEqual(Object.keys(saved.dailyDrafts), ['orbit']);
  assert.deepEqual(saved.dailyDrafts.orbit, playing);
});

test('merge retains recent results and deduplicates both record ID and daily puzzle', () => {
  const earlier = dailyRecord('daily-a', base, '2028-04-02', 'classic');
  const later = dailyRecord('daily-b', base + 1, '2028-04-02', 'classic');
  const sameDateOtherLevel = dailyRecord('daily-c', base + 2, '2028-04-02', 'orbit');
  const free = freeWin('free', base + 3);
  const duplicateId = freeLoss('free', base - 1);
  const merged = mergeRecords([earlier, free], [later, sameDateOtherLevel, duplicateId]);
  assert.deepEqual(merged.map(({ id }) => id), ['free', 'daily-c', 'daily-b']);
  assert.equal(merged[0].round.outcome, 'won');
});

test('storage and merge are bounded to the most recent 150 results', () => {
  const records = Array.from({ length: 180 }, (_, index) => freeWin('round-' + index, base + index));
  const merged = mergeRecords(records.slice(0, 90), records.slice(90));
  assert.equal(merged.length, maxRecords);
  assert.deepEqual([merged[0].id, merged.at(-1).id], ['round-179', 'round-30']);
  assert.deepEqual(readBackup(backup(merged)), merged);
  assert.equal(readBackup(backup(records)), null);
});

test('a portable backup only stores inputs needed to reconstitute round data', () => {
  const record = freeWin('export', base, [1, 5]);
  const text = backup([record]);
  const object = JSON.parse(text);
  assert.equal(object.version, 1);
  assert.deepEqual(Object.keys(object.rounds[0].round), ['level', 'secret', 'day', 'actions']);
  assert.equal(text.includes('candidates'), false);
  assert.deepEqual(readBackup(text), [record]);
  object.rounds[0].round.actions[0].result = 'lower';
  assert.deepEqual(readBackup(JSON.stringify(object)), [record]);
});

test('corrupt, huge and partial backups are rejected and an empty backup is valid', () => {
  const valid = JSON.parse(backup([freeWin('good', base)]));
  const invalid = { ...valid.rounds[0], id: '<script>' };
  const options = [
    '{', null, ' '.repeat(backupLimit + 1), JSON.stringify({ version: 2, rounds: [] }),
    JSON.stringify({ version: 1, rounds: {} }), JSON.stringify({ ...valid, rounds: [...valid.rounds, invalid] }),
  ];
  for (const option of options) assert.equal(readBackup(option), null);
  assert.deepEqual(readBackup(backup([])), []);
});

test('record validation excludes in-progress, invalid timestamps and invalid IDs', () => {
  const active = newRound('classic', 5);
  const ended = applyGuess(active, 5).round;
  assert.equal(makeRecord('ok', base, active), null);
  for (const time of [-1, Infinity, 8_640_000_000_000_001, 2.5, '2028']) {
    assert.equal(makeRecord('ok', time, ended), null);
  }
  for (const id of ['', 'bad space', 'x'.repeat(81)]) assert.equal(makeRecord(id, base, ended), null);
});

test('filters intersect difficulty, outcome, mode and inclusive UTC end date', () => {
  const results = [
    freeWin('a', base + 10),
    dailyRecord('b', base + 9, '2028-04-02', 'orbit'),
    dailyRecord('c', base - 1, '2028-04-01', 'classic'),
    freeLoss('d', base - 2),
  ];
  const matching = (filters) => queryRecords(results, filters).map(({ id }) => id);
  assert.deepEqual(matching({ level: 'classic', mode: 'free', from: '2028-04-02' }), ['a']);
  assert.deepEqual(matching({ outcome: 'won', mode: 'daily' }), ['b', 'c']);
  assert.deepEqual(matching({ outcome: 'lost' }), ['d']);
  assert.deepEqual(matching({ from: '2028-04-03' }), []);
  assert.deepEqual(matching({ level: 'invalid', from: 'invalid' }), ['a', 'b', 'c', 'd']);
});

test('summary never treats a loss as a winning effort and measures streaks inside the input', () => {
  const hinted = makeRecord('hinted', base + 1, applyGuess(applyHint(newRound('classic', 5), 'parity').round, 5).round);
  const ordered = [freeWin('new', base + 3, [1, 5]), freeLoss('loss', base + 2), hinted,
    freeWin('older', base, [1, 3, 5]), freeWin('oldest', base - 1)];
  const summary = summarize(ordered);
  assert.equal(summary.games, 5);
  assert.equal(summary.wins, 4);
  assert.equal(summary.losses, 1);
  assert.equal(summary.rate, 0.8);
  assert.equal(summary.average, 7 / 4);
  assert.equal(summary.hintless, 3);
  assert.equal(summary.best, 1);
  assert.equal(summary.current, 1);
  assert.equal(summary.longest, 3);
  assert.deepEqual(summary.distribution.slice(0, 4).map(({ wins }) => wins), [2, 1, 1, 0]);
});

test('empty and losses-only statistics distinguish zero from an undefined rate or average', () => {
  assert.equal(summarize([]).rate, null);
  assert.equal(summarize([]).average, null);
  assert.equal(summarize([]).best, null);
  const lost = summarize([freeLoss('loss', base)]);
  assert.equal(lost.rate, 0);
  assert.equal(lost.average, null);
  assert.equal(lost.best, null);
  assert.equal(lost.current, 0);
});

test('rolling calendar groups only daily challenges by puzzle day and includes empty days', () => {
  const records = [
    dailyRecord('one', base, '2028-04-02', 'classic'),
    dailyRecord('two', base, '2028-04-02', 'orbit'),
    dailyRecord('three', base, '2028-03-31', 'eclipse'),
    freeWin('four', base),
  ];
  assert.deepEqual(dailyProgress(records, base, 3), [
    { day: '2028-03-31', played: 1, won: 1 },
    { day: '2028-04-01', played: 0, won: 0 },
    { day: '2028-04-02', played: 2, won: 2 },
  ]);
});
