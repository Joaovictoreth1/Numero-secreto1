import { cleanDecks } from './deck.js';
import { levelFor, restoreRound, validDay } from './rules.js';

export const storageKey = 'numero-secreto.observatorio.v1';
export const maxRecords = 150;
export const backupLimit = 180_000;

function safeTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;
}

function normalizeRecord(source) {
  if (!source || typeof source.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(source.id)
    || !safeTime(source.ended)) return null;
  const round = restoreRound(source.round);
  if (!round || round.outcome === 'playing') return null;
  return { id: source.id, ended: source.ended, round };
}

export function makeRecord(id, ended, round) {
  return normalizeRecord({ id, ended, round });
}

export function mergeRecords(current, incoming = []) {
  const ids = new Set();
  const puzzles = new Set();
  const valid = [...current, ...incoming].map(normalizeRecord).filter(Boolean);
  return valid.sort((a, b) => b.ended - a.ended).filter(({ id, round }) => {
    const puzzle = round.day && round.day + ':' + round.level;
    if (ids.has(id) || (puzzle && puzzles.has(puzzle))) return false;
    ids.add(id);
    if (puzzle) puzzles.add(puzzle);
    return true;
  }).slice(0, maxRecords);
}

export function cleanState(source) {
  const temporary = Object.create(null);
  for (const [level, draft] of Object.entries(source?.dailyDrafts ?? {})) {
    if (!levelFor(level)) continue;
    const round = restoreRound(draft);
    if (round?.day && round.level === level && round.outcome === 'playing') temporary[level] = round;
  }
  return {
    level: levelFor(source?.level) ? source.level : 'classic',
    mode: source?.mode === 'daily' ? 'daily' : 'free',
    records: mergeRecords(Array.isArray(source?.records) ? source.records.slice(0, maxRecords) : []),
    active: restoreRound(source?.active),
    dailyDrafts: temporary,
    decks: cleanDecks(source?.decks),
  };
}

export function localBackend(window) {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function load(backend, fallback) {
  try {
    return cleanState(JSON.parse(backend?.getItem(storageKey) ?? 'null'));
  } catch {
    return fallback ?? cleanState(null);
  }
}

export function persist(backend, state) {
  if (!backend) return false;
  try {
    backend.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function backup(records) {
  return JSON.stringify({
    version: 1,
    rounds: records.map(({ id, ended, round: { level, secret, day, actions } }) => ({
      id, ended, round: { level, secret, day, actions },
    })),
  }, null, 2);
}

export function readBackup(raw) {
  if (typeof raw !== 'string' || raw.length > backupLimit) return null;
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.rounds) || data.rounds.length > maxRecords
      || !data.rounds.every(normalizeRecord)) return null;
    return mergeRecords(data.rounds);
  } catch {
    return null;
  }
}

export function queryRecords(records, filters) {
  return records.filter(({ round, ended }) => {
    if (filters.level && levelFor(filters.level) && round.level !== filters.level) return false;
    if (filters.outcome && round.outcome !== filters.outcome) return false;
    if (filters.mode === 'daily' && !round.day) return false;
    if (filters.mode === 'free' && round.day) return false;
    if (validDay(filters.from) && new Date(ended).toISOString().slice(0, 10) < filters.from) return false;
    return true;
  });
}
