import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanDecks, drawSecret } from '../game/deck.js';
import { cleanState, load, persist } from '../game/records.js';
import { levels } from '../game/rules.js';

test('the random bag covers every number once, including both boundaries, regardless of repeated rolls', () => {
  for (const [level, { max }] of Object.entries(levels)) {
    const decks = cleanDecks();
    const found = [];
    for (let count = 0; count < max; count++) {
      const { secret, deck } = drawSecret(level, decks, () => 0);
      assert.equal(deck.length, count + 1);
      assert.notEqual(deck, decks[level]);
      decks[level] = deck;
      found.push(secret);
    }
    assert.deepEqual(found, Array.from({ length: max }, (_, index) => index + 1));
    const next = drawSecret(level, decks, () => 0.9999999);
    assert.equal(next.secret, max - 1);
    assert.deepEqual(next.deck, [max - 1]);
  }
});

test('different levels draw independently and a daily puzzle never needs a free draw', () => {
  const decks = cleanDecks({ classic: [1, 2, 3], orbit: [4, 5, 6] });
  const first = drawSecret('classic', decks, () => 0);
  const second = drawSecret('orbit', decks, () => 0);
  assert.equal(first.secret, 4);
  assert.equal(second.secret, 1);
  assert.deepEqual(decks.classic, [1, 2, 3]);
  assert.deepEqual(decks.orbit, [4, 5, 6]);
  assert.equal(decks.eclipse, undefined);
});

test('malformed stored bags are dropped as a group rather than biasing subsequent rolls', () => {
  const source = {
    classic: [3, 3],
    orbit: [41],
    eclipse: [99, 3, 1],
    inherited: [1],
  };
  const clean = cleanDecks(source);
  assert.deepEqual(Object.keys(clean), ['eclipse']);
  assert.deepEqual(clean.eclipse, [99, 3, 1]);
  assert.notEqual(clean.eclipse, source.eclipse);
  assert.throws(() => drawSecret('constructor', clean), RangeError);
  assert.throws(() => drawSecret('eclipse', clean, () => 1), RangeError);
});

test('reloading an in-progress free bag resumes with the same excluded numbers', () => {
  let raw;
  const storage = {
    setItem(key, value) { raw = value; },
    getItem() { return raw; },
  };
  const state = cleanState({ decks: { classic: [1, 3, 4] } });
  assert.equal(persist(storage, state), true);
  const after = load(storage);
  assert.deepEqual(after.decks, state.decks);
  assert.deepEqual(drawSecret('classic', after.decks, () => 0), { secret: 2, deck: [1, 3, 4, 2] });
});
