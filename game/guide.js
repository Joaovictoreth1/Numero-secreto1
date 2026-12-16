import { drills } from './drills.js';
import { analysisView } from './analysis-view.js';
import { analyzeEvidence, checkPrediction, conditions, describeEvidence, splitOptions } from './evidence.js';
import { describeCandidates } from './replay.js';
import { levels, parseGuess } from './rules.js';
import { localBackend } from './records.js';
import { mountProgress } from './training-view.js';
import { byId, drawCandidates, node } from './ui.js';

function option(value, label) {
  const item = node('option', label);
  item.value = value;
  return item;
}

function mountTraining(openInWorksheet) {
  const selector = byId('drill');
  const input = byId('prediction-input');
  const feedback = byId('drill-feedback');
  let expected = [];
  const assisted = new Set();
  selector.append(...drills.map(({ id, name }) => option(id, name)));
  const progress = mountProgress(localBackend(window), (id) => {
    selector.value = id;
    update();
  });

  function update() {
    const exercise = drills.find(({ id }) => id === selector.value);
    const { max, viable } = analyzeEvidence(exercise.level, exercise.clues);
    expected = viable;
    byId('drill-orientation').open = false;
    byId('drill-range').textContent = 'Comece com 1 a ' + max + '.';
    byId('drill-hint').textContent = exercise.hint;
    byId('drill-clues').replaceChildren(...exercise.clues.map((clue) => node('li', describeEvidence(clue))));
    input.value = '';
    input.removeAttribute('aria-invalid');
    feedback.textContent = '';
    progress.select(exercise.id);
  }

  function validate() {
    const result = checkPrediction(input.value, expected);
    if (result.kind === 'correct' || result.kind === 'different') {
      progress.check(selector.value, {
        correct: result.kind === 'correct',
        assistance: assisted.has(selector.value) || byId('drill-orientation').open,
      });
    }
    if (result.kind === 'correct') {
      input.removeAttribute('aria-invalid');
      feedback.textContent = 'Lista correta: ' + expected.join(', ') + '.';
    } else if (result.kind === 'empty' || result.kind === 'format') {
      input.setAttribute('aria-invalid', 'true');
      feedback.textContent = 'Insira inteiros separados por espaço, vírgula ou ponto e vírgula.';
      input.focus();
    } else {
      input.removeAttribute('aria-invalid');
      const alternatives = [];
      if (result.missing.length) alternatives.push('faltam ' + result.missing.length);
      if (result.extra.length) alternatives.push('descartados: ' + result.extra.join(', '));
      feedback.textContent = 'Revise a lista: ' + alternatives.join('; ') + '.';
    }
  }

  selector.addEventListener('change', update);
  byId('prediction').addEventListener('submit', (event) => {
    event.preventDefault();
    validate();
  });
  byId('drill-reveal').addEventListener('click', () => {
    assisted.add(selector.value);
    feedback.textContent = 'Solução: ' + expected.join(', ') + '.';
  });
  byId('drill-orientation').addEventListener('toggle', (event) => {
    if (event.target.open) assisted.add(selector.value);
  });
  byId('drill-to-worksheet').addEventListener('click', () => {
    assisted.add(selector.value);
    const exercise = drills.find(({ id }) => id === selector.value);
    openInWorksheet(exercise);
  });
  update();
  byId('training').hidden = false;
}

function mountWorksheet() {
  const refreshDecision = analysisView();
  const level = byId('worksheet-level');
  const kind = byId('evidence-kind');
  const pivot = byId('pivot');
  const feedback = byId('worksheet-status');
  const undo = byId('undo-evidence');
  const clear = byId('clear-evidence');
  const list = byId('evidence-list');
  let clues = [];
  const changes = [];
  const maxClues = 12;

  for (const [id, { name }] of Object.entries(conditions)) kind.append(option(id, name));

  function synchronizePivot() {
    const needs = conditions[kind.value].needsValue;
    byId('evidence-pivot').hidden = !needs;
    pivot.disabled = !needs;
    pivot.removeAttribute('aria-invalid');
  }

  function draw() {
    const { max, viable, timeline, recoveries } = analyzeEvidence(level.value, clues);
    byId('worksheet-summary').textContent = describeCandidates(viable);
    byId('worksheet-remaining').textContent = viable.join(', ');
    drawCandidates(byId('worksheet-map'), max, viable);
    list.replaceChildren(...clues.map((clue, index) => {
      const { retained, removed } = timeline[index];
      const row = node('li');
      const description = node('div');
      description.append(node('strong', describeEvidence(clue)),
        node('p', removed.length + ' removidos · ' + retained + ' restantes', 'muted'));
      const button = node('button', 'Remover', 'button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Remover sinal ' + (index + 1) + ': ' + describeEvidence(clue));
      button.addEventListener('click', () => {
        change(clues.filter((_, position) => index !== position), 'Sinal removido.');
        const buttons = [...list.querySelectorAll('button')];
        (buttons[index] ?? buttons.at(-1) ?? kind).focus();
      });
      row.append(description, button);
      return row;
    }));
    byId('conflict-note').hidden = viable.length > 0;
    byId('conflict-recovery').textContent = recoveries.length
      ? 'Remover qualquer um destes sinais isoladamente deixa candidatos: ' +
        recoveries.map(({ index, viable: options }) => (index + 1) + ' (' + options.length + ')').join(', ') + '.'
      : 'Remover apenas um sinal não é suficiente. Compare as fronteiras e a paridade.';
    const options = splitOptions(viable);
    byId('split-report').hidden = options.length === 0;
    byId('split-options').replaceChildren(...options.filter(({ worst }) => worst === options[0].worst).map(
      ({ guess, lower, higher }) => node('li', 'Palpite ' + guess + ': menor deixa ' + lower + ', maior deixa ' + higher + '.')));
    refreshDecision(viable, max);
    undo.disabled = changes.length === 0;
    clear.disabled = clues.length === 0;
  }

  function change(next, message, nextLevel = level.value) {
    changes.push({ clues, level: level.dataset.current });
    if (changes.length > 20) changes.shift();
    level.value = nextLevel;
    level.dataset.current = nextLevel;
    clues = next;
    feedback.textContent = message;
    draw();
  }

  level.dataset.current = level.value;
  level.addEventListener('change', () => {
    change([], 'Alcance alterado e sinais removidos.');
    synchronizePivot();
  });
  kind.addEventListener('change', synchronizePivot);
  clear.addEventListener('click', () => {
    change([], 'Caderno limpo.');
    undo.focus();
  });
  undo.addEventListener('click', () => {
    const previous = changes.pop();
    if (!previous) return;
    level.value = previous.level;
    level.dataset.current = previous.level;
    clues = previous.clues;
    feedback.textContent = 'Edição desfeita.';
    synchronizePivot();
    draw();
    if (undo.disabled) kind.focus();
  });
  byId('evidence-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (clues.length === maxClues) {
      feedback.textContent = 'O caderno comporta até ' + maxClues + ' sinais. Remova um para adicionar outro.';
      return;
    }
    const max = levels[level.value].max;
    const value = conditions[kind.value].needsValue ? parseGuess(pivot.value, max) : undefined;
    if (value === null) {
      pivot.setAttribute('aria-invalid', 'true');
      feedback.textContent = 'Informe um inteiro de 1 a ' + max + '.';
      pivot.focus();
      return;
    }
    pivot.removeAttribute('aria-invalid');
    const next = { kind: kind.value, value };
    change([...clues, next], 'Sinal adicionado: ' + describeEvidence(next) + '.');
    pivot.value = '';
  });
  synchronizePivot();
  draw();
  byId('worksheet').hidden = false;
  return (exercise) => {
    change(exercise.clues, 'Cenário carregado: ' + exercise.name + '.', exercise.level);
    synchronizePivot();
    byId('worksheet-title').focus();
  };
}

mountTraining(mountWorksheet());
