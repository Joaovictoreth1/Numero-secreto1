import { drills } from './drills.js';

export const trainingKey = 'numero-secreto.treino.v1';

const known = new Set(drills.map(({ id }) => id));
const maxChecks = 999;

function counter(value) {
  return Number.isInteger(value) && value >= 0 ? Math.min(value, maxChecks) : 0;
}

function blank() {
  return { checks: 0, independent: false, assisted: false };
}

export function readTraining(raw) {
  let values;
  try {
    values = JSON.parse(raw);
  } catch {
    return new Map();
  }
  if (!values || typeof values !== 'object' || values.version !== 1 || !Array.isArray(values.entries)) return new Map();
  const output = new Map();
  for (const row of values.entries.slice(0, 50)) {
    if (!row || !known.has(row.id) || output.has(row.id)) continue;
    const checks = counter(row.checks);
    const independent = row.independent === true && checks > 0;
    const assisted = row.assisted === true && checks > 0;
    if (checks > 0) output.set(row.id, { checks, independent, assisted });
  }
  return output;
}

export function recordCheck(progress, id, { correct, assistance }) {
  if (!known.has(id)) return progress;
  const before = progress.get(id) ?? blank();
  const next = new Map(progress);
  next.set(id, {
    checks: Math.min(before.checks + 1, maxChecks),
    independent: before.independent || (correct && !assistance),
    assisted: before.assisted || (correct && assistance),
  });
  return next;
}

export function trainingSummary(progress) {
  const rows = drills.map(({ id, name, level }) => {
    const current = progress.get(id) ?? blank();
    const status = current.independent ? 'independent' : current.assisted ? 'assisted' : current.checks > 0 ? 'started' : 'pending';
    return { id, name, level, ...current, status };
  });
  const independent = rows.filter(({ status }) => status === 'independent').length;
  const assisted = rows.filter(({ status }) => status === 'assisted').length;
  const started = rows.filter(({ status }) => status === 'started').length;
  return { rows, independent, assisted, started, pending: rows.length - independent - assisted - started };
}

export function nextDrill(progress, current) {
  const { rows } = trainingSummary(progress);
  const position = rows.findIndex(({ id }) => id === current);
  const ordered = position < 0 ? rows : [...rows.slice(position + 1), ...rows.slice(0, position)];
  return ordered.find(({ status }) => status !== 'independent')?.id ?? null;
}

export function loadTraining(storage) {
  try {
    return readTraining(storage?.getItem(trainingKey) ?? 'null');
  } catch {
    return new Map();
  }
}

export function saveTraining(storage, progress) {
  if (!storage) return false;
  try {
    const entries = [...progress].map(([id, row]) => ({ id, ...row }));
    storage.setItem(trainingKey, JSON.stringify({ version: 1, entries }));
    return true;
  } catch {
    return false;
  }
}
