import { splitOptions } from './evidence.js';

const kinds = ['parity', 'split'];

function middle(values) {
  return values[(values.length - 1) >> 1];
}

export function medianCoverage(count, turns) {
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(turns) || turns < 0) {
    throw new RangeError('Invalid decision budget');
  }
  return Math.min(count, 2 ** turns - 1);
}

function branch(title, candidates, turns, result) {
  return {
    title,
    candidates,
    wins: result ?? medianCoverage(candidates.length, turns),
  };
}

function rank(choices) {
  return choices.map(({ branches, ...choice }) => ({
    ...choice,
    branches,
    wins: branches.reduce((total, item) => total + item.wins, 0),
    worst: Math.max(0, ...branches.filter((item) => item.title !== 'Acertou')
      .map((item) => item.candidates.length)),
  })).sort((a, b) => b.wins - a.wins || a.worst - b.worst ||
    Number(Boolean(a.hint)) - Number(Boolean(b.hint)) || (a.guess ?? 0) - (b.guess ?? 0));
}

function clueBranches(candidates, kind, turns) {
  if (kind === 'parity') {
    const even = candidates.filter((value) => value % 2 === 0);
    const odd = candidates.filter((value) => value % 2 === 1);
    return [branch('Número par', even, turns), branch('Número ímpar', odd, turns)];
  }
  const pivot = middle(candidates);
  return [
    branch('Até ' + pivot, candidates.filter((value) => value <= pivot), turns),
    branch('Acima de ' + pivot, candidates.filter((value) => value > pivot), turns),
  ];
}

export function analyzeChoices(candidates, turns, includeHints) {
  if (!Number.isInteger(turns) || turns < 1 || turns > 7) throw new RangeError('Invalid turn count');
  if (!candidates.length) return [];
  const guesses = splitOptions(candidates).map(({ guess, lower }) => ({
    guess,
    name: 'Chutar ' + guess,
    branches: [
      branch('Número menor', candidates.slice(0, lower), turns - 1),
      branch('Acertou', [guess], turns - 1, 1),
      branch('Número maior', candidates.slice(lower + 1), turns - 1),
    ].filter(({ candidates: items }) => items.length),
  }));
  const hints = includeHints ? kinds.flatMap((hint) => {
    const branches = clueBranches(candidates, hint, turns);
    if (branches.some(({ candidates: items }) => items.length === 0)) return [];
    return [{ hint, name: hint === 'parity' ? 'Pedir paridade' : 'Pedir metade do intervalo', branches }];
  }) : [];
  return rank([...guesses, ...hints]);
}

export function suggestedChoices(choices, maximum = 5) {
  if (choices.length <= maximum) return choices;
  const first = choices.slice(0, maximum);
  const hint = choices.find(({ hint }) => hint);
  if (hint && !first.some((item) => item.hint)) first.splice(-1, 1, hint);
  return first;
}
