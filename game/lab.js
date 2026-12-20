import { describeAction, describeCandidates, replay } from './replay.js';
import { levels, parseGuess } from './rules.js';
import { compareStrategies, policies, simulate } from './strategy.js';
import { addMetric, byId, formatNumber, node } from './ui.js';

export function mountLab() {
  const panel = byId('lab');
  const level = byId('lab-level');
  const policy = byId('lab-policy');
  const number = byId('lab-number');
  const status = byId('simulation-result');
  const list = byId('simulation-steps');
  const metrics = byId('strategies');
  const comparison = new Map();
  for (const [id, { name }] of Object.entries(policies)) {
    const option = node('option', name);
    option.value = id;
    policy.append(option);
  }
  function update() {
    byId('lab-range').textContent = 'Escolha de 1 a ' + levels[level.value].max + '.';
    metrics.replaceChildren();
    if (!comparison.has(level.value)) comparison.set(level.value, compareStrategies(level.value));
    for (const { name, wins, total, average, worstSuccess } of comparison.get(level.value)) {
      addMetric(metrics, name, wins + '/' + total + ' vitórias · média ' + formatNumber.format(average) +
        ' · até ' + worstSuccess + ' palpites nas vitórias');
    }
    if (list.childElementCount) status.textContent = 'Alcance alterado. Simule de novo para ver este nível.';
    list.replaceChildren();
    number.removeAttribute('aria-invalid');
  }
  level.addEventListener('change', update);
  byId('simulation').addEventListener('submit', (event) => {
    event.preventDefault();
    const secret = parseGuess(number.value, levels[level.value].max);
    if (secret === null) {
      number.setAttribute('aria-invalid', 'true');
      status.textContent = 'Informe um inteiro de 1 a ' + levels[level.value].max + '.';
      number.focus();
      list.replaceChildren();
      return;
    }
    number.removeAttribute('aria-invalid');
    const ending = simulate(level.value, secret, policy.value);
    status.textContent = (ending.outcome === 'won' ? 'Vitória' : 'Derrota') + ' com ' + ending.attempts + ' palpite(s).';
    list.replaceChildren(...replay(ending).slice(1).map(({ round, action }) =>
      node('li', describeAction(action) + ' ' + describeCandidates(round.candidates))));
  });
  update();
  panel.hidden = false;
}
