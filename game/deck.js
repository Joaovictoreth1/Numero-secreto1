import { levelFor } from './rules.js';

export function cleanDecks(source) {
  const decks = Object.create(null);
  if (!source || typeof source !== 'object') return decks;
  for (const [level, deck] of Object.entries(source)) {
    const config = levelFor(level);
    if (!config || !Array.isArray(deck) || !deck.length || deck.length > config.max) continue;
    const unique = new Set(deck);
    if (unique.size !== deck.length || deck.some((value) => !Number.isInteger(value) || value < 1 || value > config.max)) continue;
    decks[level] = [...deck];
  }
  return decks;
}

export function drawSecret(level, decks, rng = Math.random) {
  const config = levelFor(level);
  if (!config) throw new RangeError('Unknown difficulty');
  const previous = decks[level] ?? [];
  const restarted = previous.length === config.max;
  const used = restarted ? new Set() : new Set(previous);
  const avoid = restarted ? previous.at(-1) : null;
  const eligible = Array.from({ length: config.max }, (_, index) => index + 1)
    .filter((value) => !used.has(value) && value !== avoid);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('Invalid random value');
  const secret = eligible[Math.floor(roll * eligible.length)];
  return { secret, deck: [...used, secret] };
}
