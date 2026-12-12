// Dev panel entry. Dynamically imported from src/main.js only when the dev gate passes (CLAUDE.md §12b).
// The vendored template engine is a classic script: its functions must stay global for inline onclick handlers and for haubauPanel.js.
import './devpanel.css';
import markup from './devpanel.markup.html?raw';
import engineSource from './devpanel.js?raw';
import { installHaubauPanel } from './haubauPanel.js';

let started = false;

export function startDevPanel() {
  if (started) return;
  started = true;
  window.__haubauDevAllowed = true;
  document.documentElement.classList.add('dev-mode');
  document.body.insertAdjacentHTML('beforeend', markup);
  installHaubauPanel();
  const script = document.createElement('script');
  script.textContent = `${engineSource}\n//# sourceURL=haubau-devpanel-engine.js`;
  document.head.appendChild(script);
}
