import { levels, utcDay } from './rules.js';

export function summarize(records) {
  const tally = new Map();
  let wins = 0;
  let effort = 0;
  let hintless = 0;
  let best = null;
  for (const { round } of records) {
    if (round.outcome !== 'won') continue;
    wins++;
    effort += round.attempts;
    if (round.used.length === 0) hintless++;
    best = best === null ? round.attempts : Math.min(best, round.attempts);
    tally.set(round.attempts, (tally.get(round.attempts) ?? 0) + 1);
  }
  let current = 0;
  while (records[current]?.round.outcome === 'won') current++;
  let streak = 0;
  let longest = 0;
  for (const { round } of records) {
    streak = round.outcome === 'won' ? streak + 1 : 0;
    longest = Math.max(streak, longest);
  }
  return {
    games: records.length,
    wins,
    losses: records.length - wins,
    rate: records.length ? wins / records.length : null,
    average: wins ? effort / wins : null,
    hintless,
    best,
    current,
    longest,
    distribution: Array.from({ length: Math.max(...Object.values(levels).map(({ limit }) => limit)) },
      (_, i) => ({ attempts: i + 1, wins: tally.get(i + 1) ?? 0 })),
  };
}

export function dailyProgress(records, timestamp, span) {
  const today = Date.parse(utcDay(timestamp) + 'T00:00:00Z');
  const groups = new Map();
  for (const record of records) {
    const { day } = record.round;
    if (!day) continue;
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(record);
  }
  return Array.from({ length: span }, (_, index) => {
    const day = utcDay(today - 86_400_000 * (span - index - 1));
    const rounds = groups.get(day) ?? [];
    return {
      day,
      played: new Set(rounds.map(({ round }) => round.level)).size,
      won: new Set(rounds.filter(({ round }) => round.outcome === 'won').map(({ round }) => round.level)).size,
    };
  });
}
