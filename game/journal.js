import { backup, backupLimit, mergeRecords, queryRecords, readBackup } from './records.js';
import { describeAction, describeCandidateRanges, replay } from './replay.js';
import { levels, utcDay } from './rules.js';
import { dailyProgress, summarize } from './statistics.js';
import { measureRound } from './telemetry.js';
import { captureCsv, downloadText, mountDailyCard, renderBreakdown } from './telemetry-view.js';
import { addMetric, byId, confirmAction, dateFormat, drawCandidates, formatNumber, formatRate, node } from './ui.js';

const perPage = 6;
const outcomeName = { won: 'Vitória', lost: 'Derrota' };

function renderCalendar(records) {
  const cards = dailyProgress(records, Date.now(), 7).map(({ day, played, won }) => {
    const row = node('li');
    const date = node('time', day.slice(8) + '/' + day.slice(5, 7));
    date.dateTime = day;
    row.append(date, node('span', won + ' vit. / ' + played + ' jog.'));
    row.classList.toggle('completed', played === Object.keys(levels).length);
    return row;
  });
  byId('calendar').replaceChildren(...cards);
}

function renderStatistics(records) {
  const summary = summarize(records);
  const list = byId('metrics');
  list.replaceChildren();
  for (const [label, value] of [
    ['Rodadas', summary.games],
    ['Vitórias', summary.wins],
    ['Derrotas', summary.losses],
    ['Taxa de vitória', summary.rate === null ? '—' : formatRate.format(summary.rate)],
    ['Média nas vitórias', summary.average === null ? '—' : formatNumber.format(summary.average)],
    ['Melhor vitória', summary.best ?? '—'],
    ['Vitórias sem pista', summary.hintless],
    ['Sequência no recorte', summary.current + ' / máx. ' + summary.longest],
  ]) addMetric(list, label, value);
  const rows = summary.distribution.map(({ attempts, wins }) => {
    const li = node('li');
    const meter = node('meter');
    meter.setAttribute('aria-hidden', 'true');
    meter.max = summary.wins || 1;
    meter.value = wins;
    li.append(node('span', attempts + (attempts === 1 ? ' palpite' : ' palpites')), meter,
      node('span', wins + (wins === 1 ? ' vitória' : ' vitórias')));
    return li;
  });
  byId('distribution').replaceChildren(...rows);
}

function replayPanel() {
  const modal = byId('replay');
  const previous = byId('replay-prev');
  const next = byId('replay-next');
  const renderCard = mountDailyCard();
  let steps;
  let cursor;
  let guesses;
  function draw() {
    const { round, action } = steps[cursor];
    const final = cursor === steps.length - 1;
    byId('replay-position').textContent = 'Etapa ' + cursor + ' de ' + (steps.length - 1);
    byId('replay-signal').textContent = (action ? describeAction(action) : 'Antes do primeiro sinal.') + ' ' +
      (final ? 'Segredo: ' + round.secret + '.' : describeCandidateRanges(round.candidates));
    const metric = guesses.find(({ step }) => step === cursor);
    byId('replay-analysis').hidden = !metric;
    byId('replay-analysis').textContent = metric ? 'Antes do palpite: ' + metric.lower + ' abaixo e ' +
      metric.higher + ' acima. ' + (metric.balanced ? 'Palpite equilibrado.' :
        'No pior caso, poderia deixar ' + metric.excess + ' candidato(s) a mais que um palpite central.') : '';
    drawCandidates(byId('replay-map'), levels[round.level].max, round.candidates);
    previous.setAttribute('aria-disabled', String(cursor === 0));
    next.setAttribute('aria-disabled', String(final));
  }
  function move(offset) {
    const target = cursor + offset;
    if (target < 0 || target >= steps.length) return;
    cursor = target;
    draw();
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  modal.addEventListener('keydown', (event) => {
    if (event.target.matches('textarea') || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  return ({ round }) => {
    steps = replay(round);
    guesses = measureRound(round).guesses;
    cursor = 0;
    byId('replay-context').textContent = levels[round.level].name + ' · ' + outcomeName[round.outcome];
    draw();
    byId('daily-card').open = false;
    renderCard(round);
    modal.showModal();
  };
}

function mountTransfer(state, save, transact) {
  const feedback = byId('transfer-status');
  byId('export').addEventListener('click', () => {
    downloadText(byId('export'), backup(state.records), 'application/json', 'numero-secreto-' + utcDay() + '.json');
    feedback.textContent = 'Histórico preparado para download.';
  });
  byId('erase').addEventListener('click', () => {
    confirmAction('Apagar o histórico?', 'Faça um backup antes se quiser recuperar as rodadas. O jogo ativo não será apagado.', () => transact(() => {
      state.records = [];
      save();
      feedback.textContent = 'Histórico apagado.';
    }));
  });
  const form = byId('import-form');
  const input = byId('import-file');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = input.files[0];
    let records = null;
    try {
      if (file && file.size <= backupLimit) records = readBackup(await file.text());
    } catch {
      // Keep the existing journal if the browser cannot read the file.
    }
    if (!records) {
      feedback.textContent = 'Arquivo inválido, incompatível ou grande demais. Nada foi alterado.';
      return;
    }
    transact(() => {
      state.records = mergeRecords(state.records, records);
      save();
      form.reset();
      feedback.textContent = 'Arquivo combinado ao histórico. ' + state.records.length + ' rodadas guardadas.';
    });
  });
}

export function mountJournal(state, save, transact) {
  const openReplay = replayPanel();
  const form = byId('filters');
  const previous = byId('prev-records');
  const next = byId('next-records');
  let filtered = [];
  let filters = {};
  let page = 1;
  const pageCount = () => Math.max(1, Math.ceil(filtered.length / perPage));

  function renderPage() {
    page = Math.min(page, pageCount());
    const cards = filtered.slice((page - 1) * perPage, page * perPage).map((record) => {
      const { round, ended } = record;
      const row = node('li');
      const header = node('div');
      header.append(node('strong', levels[round.level].name + ' · ' + outcomeName[round.outcome]));
      const date = node('time', dateFormat.format(ended));
      date.dateTime = new Date(ended).toISOString();
      const description = node('p', round.attempts + ' palpite(s) · ' + round.used.length + ' pista(s) · ' +
        (round.day ? 'Diário ' + round.day : 'Livre'), 'muted');
      header.append(description, date);
      const button = node('button', 'Reproduzir', 'button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Reproduzir: ' + levels[round.level].name + ', ' + outcomeName[round.outcome]);
      button.addEventListener('click', () => openReplay(record));
      row.append(header, button);
      return row;
    });
    byId('record-list').replaceChildren(...cards);
    byId('page-status').textContent = 'Página ' + page + ' de ' + pageCount();
    previous.setAttribute('aria-disabled', String(page === 1));
    next.setAttribute('aria-disabled', String(page === pageCount()));
  }

  function refresh() {
    filtered = queryRecords(state.records, filters);
    byId('filter-result').textContent = filtered.length ? filtered.length + ' rodada(s) no recorte.' :
      'Nenhuma rodada corresponde. Jogue uma partida ou limpe os filtros.';
    renderCalendar(state.records);
    renderStatistics(filtered);
    renderBreakdown(filtered);
    renderPage();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    filters = Object.fromEntries(new FormData(form));
    page = 1;
    refresh();
  });
  form.addEventListener('reset', () => {
    filters = {};
    page = 1;
    refresh();
  });
  previous.addEventListener('click', () => {
    if (page <= 1) return;
    page--;
    renderPage();
  });
  next.addEventListener('click', () => {
    if (page >= pageCount()) return;
    page++;
    renderPage();
  });
  byId('export-csv').addEventListener('click', () => captureCsv(filtered));
  mountTransfer(state, save, transact);
  byId('journal').hidden = false;
  return refresh;
}
