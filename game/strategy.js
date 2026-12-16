import { applyGuess, levelFor, newRound } from './rules.js';

export const policies = {
  middle: { name: 'Dividir ao meio', choice: (items) => items[(items.length - 1) >> 1] },
  first: { name: 'Começar pelo menor', choice: (items) => items[0] },
  last: { name: 'Começar pelo maior', choice: (items) => items.at(-1) },
  quartile: { name: 'Começar pelo primeiro quarto', choice: (items) => items[(items.length - 1) >> 2] },
};

export function simulate(level, secret, policy) {
  if (!Object.hasOwn(policies, policy)) throw new RangeError('Unknown strategy');
  let round = newRound(level, secret);
  while (round.outcome === 'playing') {
    round = applyGuess(round, policies[policy].choice(round.candidates)).round;
  }
  return round;
}

export function compareStrategies(level) {
  const config = levelFor(level);
  if (!config) throw new RangeError('Unknown difficulty');
  return Object.entries(policies).map(([id, { name }]) => {
    let wins = 0;
    let total = 0;
    let worstSuccess = 0;
    for (let secret = 1; secret <= config.max; secret++) {
      const result = simulate(level, secret, id);
      if (result.outcome !== 'won') continue;
      wins++;
      total += result.attempts;
      worstSuccess = Math.max(worstSuccess, result.attempts);
    }
    return { id, name, wins, total: config.max, average: total / wins, worstSuccess };
  });
}
