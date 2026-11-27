import { initChat } from './chat.js';
import { initFitness } from './fitness.js';
import { initSettings } from './settings.js';
import { initTimetable } from './timetable.js';

const views = ['chat', 'fitness', 'timetable', 'settings'];

function switchView(name) {
  const target = views.includes(name) ? name : 'chat';
  for (const view of views) {
    document.getElementById(`view-${view}`).classList.toggle('active', view === target);
  }
  for (const button of document.querySelectorAll('.nav-item')) {
    button.classList.toggle('active', button.dataset.view === target);
  }
  if (location.hash !== `#${target}`) history.replaceState(null, '', `#${target}`);
  if (target === 'chat') {
    setTimeout(() => document.getElementById('chat-input')?.focus(), 60);
  }
  window.scrollTo({ top: 0 });
}

async function boot() {
  document.querySelectorAll('.nav-item').forEach((button) => {
    button.addEventListener('click', () => switchView(button.dataset.view));
  });

  const results = await Promise.allSettled([initSettings(), initFitness(), initTimetable()]);
  for (const result of results) {
    if (result.status === 'rejected') console.error(result.reason);
  }

  initChat();
  switchView(location.hash.replace('#', ''));
}

window.addEventListener('hashchange', () => switchView(location.hash.replace('#', '')));

boot();