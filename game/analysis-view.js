import { analyzeChoices, suggestedChoices } from './analysis.js';
import { describeCandidateRanges } from './replay.js';
import { byId, drawCandidates, node } from './ui.js';

export function analysisView() {
  const root = byId('decision-tool');
  const selector = byId('decision-action');
  const turns = byId('decision-budget');
  const hints = byId('decision-hints');
  const explanation = byId('decision-explanation');
  const branchSelector = byId('decision-branch');
  const outcomes = byId('decision-outcomes');
  let viable = [];
  let max = 10;
  let ranked = [];

  function option(label, value) {
    const item = node('option', label);
    item.value = value;
    return item;
  }

  function showBranch() {
    const action = ranked[Number(selector.value)];
    const branch = action?.branches[Number(branchSelector.value)];
    const values = branch?.candidates ?? [];
    drawCandidates(byId('decision-map'), max, values);
    byId('decision-candidates').textContent = branch ? describeCandidateRanges(values) : 'Nenhum desfecho.';
  }

  function showChoice() {
    const action = ranked[Number(selector.value)];
    if (!action) return;
    explanation.textContent = action.wins + ' de ' + viable.length + ' segredos podem ser encontrados. ' +
      (action.hint ? 'A pista não gasta palpite.' : 'Chutar gasta um palpite.');
    branchSelector.replaceChildren(...action.branches.map(({ title }, index) => option(title, index)));
    outcomes.replaceChildren(...action.branches.map(({ title, wins, candidates }) =>
      node('li', title + ': ' + wins + ' de ' + candidates.length + ' cobertos.')));
    showBranch();
  }

  function calculate(announce = false) {
    const current = ranked[Number(selector.value)];
    ranked = suggestedChoices(analyzeChoices(viable, Number(turns.value), hints.checked));
    const index = ranked.findIndex((item) => current?.name === item.name);
    selector.replaceChildren(...ranked.map(({ name, wins }, index) => option(name + ' · ' + wins + ' cobertos', index)));
    root.hidden = ranked.length === 0;
    if (root.hidden) return;
    selector.selectedIndex = Math.max(index, 0);
    showChoice();
    if (announce) byId('decision-status').textContent = 'Opções recalculadas com ' + turns.value + ' palpite(s).';
  }

  turns.addEventListener('change', () => calculate(true));
  hints.addEventListener('change', () => calculate(true));
  selector.addEventListener('change', showChoice);
  branchSelector.addEventListener('change', showBranch);
  return (candidates, range) => {
    viable = candidates;
    max = range;
    calculate();
  };
}
