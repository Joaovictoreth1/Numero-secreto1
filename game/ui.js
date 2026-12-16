export const byId = (id) => document.getElementById(id);

export function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

export function drawCandidates(root, max, candidates) {
  const visible = new Set(candidates);
  const dots = Array.from({ length: max }, (_, index) => {
    const cell = node('span', index + 1);
    cell.classList.toggle('viable', visible.has(index + 1));
    return cell;
  });
  root.replaceChildren(...dots);
}

export function confirmAction(title, message, callback) {
  const dialog = byId('confirm');
  byId('confirm-title').textContent = title;
  byId('confirm-text').textContent = message;
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'confirm') callback();
  }, { once: true });
  dialog.showModal();
}

export const formatNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const formatRate = new Intl.NumberFormat('pt-BR', { style: 'percent' });
export const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });

export function addMetric(list, label, value) {
  const group = node('div');
  group.append(node('dt', label), node('dd', value));
  list.append(group);
}
