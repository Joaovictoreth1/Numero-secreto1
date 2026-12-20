import { mountJournal } from './game/journal.js';
import { mountLab } from './game/lab.js';
import { mountPlay } from './game/play.js';
import { load, localBackend, persist, storageKey } from './game/records.js';
import { byId } from './game/ui.js';

let backend = localBackend(window);
const state = load(backend);

const renderJournal = mountJournal(state, save, transact);
let displayedRecords = state.records;

function refreshJournal() {
  if (displayedRecords !== state.records) {
    displayedRecords = state.records;
    renderJournal();
  }
}

function save() {
  syncDaily();
  if (!persist(backend, state)) backend = null;
  byId('storage-status').textContent = backend ? '' :
    'Armazenamento indisponível: o diário e a rodada valem só nesta aba.';
  refreshJournal();
}

function refreshSharedResults(readDrafts = false) {
  if (!backend) return;
  const { records, dailyDrafts } = load(backend, state);
  if (JSON.stringify(records) !== JSON.stringify(state.records)) state.records = records;
  if (readDrafts) state.dailyDrafts = dailyDrafts;
  syncDaily();
  refreshJournal();
}

function transact(action) {
  const run = () => {
    refreshSharedResults(true);
    action();
  };
  if (backend && navigator.locks) navigator.locks.request(storageKey, run);
  else run();
}

const { syncDaily, start } = mountPlay(state, save, transact);
window.addEventListener('storage', (event) => {
  if (event.storageArea === backend && (event.key === storageKey || event.key === null)) refreshSharedResults();
});
transact(start);
renderJournal();

const lab = byId('lab');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (target === lab.parentElement) mountLab();
      if (target.matches('[data-reveal]') && !motion.matches) target.classList.add('revealed');
      if (target.matches('[data-scene]') && !motion.matches) {
        const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 150));
        idle(async () => {
          if (motion.matches) return;
          try {
            const { mountScene } = await import('./game/scene.js');
            if (!motion.matches) mountScene(target);
          } catch {
            // Keep the static local scene.
          }
        }, { timeout: 1200 });
      }
    }
  }, { rootMargin: '60px' });
  for (const target of document.querySelectorAll('[data-scene], [data-reveal]')) observer.observe(target);
} else {
  mountLab();
}
