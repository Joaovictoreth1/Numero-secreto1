import { replay } from './replay.js';
import { levels } from './rules.js';

export function measureRound(round) {
  const frames = replay(round);
  const guesses = [];
  let hintReduction = 0;
  for (let index = 1; index < frames.length; index++) {
    const { action } = frames[index];
    const before = frames[index - 1].round.candidates;
    const after = frames[index].round.candidates;
    if (action.kind !== 'guess') {
      hintReduction += before.length - after.length;
      continue;
    }
    const lower = before.indexOf(action.value);
    const higher = before.length - lower - 1;
    const worst = Math.max(lower, higher);
    const bestWorst = Math.floor(before.length / 2);
    guesses.push({
      step: index,
      value: action.value,
      before: before.length,
      after: after.length,
      lower,
      higher,
      removed: before.length - after.length,
      balanced: worst === bestWorst,
      excess: worst - bestWorst,
    });
  }
  return {
    guesses,
    balanced: guesses.filter(({ balanced }) => balanced).length,
    hintReduction,
    guessReduction: guesses.reduce((total, { removed }) => total + removed, 0),
  };
}

export function summarizeLevels(records) {
  const rows = Object.entries(levels).map(([id, { name }]) => ({
    id, name, played: 0, won: 0, guesses: 0, balanced: 0, hints: 0, cutByHints: 0,
  }));
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { round } of records) {
    const row = byId.get(round.level);
    const measurement = measureRound(round);
    row.played++;
    if (round.outcome === 'won') row.won++;
    row.guesses += round.attempts;
    row.hints += round.used.length;
    row.balanced += measurement.balanced;
    row.cutByHints += measurement.hintReduction;
  }
  return rows;
}

export function dailyCard(round) {
  if (!round.day || round.outcome === 'playing') return null;
  const { name, limit } = levels[round.level];
  const markers = round.actions.map((action) => {
    if (action.kind !== 'guess') return 'D';
    if (action.result === 'correct') return '✓';
    return '×';
  }).join(' ');
  return [
    'Número Secreto · ' + name + ' · ' + round.day + ' UTC',
    (round.outcome === 'won' ? 'Vitória' : 'Derrota') + ' · ' + round.attempts + '/' + limit + ' palpites',
    markers,
    '× erro · ✓ acerto · D dica',
  ].join('\n');
}

function cell(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

export function journalCsv(records) {
  const header = [
    'Fim UTC', 'Modo', 'Dia UTC do desafio', 'Dificuldade', 'Resultado', 'Palpites',
    'Pistas', 'Palpites equilibrados', 'Descartados por pistas',
  ];
  const rows = records.map(({ round, ended }) => {
    const summary = measureRound(round);
    return [
      new Date(ended).toISOString(), round.day ? 'Diário' : 'Livre', round.day ?? '',
      levels[round.level].name, round.outcome === 'won' ? 'Vitória' : 'Derrota',
      round.attempts, round.used.length, summary.balanced, summary.hintReduction,
    ];
  });
  return [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
