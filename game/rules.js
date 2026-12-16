export const levels = Object.freeze({
  classic: Object.freeze({ name: 'Clássico', max: 10, limit: 4, hints: 1 }),
  orbit: Object.freeze({ name: 'Órbita', max: 40, limit: 6, hints: 2 }),
  eclipse: Object.freeze({ name: 'Eclipse', max: 100, limit: 7, hints: 2 }),
});

export const hintNames = { parity: 'Paridade', split: 'Metade do intervalo' };

export function levelFor(id) {
  return Object.hasOwn(levels, id) ? levels[id] : null;
}

export function utcDay(timestamp = Date.now()) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const timestamp = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(timestamp) && utcDay(timestamp) === day;
}

export function dailySecret(day, level) {
  if (!validDay(day) || !levelFor(level)) throw new RangeError('Invalid daily puzzle');
  let hash = 2166136261;
  for (const char of day + ':' + level) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  hash ^= hash >>> 16;
  return 1 + (hash >>> 0) % levels[level].max;
}

export function newRound(level, secret, day = null) {
  const config = levelFor(level);
  if (!config || !Number.isInteger(secret) || secret < 1 || secret > config.max) {
    throw new RangeError('Invalid secret');
  }
  if (day !== null && dailySecret(day, level) !== secret) throw new RangeError('Invalid daily secret');
  return {
    level,
    secret,
    day,
    outcome: 'playing',
    actions: [],
    attempts: 0,
    used: [],
    candidates: Array.from({ length: config.max }, (_, i) => i + 1),
  };
}

export function parseGuess(raw, max) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : null;
}

const invalid = (round, error) => ({ round, error });

export function applyGuess(round, value) {
  if (round.outcome !== 'playing') return invalid(round, 'finished');
  const { max, limit } = levels[round.level];
  if (!Number.isInteger(value) || value < 1 || value > max) return invalid(round, 'range');
  if (round.actions.some((action) => action.kind === 'guess' && action.value === value)) {
    return invalid(round, 'repeated');
  }
  if (!round.candidates.includes(value)) return invalid(round, 'excluded');
  const result = value === round.secret ? 'correct' : value < round.secret ? 'higher' : 'lower';
  const action = { kind: 'guess', value, result };
  const attempts = round.attempts + 1;
  return {
    action,
    round: {
      ...round,
      actions: [...round.actions, action],
      attempts,
      outcome: result === 'correct' ? 'won' : attempts === limit ? 'lost' : 'playing',
      candidates: round.candidates.filter((n) => result === 'correct' ? n === value
        : result === 'higher' ? n > value : n < value),
    },
  };
}

function hintRule(candidates, kind, secret) {
  if (kind === 'parity') {
    const value = secret % 2;
    return { action: { kind, value }, keep: (n) => n % 2 === value };
  }
  const pivot = candidates[Math.floor((candidates.length - 1) / 2)];
  const value = secret <= pivot ? 'lower' : 'higher';
  return { action: { kind, value, pivot }, keep: (n) => value === 'lower' ? n <= pivot : n > pivot };
}

export function hintAvailability(round, kind) {
  if (round.outcome !== 'playing') return 'finished';
  if (!Object.hasOwn(hintNames, kind)) return 'unknown';
  if (round.used.includes(kind)) return 'used';
  if (round.used.length >= levels[round.level].hints) return 'budget';
  if (round.candidates.length < 2) return 'redundant';
  if (kind === 'parity' && round.candidates.every((n) => n % 2 === round.candidates[0] % 2)) {
    return 'redundant';
  }
  return null;
}

export function applyHint(round, kind) {
  const error = hintAvailability(round, kind);
  if (error) return invalid(round, error);
  const { action, keep } = hintRule(round.candidates, kind, round.secret);
  return {
    action,
    round: {
      ...round,
      actions: [...round.actions, action],
      used: [...round.used, kind],
      candidates: round.candidates.filter(keep),
    },
  };
}

export function restoreRound(spec) {
  if (!spec || !Array.isArray(spec.actions) || spec.actions.length > 9) return null;
  let round;
  try {
    round = newRound(spec.level, spec.secret, spec.day);
  } catch {
    return null;
  }
  for (const step of spec.actions) {
    if (!step || typeof step !== 'object') return null;
    const result = step.kind === 'guess' ? applyGuess(round, step.value) : applyHint(round, step.kind);
    if (result.error) return null;
    round = result.round;
  }
  return round;
}

export function nextCandidate(candidates, value, increment) {
  if (!candidates.length) return null;
  if (increment > 0) return candidates.find((n) => n > value) ?? candidates.at(-1);
  return candidates.findLast((n) => n < value) ?? candidates[0];
}
