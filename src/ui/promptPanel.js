// @ts-check
// Archive view: scrollable panel with the prompt text behind the active game version (src/data/prompts/v<N>.md, lazy-loaded).

const PROMPTS = import.meta.glob('../data/prompts/v*.md', { query: '?raw', import: 'default' });

/** Prompt text for a version, or null if none exists. @param {number} v @returns {Promise<string|null>} */
export async function loadPromptText(v) {
  const load = PROMPTS[`../data/prompts/v${v}.md`];
  return load ? String(await load()) : null;
}

/** Plain-text blocks: markdown headings become heading blocks, everything else stays as text. @param {string} text */
export function parsePromptBlocks(text) {
  /** @type {{kind:'h'|'p', level?:number, text:string}[]} */
  const out = [];
  let para = [];
  const flush = () => { if (para.length) { out.push({ kind: 'p', text: para.join('\n') }); para = []; } };
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const m = /^(#{1,6})\s+(.*)$/.exec(line);
    if (m) { flush(); out.push({ kind: 'h', level: m[1].length, text: m[2] }); } else if (!line.trim()) flush();
    else para.push(line);
  }
  flush();
  return out;
}

/**
 * @param {{version:number, host:HTMLElement, returnFocus?:HTMLElement|null, label?:string}} o
 * @returns {Promise<{close:()=>void}>}
 */
export async function openPromptPanel(o) {
  const text = (await loadPromptText(o.version)) ?? '';
  const back = document.createElement('div');
  back.className = 'hb-prompt-backdrop';
  const panel = document.createElement('div');
  panel.className = 'hb-prompt-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', `${o.label ?? 'Prompt'} v${o.version}`);
  panel.tabIndex = 0;
  const title = document.createElement('h2');
  title.className = 'hb-prompt-title';
  title.textContent = `v${o.version}`;
  panel.appendChild(title);
  const blocks = text ? parsePromptBlocks(text) : [{ kind: /** @type {'p'} */ ('p'), text: '(no prompt text for this version)' }];
  for (const b of blocks) {
    const el = document.createElement(b.kind === 'h' ? 'h3' : 'p');
    el.textContent = b.text;
    if (b.kind === 'h') el.className = `hb-prompt-h hb-prompt-h${Math.min(b.level ?? 1, 3)}`;
    panel.appendChild(el);
  }
  back.appendChild(panel);
  o.host.appendChild(back);
  panel.focus();

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    back.remove();
    o.returnFocus?.focus?.();
  }
  /** @param {KeyboardEvent} e */
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') { e.preventDefault(); panel.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  // a press anywhere outside the text closes; presses inside (select, scroll) do not
  back.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === back) close(); });
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  return { close };
}
