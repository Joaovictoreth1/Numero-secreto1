import { mountJournal } from './game/journal.js';
import { mountLab } from './game/lab.js';
import { mountPlay } from './game/play.js';
import { load, localBackend, persist } from './game/records.js';
import { byId } from './game/ui.js';

const backend = localBackend(window);
const state = load(backend);

const renderJournal = mountJournal(state, save);
let displayedRecords = state.records;

function save() {
  byId('storage-status').textContent = persist(backend, state) ? '' :
    'Armazenamento indisponível: o diário e a rodada valem só nesta aba.';
  if (displayedRecords !== state.records) {
    displayedRecords = state.records;
    renderJournal();
  }
}

mountPlay(state, save);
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
