import { drills } from './drills.js';
import { levels } from './rules.js';
import { loadTraining, nextDrill, recordCheck, saveTraining, trainingKey, trainingSummary } from './training.js';
import { byId, confirmAction, node } from './ui.js';

const labels = {
  pending: 'Não iniciado',
  started: 'Em prática',
  assisted: 'Concluído com ajuda',
  independent: 'Concluído sem ajuda',
};

export function mountProgress(storage, onSelect) {
  const root = byId('training-progress');
  const table = byId('training-rows');
  const next = byId('next-drill');
  const reset = byId('clear-training');
  const total = byId('training-total');
  let progress = loadTraining(storage);
  let activeId = drills[0].id;
  const buttons = new Map();

  function select(id) {
    onSelect(id);
    byId('drill').focus();
  }

  for (const { id, name, level } of drills) {
    const row = node('tr');
    const title = node('th');
    title.scope = 'row';
    const button = node('button', name, 'text-button');
    button.type = 'button';
    button.addEventListener('click', () => select(id));
    const status = node('td');
    const count = node('td');
    title.append(button);
    row.append(title, node('td', levels[level].name), status, count);
    table.append(row);
    buttons.set(id, { button, status, count });
  }

  function render() {
    const data = trainingSummary(progress);
    for (const { id, status: value, checks } of data.rows) {
      const { button, status, count } = buttons.get(id);
      button.setAttribute('aria-current', id === activeId ? 'true' : 'false');
      status.textContent = labels[value];
      count.textContent = checks;
    }
    total.textContent = data.independent + ' de ' + data.rows.length + ' cenários sem ajuda; ' +
      data.assisted + ' com ajuda; ' + data.started + ' em prática.';
    next.disabled = nextDrill(progress, activeId) === null;
    reset.disabled = progress.size === 0;
  }

  function keep() {
    const ok = saveTraining(storage, progress);
    if (!ok) storage = null;
    byId('training-storage').textContent = ok ? '' : 'O progresso de treino vale só nesta página.';
  }

  function update(change) {
    const run = () => {
      if (storage) progress = loadTraining(storage);
      progress = change(progress);
      keep();
      render();
    };
    if (storage && navigator.locks) navigator.locks.request(trainingKey, run);
    else run();
  }

  window.addEventListener('storage', (event) => {
    if (!storage || event.storageArea !== storage || (event.key !== trainingKey && event.key !== null)) return;
    progress = loadTraining(storage);
    render();
  });

  next.addEventListener('click', () => {
    const id = nextDrill(progress, activeId);
    if (id) select(id);
  });
  reset.addEventListener('click', () => {
    confirmAction('Apagar progresso de treino?', 'Isso não altera o diário nem a rodada ativa.', () => {
      update(() => new Map());
      byId('drill').focus();
    });
  });

  root.hidden = false;
  render();
  return {
    select(id) {
      activeId = id;
      render();
    },
    check(id, result) {
      update(current => recordCheck(current, id, result));
    },
  };
}
