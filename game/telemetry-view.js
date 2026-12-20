import { dailyCard, journalCsv, summarizeLevels } from './telemetry.js';
import { utcDay } from './rules.js';
import { byId, formatRate, node } from './ui.js';

export function downloadText(anchorPosition, text, mime, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const anchor = node('a');
  anchor.href = url;
  anchor.download = filename;
  anchorPosition.after(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function row(cells) {
  const item = node('tr');
  const head = node('th', cells[0]);
  head.scope = 'row';
  item.append(head, ...cells.slice(1).map((value) => node('td', value)));
  return item;
}

export function renderBreakdown(records) {
  byId('level-breakdown').replaceChildren(...summarizeLevels(records).map(
    ({ name, played, won, guesses, balanced, hints, cutByHints }) => row([
      name,
      played,
      played ? won + ' (' + formatRate.format(won / played) + ')' : '—',
      guesses ? balanced + ' de ' + guesses : '—',
      hints,
      cutByHints,
    ])));
}

export function captureCsv(records) {
  const button = byId('export-csv');
  if (!records.length) {
    byId('csv-status').textContent = 'Nenhuma rodada no recorte para baixar.';
    return;
  }
  downloadText(button, '\ufeff' + journalCsv(records), 'text/csv;charset=utf-8', 'recorte-' + utcDay() + '.csv');
  byId('csv-status').textContent = 'CSV do recorte preparado, sem segredos ou palpites individuais.';
}

export function mountDailyCard() {
  const box = byId('daily-card');
  const text = byId('daily-card-text');
  const button = byId('daily-copy');
  const status = byId('daily-copy-status');

  button.hidden = !navigator.clipboard?.writeText;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      status.textContent = 'Cartão copiado sem revelar o segredo.';
    } catch {
      text.focus();
      text.select();
      status.textContent = 'Cópia automática indisponível. Copie o texto selecionado.';
    }
  });

  return (round) => {
    const content = dailyCard(round);
    box.hidden = !content;
    text.value = content ?? '';
    status.textContent = '';
  };
}
