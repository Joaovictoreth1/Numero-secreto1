import { drawSecret } from './deck.js';
import { makeRecord, mergeRecords } from './records.js';
import { describeAction, describeCandidates } from './replay.js';
import {
  applyGuess, applyHint, dailySecret, hintAvailability, hintNames, levels,
  newRound, nextCandidate, parseGuess, utcDay,
} from './rules.js';
import { byId, confirmAction, drawCandidates, node } from './ui.js';

const errorText = {
  range: 'Use um número inteiro no intervalo da dificuldade.',
  repeated: 'Esse número já foi tentado.',
  excluded: 'Esse número já foi descartado pelos sinais anteriores.',
  finished: 'Esta rodada terminou.',
  redundant: 'Esta pista não reduziria os candidatos.',
  used: 'Esta pista já foi usada na rodada.',
  budget: 'Não há mais pistas disponíveis nesta rodada.',
};

function endMessage(round) {
  if (round.outcome === 'won') return 'Acertou em ' + round.attempts + (round.attempts === 1 ? ' palpite!' : ' palpites!');
  if (round.outcome === 'lost') return 'Fim dos palpites. O número era ' + round.secret + '.';
  return '';
}

export function mountPlay(state, save, transact) {
  const settings = byId('settings');
  const guessForm = byId('guess-form');
  const input = byId('guess');
  const feedback = byId('announcement');
  const restart = byId('restart');
  const hints = [...document.querySelectorAll('[data-hint]')];
  const setMessage = (message) => { feedback.textContent = message; };

  function updatePlay(action) {
    input.readOnly = true;
    transact(() => {
      input.readOnly = false;
      action();
    });
  }

  function render() {
    const round = state.active;
    const level = levels[round.level];
    const playing = round.outcome === 'playing';
    byId('round-label').textContent = level.name + ' / ' + (round.day ? 'Diário · ' + round.day : 'Livre');
    byId('range').textContent = 'Inteiro de 1 a ' + level.max + '. Só candidatos ainda possíveis contam.';
    byId('budget').textContent = round.attempts + ' de ' + level.limit + ' palpites';
    byId('hint-budget').textContent = (level.hints - round.used.length) + ' de ' + level.hints + ' pistas disponíveis.';
    guessForm.querySelector('button').disabled = !playing;
    input.disabled = !playing;
    restart.hidden = playing;
    byId('turn-empty').hidden = round.actions.length > 0;
    byId('turn-log').replaceChildren(...round.actions.map((action) => node('li', describeAction(action))));
    byId('candidate-summary').textContent = describeCandidates(round.candidates);
    byId('candidate-list').textContent = round.candidates.join(', ');
    drawCandidates(byId('candidate-map'), level.max, round.candidates);
    for (const button of hints) {
      const denied = hintAvailability(round, button.dataset.hint);
      button.setAttribute('aria-disabled', String(Boolean(denied)));
      button.textContent = hintNames[button.dataset.hint] + (denied === 'used' ? ' · usada' : '');
    }
  }

  function select(level, mode, focus) {
    const current = state.active;
    const day = mode === 'daily' ? utcDay() : null;
    const existing = day && state.records.find(({ round }) => round.day === day && round.level === level);
    if (day && current?.day === day && current.level === level && current.outcome === 'playing') {
      setMessage('O desafio de hoje já está em andamento.');
      if (focus) input.focus();
      return;
    }
    state.level = level;
    state.mode = mode;
    settings.elements.level.value = level;
    settings.elements.mode.value = mode;
    const draft = day && state.dailyDrafts[level]?.day === day ? state.dailyDrafts[level] : null;
    if (day) {
      state.active = existing?.round ?? draft ?? newRound(level, dailySecret(day, level), day);
    } else {
      const { secret, deck } = drawSecret(level, state.decks);
      state.decks[level] = deck;
      state.active = newRound(level, secret);
    }
    input.value = '';
    input.removeAttribute('aria-invalid');
    setMessage(existing ? 'Desafio de hoje já registrado. ' + endMessage(state.active)
      : draft ? 'Desafio de hoje retomado. ' + describeCandidates(draft.candidates)
      : 'Rodada iniciada. Escolha um número de 1 a ' + levels[level].max + '.');
    render();
    save();
    if (focus) (existing ? restart : input).focus();
  }

  function request(level, mode) {
    const round = state.active;
    const continuation = mode === 'daily' && round.day === utcDay() && round.level === level;
    if (round.outcome === 'playing' && round.actions.length && !continuation) {
      const message = round.day ? 'O desafio fica salvo para continuar no mesmo dia UTC.'
        : 'Os sinais da rodada livre em andamento não entram no histórico.';
      confirmAction('Trocar de rodada?', message, () => {
        updatePlay(() => select(level, mode, true));
      });
      return;
    }
    select(level, mode, true);
  }

  function commit(result, fromHint = false) {
    if (result.error) {
      setMessage(errorText[result.error] ?? 'Pista indisponível.');
      if (!fromHint) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
      }
      return;
    }
    state.active = result.round;
    const ending = endMessage(result.round);
    if (result.round.day) {
      if (ending) delete state.dailyDrafts[result.round.level];
      else state.dailyDrafts[result.round.level] = result.round;
    }
    if (ending) {
      const id = globalThis.crypto?.randomUUID?.()
        ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      state.records = mergeRecords(state.records, [makeRecord(id, Date.now(), result.round)]);
    }
    if (!fromHint) input.value = '';
    input.removeAttribute('aria-invalid');
    setMessage((result.action.result === 'correct' ? '' : describeAction(result.action) + ' ') +
      (ending || describeCandidates(result.round.candidates)));
    render();
    save();
    if (ending) restart.focus();
    else if (!fromHint) input.focus();
  }

  function syncDaily() {
    const round = state.active;
    if (!round?.day || round.outcome !== 'playing') return;
    const existing = state.records.find(({ round: saved }) => saved.day === round.day && saved.level === round.level);
    if (!existing) return;
    const restoreFocus = guessForm.contains(document.activeElement);
    state.active = existing.round;
    delete state.dailyDrafts[round.level];
    input.value = '';
    input.removeAttribute('aria-invalid');
    setMessage('Desafio de hoje já registrado. ' + endMessage(state.active));
    render();
    if (restoreFocus) restart.focus();
  }

  settings.elements.level.value = state.level;
  settings.elements.mode.value = state.mode;
  settings.addEventListener('submit', (event) => {
    event.preventDefault();
    const { level, mode } = settings.elements;
    const selection = [level.value, mode.value];
    updatePlay(() => request(...selection));
  });
  restart.addEventListener('click', () => updatePlay(() => request(state.active.level, 'free')));
  guessForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (input.readOnly) return;
    const value = input.value;
    updatePlay(() => {
      if (state.active.outcome !== 'playing') return;
      commit(applyGuess(state.active, parseGuess(value, levels[state.active.level].max)));
    });
  });
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
  input.addEventListener('keydown', (event) => {
    if (input.readOnly) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const items = state.active.candidates;
    const increase = event.key === 'ArrowUp';
    const current = parseGuess(input.value, levels[state.active.level].max);
    input.value = nextCandidate(items, current ?? (increase ? 0 : Infinity), increase ? 1 : -1);
    input.removeAttribute('aria-invalid');
  });
  for (const button of hints) {
    button.addEventListener('click', () => transact(() => {
      if (state.active.outcome === 'playing') commit(applyHint(state.active, button.dataset.hint), true);
    }));
  }
  function start() {
    if (!state.active) select(state.level, state.mode, false);
    else {
      render();
      if (state.active.actions.length) setMessage(endMessage(state.active) || 'Rodada retomada. ' + describeCandidates(state.active.candidates));
    }
    byId('interactive').hidden = false;
  }
  return { syncDaily, start };
}
