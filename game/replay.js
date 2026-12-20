import { applyGuess, applyHint, newRound } from './rules.js';

export function replay(round) {
  const frames = [{ round: newRound(round.level, round.secret, round.day), action: null }];
  for (const step of round.actions) {
    const previous = frames.at(-1).round;
    const result = step.kind === 'guess' ? applyGuess(previous, step.value) : applyHint(previous, step.kind);
    if (result.error) throw new RangeError('Invalid replay');
    frames.push(result);
  }
  return frames;
}

export function describeAction(action) {
  if (action.kind === 'parity') return 'Dica: número ' + (action.value ? 'ímpar' : 'par') + '.';
  if (action.kind === 'split') {
    return 'Dica: número ' + (action.value === 'lower' ? 'até ' : 'acima de ') + action.pivot + '.';
  }
  if (action.result === 'higher') return action.value + ': o segredo é maior.';
  if (action.result === 'lower') return action.value + ': o segredo é menor.';
  return action.value + ': acertou!';
}

export function describeCandidates(items) {
  if (!items.length) return 'Sem candidatos.';
  if (items.length === 1) return '1 candidato: ' + items[0] + '.';
  return items.length + ' candidatos, de ' + items[0] + ' a ' + items.at(-1) + '.';
}

export function describeCandidateRanges(items) {
  const summary = describeCandidates(items);
  if (items.length < 2 || items.at(-1) - items[0] + 1 === items.length) return summary;
  const ranges = [];
  for (let start = 0, end = 0; start < items.length; start = end + 1, end = start) {
    while (items[end + 1] === items[end] + 1) end++;
    ranges.push(start === end ? String(items[start]) : items[start] + ' a ' + items[end]);
  }
  return summary + ' Candidatos: ' + ranges.join(', ') + '.';
}
