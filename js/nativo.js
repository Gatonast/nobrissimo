// Detalhes de aplicativo: tela de abertura, números que contam e esqueleto de carregamento.
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function splashDone() {
  const s = document.getElementById('splash');
  if (!s) return;
  s.classList.add('fim');
  setTimeout(() => s.remove(), 260);
}

export function skeleton(rows = 4) {
  const box = document.createElement('div');
  box.className = 'skel-page';
  box.setAttribute('aria-label', 'Carregando');
  box.innerHTML = '<div class="skel title"></div>' + '<div class="skel"></div>'.repeat(rows);
  return box;
}

// Qualquer elemento com data-num="chave" conta do valor anterior até o novo quando ele muda.
const last = new Map();
const NUMBER = /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/;

function count(el) {
  const key = el.dataset.num;
  const text = el.textContent;
  const match = text.match(NUMBER);
  if (!key || !match) return;
  const to = Number(match[0].replace(/\./g, '').replace(',', '.'));
  const from = last.get(key);
  last.set(key, to);
  if (from === undefined || from === to || still() || document.hidden) return;
  const decimals = (match[0].split(',')[1] || '').length;
  const head = text.slice(0, match.index);
  const tail = text.slice(match.index + match[0].length);
  const fmt = (v) => head + v.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + tail;
  const start = performance.now();
  const node = el.firstChild;
  if (!node || el.childNodes.length !== 1) return;
  const step = (now) => {
    const t = Math.min(1, (now - start) / 300);
    node.nodeValue = t === 1 ? text : fmt(from + (to - from) * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(step);
  };
  node.nodeValue = fmt(from);
  requestAnimationFrame(step);
}

let queued = false;
const seen = new WeakSet();
export function watchNumbers() {
  const scan = () => {
    queued = false;
    for (const el of document.querySelectorAll('[data-num]')) {
      if (seen.has(el) || el.closest('[hidden]')) continue;
      seen.add(el);
      count(el);
    }
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(scan);
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  scan();
}
