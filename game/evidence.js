import { levelFor } from './rules.js';

export const conditions = {
  above: { name: 'Maior que', needsValue: true, accepts: (n, pivot) => n > pivot },
  below: { name: 'Menor que', needsValue: true, accepts: (n, pivot) => n < pivot },
  through: { name: 'Até (inclusive)', needsValue: true, accepts: (n, pivot) => n <= pivot },
  unlike: { name: 'Diferente de', needsValue: true, accepts: (n, pivot) => n !== pivot },
  odd: { name: 'Ímpar', needsValue: false, accepts: (n) => n % 2 === 1 },
  even: { name: 'Par', needsValue: false, accepts: (n) => n % 2 === 0 },
};

export function validEvidence(condition, max) {
  if (!condition || !Object.hasOwn(conditions, condition.kind)) return false;
  const { needsValue } = conditions[condition.kind];
  return !needsValue || (Number.isInteger(condition.value) && condition.value >= 1 && condition.value <= max);
}

export function describeEvidence({ kind, value }) {
  const condition = conditions[kind];
  return condition.name + (condition.needsValue ? ' ' + value : '');
}

function sift(values, step) {
  return values.filter((value) => conditions[step.kind].accepts(value, step.value));
}

export function analyzeEvidence(level, clues) {
  const config = levelFor(level);
  if (!config || clues.some((clue) => !validEvidence(clue, config.max))) {
    throw new RangeError('Invalid evidence');
  }
  const domain = Array.from({ length: config.max }, (_, index) => index + 1);
  const timeline = [];
  let viable = domain;
  for (const clue of clues) {
    const next = sift(viable, clue);
    timeline.push({
      retained: next.length,
      removed: viable.filter((value) => !next.includes(value)),
    });
    viable = next;
  }
  const recoveries = [];
  if (!viable.length) {
    for (const [index] of clues.entries()) {
      const without = clues.reduce((values, clue, i) => i === index ? values : sift(values, clue), domain);
      if (without.length) recoveries.push({ index, viable: without });
    }
  }
  return { max: config.max, viable, timeline, recoveries };
}

export function splitOptions(candidates) {
  return candidates.map((guess, index) => ({
    guess,
    lower: index,
    higher: candidates.length - index - 1,
    worst: Math.max(index, candidates.length - index - 1),
  })).sort((a, b) => a.worst - b.worst || a.guess - b.guess);
}

export function checkPrediction(raw, expected) {
  if (raw.trim() === '') return { kind: 'empty', missing: expected, extra: [] };
  const parts = raw.trim().split(/[\s,;]+/);
  if (parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) < 1)) {
    return { kind: 'format', missing: [], extra: [] };
  }
  const entered = new Set(parts.map(Number));
  const missing = expected.filter((candidate) => !entered.has(candidate));
  const extra = [...entered].filter((candidate) => !expected.includes(candidate)).sort((a, b) => a - b);
  return { kind: missing.length || extra.length ? 'different' : 'correct', missing, extra };
}
