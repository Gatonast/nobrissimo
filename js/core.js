// Núcleo do front-end: API, DOM, modais, avisos, tempo real e utilidades.
export const S = {
  token: localStorage.getItem('tp_token') || '',
  user: null,
  boot: null,
  listeners: new Set(),
  global: new Set(),
  cleanups: [],
  es: null,
};

// ---------------------------------------------------------------- API
export async function api(path, { method, body } = {}) {
  method = method || (body !== undefined ? 'POST' : 'GET');
  let res;
  try {
    res = await fetch((window.NB_API || '') + '/api' + path, { // NB_API: só no cardápio hospedado no GitHub
      method,
      headers: { 'Content-Type': 'application/json', 'X-Token': S.token },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Sem conexão com o servidor');
  }
  let data = {};
  try { data = await res.json(); } catch { /* sem corpo */ }
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('tp:logout'));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  if (data.ifood_error) toast(data.ifood_error, 'bad'); // salvo aqui, mas o iFood não recebeu
  return data;
}
export const GET = (p) => api(p);
export const POST = (p, b = {}) => api(p, { method: 'POST', body: b });
export const PUT = (p, b = {}) => api(p, { method: 'PUT', body: b });
export const DEL = (p) => api(p, { method: 'DELETE' });

/** Executa uma ação mostrando erro como aviso. Retorna o resultado ou undefined. */
export async function run(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg, 'ok');
    return r;
  } catch (e) {
    toast(e.message || String(e), 'bad');
    return undefined;
  }
}

export async function reloadBoot() {
  S.boot = await GET('/bootstrap');
  return S.boot;
}

// ---------------------------------------------------------------- DOM
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs != null && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    kids.unshift(attrs);
    attrs = null;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
  return el;
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- formatação
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = (v) => BRL.format(Number(v) || 0);
export const num = (v, d = 2) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
export const pct = (v) => `${num(v, 1)}%`;
export const parseDT = (s) => (s ? new Date(String(s).replace(' ', 'T')) : null);
export const fTime = (s) => (s ? parseDT(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
export const fDate = (s) => (s ? new Date(String(s).slice(0, 10) + 'T12:00').toLocaleDateString('pt-BR') : '');
export const fDateTime = (s) => (s ? `${fDate(s)} ${fTime(s)}` : '');
export const minutesSince = (s) => (s ? Math.max(0, Math.floor((Date.now() - parseDT(s).getTime()) / 60000)) : 0);
export function elapsed(s) {
  const m = minutesSince(s);
  if (m < 60) return `${m} min`;
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}
export function isoDate(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
export const CHANNEL = { mesa: 'Mesa', balcao: 'Balcão', delivery: 'Delivery' };
export const STAGE = { novo: 'Novo', preparo: 'Em preparo', pronto: 'Pronto', saiu: 'Saiu p/ entrega', entregue: 'Concluído' };
export const KDSST = { novo: 'Na fila', preparo: 'Preparando', pronto: 'Pronto', entregue: 'Entregue' };
/** Mesas ficam escondidas enquanto não há salão. Mude para true quando abrir o restaurante físico. */
export const USE_TABLES = false;
export const ROLE ={ admin: 'Administrador', caixa: 'Caixa', garcom: 'Garçom', cozinha: 'Cozinha' };

export function orderTitle(o) {
  if (o.channel === 'mesa') return `Mesa ${o.table_number}${o.label ? ' · ' + o.label : ''}`;
  return `${CHANNEL[o.channel]} #${o.num}${o.customer_name ? ' · ' + o.customer_name : ''}`;
}

// ---------------------------------------------------------------- avisos e som
export function toast(msg, type = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + type }, msg);
  box.append(t);
  setTimeout(() => t.classList.add('out'), 4200);
  setTimeout(() => t.remove(), 4700);
}
let actx;
export function beep(times = 1, freq = 880) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.frequency.value = freq;
      o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime + i * 0.28;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.start(t); o.stop(t + 0.24);
    }
  } catch { /* sem áudio */ }
}

// Alarme de pedido novo: toque suave de três notas, repetido até alguém clicar em parar.
// O ciclo (toque + pausa, 3 s) vira um som em loop, que não falha com a aba em segundo plano.
let ringSrc;
let ringBuf;
const audio = () => { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); return actx; };
function ringBuffer() {
  if (ringBuf) return ringBuf;
  const sr = audio().sampleRate;
  ringBuf = audio().createBuffer(1, sr * 3, sr);
  const data = ringBuf.getChannelData(0);
  [[659.25, 0], [830.61, 0.18], [987.77, 0.36]].forEach(([freq, start]) => { // mi, sol#, si
    for (let i = Math.round(sr * start); i < data.length; i++) {
      const t = i / sr - start;
      const tone = Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(4 * Math.PI * freq * t);
      data[i] += 0.3 * tone * Math.min(1, t * 100) * Math.exp(-t * 3.5);
    }
  });
  return ringBuf;
}
/** O navegador só deixa tocar depois de um clique na página. Devolve true se o som está liberado. */
export function soundReady() {
  try { if (audio().state === 'suspended') audio().resume(); return audio().state === 'running'; } catch { return false; }
}
export function startAlarm() {
  try {
    soundReady();
    if (ringSrc) return;
    ringSrc = audio().createBufferSource();
    ringSrc.buffer = ringBuffer();
    ringSrc.loop = true;
    ringSrc.connect(audio().destination);
    ringSrc.start();
  } catch { /* sem áudio */ }
}
export function stopAlarm() {
  try { ringSrc?.stop(); } catch { /* já parado */ }
  ringSrc = null;
}
// ---------------------------------------------------------------- modais
export function modal({ title, body, actions = [], wide = false, onClose }) {
  const back = h('div', { class: 'modal-back' });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.className = 'modal-out'; // some com animação, já sem contar como janela aberta
    setTimeout(() => back.remove(), 190);
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'modal-head' }, h('h3', null, title),
      h('button', { class: 'icon-btn', onClick: close, 'aria-label': 'Fechar' }, '✕')),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('div', { class: 'modal-foot' },
      actions.map((a) => h('button', { class: 'btn ' + (a.class || ''), type: 'button', onClick: () => a.onClick(close) }, a.label))) : null);
  back.append(box);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  const first = box.querySelector('.modal-body input:not([type=checkbox]), .modal-body select, .modal-body textarea');
  if (first) setTimeout(() => first.focus(), 40);
  return { close, box };
}

export function confirmDialog(message, { ok = 'Confirmar', danger = false, title = 'Confirmar' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title,
      body: h('p', { class: 'confirm-msg' }, message),
      actions: [
        { label: 'Voltar', class: 'ghost', onClick: (c) => { done = true; c(); resolve(false); } },
        { label: ok, class: danger ? 'danger' : 'primary', onClick: (c) => { done = true; c(); resolve(true); } },
      ],
      onClose: () => { if (!done) resolve(false); },
    });
  });
}

/**
 * Formulário em modal. fields: [{name,label,type,options,required,step,min,placeholder,hint,half}]
 * type: text|number|money|select|textarea|checkbox|date|password|tel|section
 * onSubmit(values) pode lançar erro: o modal continua aberto e mostra o aviso.
 */
export function formModal({ title, fields, values = {}, submit = 'Salvar', onSubmit, wide, extra, intro }) {
  return new Promise((resolve) => {
    const form = h('form', { class: 'form' });
    if (intro) form.append(intro);
    const inputs = {};
    for (const f of fields) {
      if (f.type === 'section') { form.append(h('div', { class: 'form-section' }, f.label)); continue; }
      const v = values[f.name] ?? f.default ?? '';
      let inp;
      if (f.type === 'select') {
        inp = h('select', { name: f.name }, f.options.map(([val, lab]) => h('option', { value: val, selected: String(val) === String(v) }, lab)));
      } else if (f.type === 'textarea') {
        inp = h('textarea', { name: f.name, rows: 3, placeholder: f.placeholder || '' }, v);
      } else if (f.type === 'checkbox') {
        inp = h('input', { type: 'checkbox', name: f.name, checked: !!v });
      } else {
        const numeric = f.type === 'money' || f.type === 'number';
        inp = h('input', {
          name: f.name, type: numeric ? 'number' : f.type || 'text', value: v,
          step: f.step || (f.type === 'money' ? '0.01' : numeric ? 'any' : null), min: f.min,
          placeholder: f.placeholder || '', required: f.required, inputmode: numeric ? 'decimal' : null, autocomplete: 'off',
        });
      }
      inputs[f.name] = inp;
      if (f.onInput) inp.addEventListener('input', () => f.onInput(read(), inputs));
      form.append(f.type === 'checkbox'
        ? h('label', { class: 'check' }, inp, h('span', null, f.label))
        : h('label', { class: 'field' + (f.half ? ' half' : '') }, h('span', null, f.label), inp, f.hint ? h('small', null, f.hint) : null));
    }
    if (extra) form.append(extra);
    form.append(h('button', { type: 'submit', hidden: true }));
    function read() {
      const o = {};
      for (const f of fields) {
        if (f.type === 'section') continue;
        const el = inputs[f.name];
        if (f.type === 'checkbox') o[f.name] = el.checked;
        else if (f.type === 'money' || f.type === 'number') o[f.name] = el.value === '' ? null : Number(el.value);
        else o[f.name] = el.value.trim();
      }
      return o;
    }
    let m;
    let busy = false;
    const doSubmit = async () => {
      if (busy || !form.reportValidity()) return;
      busy = true;
      try {
        const r = await onSubmit(read(), inputs);
        resolve(r ?? true);
        m.close();
      } catch (e) {
        toast(e.message || String(e), 'bad');
      } finally { busy = false; }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); doSubmit(); });
    m = modal({
      title, body: form, wide,
      actions: [{ label: 'Cancelar', class: 'ghost', onClick: (c) => c() }, { label: submit, class: 'primary', onClick: doSubmit }],
      onClose: () => resolve(null),
    });
  });
}

// ---------------------------------------------------------------- componentes
export function tabs(items, active, onChange) {
  return h('div', { class: 'tabs', role: 'tablist' }, items.map(([id, label]) =>
    h('button', { class: 'tab' + (id === active ? ' on' : ''), role: 'tab', 'aria-selected': String(id === active), onClick: () => onChange(id) }, label)));
}

/** cols: [{label, key, render(row), class, align}] */
export function table(cols, data, { empty = 'Nada por aqui ainda.', onRow, foot } = {}) {
  if (!data.length) return h('div', { class: 'empty' }, empty);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, cols.map((c) => h('th', { class: c.align === 'right' ? 'r' : '' }, c.label)))),
    h('tbody', null, data.map((r) => h('tr', { class: onRow ? 'click' : '', onClick: onRow ? () => onRow(r) : null },
      cols.map((c) => h('td', { class: (c.align === 'right' ? 'r ' : '') + (c.class || ''), 'data-label': c.label || null }, c.render ? c.render(r) : r[c.key]))))),
    foot ? h('tfoot', null, h('tr', null, foot.map((f) => h('td', { class: 'r' }, f)))) : null));
}

export function kpi(label, value, sub, tone = '') {
  return h('div', { class: 'kpi ' + tone }, h('div', { class: 'kpi-label' }, label), h('div', { class: 'kpi-value', 'data-num': 'kpi:' + label }, value), sub ? h('div', { class: 'kpi-sub' }, sub) : null);
}

export function badge(text, tone = '') {
  return h('span', { class: 'badge ' + tone }, text);
}

/** Gráfico de barras simples em SVG. data: [{label, value, hint}] */
export function barChart(data, { height = 170, fmt = (v) => v, tone = 'brand' } = {}) {
  const n = Math.max(data.length, 1);
  const W = Math.max(n * 30, 320);
  const H = height;
  const pad = { t: 14, b: 24, l: 4, r: 4 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const bw = (W - pad.l - pad.r) / n;
  const every = n > 16 ? Math.ceil(n / 12) : 1;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg ${tone}" preserveAspectRatio="none" role="img">`;
  data.forEach((d, i) => {
    const bh = ((H - pad.t - pad.b) * d.value) / max;
    const x = pad.l + i * bw + bw * 0.15;
    const y = H - pad.b - bh;
    s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(bh, d.value ? 2 : 0).toFixed(1)}" rx="3"><title>${esc(d.hint || d.label)}: ${esc(fmt(d.value))}</title></rect>`;
    if (i % every === 0) s += `<text x="${(x + bw * 0.35).toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(d.label)}</text>`;
  });
  s += '</svg>';
  return h('div', { class: 'chart', html: s });
}

export function downloadCSV(filename, header, data) {
  const line = (arr) => arr.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';');
  const csv = '﻿' + [line(header), ...data.map(line)].join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: filename });
  document.body.append(a); a.click(); a.remove();
}

/** Período: hoje | 7d | 30d | mes | personalizado */
export function periodPicker(state, onChange) {
  const t = isoDate();
  const presets = [
    ['hoje', 'Hoje', t, t],
    ['ontem', 'Ontem', addDays(t, -1), addDays(t, -1)],
    ['7d', '7 dias', addDays(t, -6), t],
    ['30d', '30 dias', addDays(t, -29), t],
    ['mes', 'Este mês', t.slice(0, 8) + '01', t],
  ];
  const from = h('input', { type: 'date', value: state.from });
  const to = h('input', { type: 'date', value: state.to });
  const apply = () => { if (from.value && to.value) onChange({ preset: 'custom', from: from.value, to: to.value }); };
  from.addEventListener('change', apply);
  to.addEventListener('change', apply);
  return h('div', { class: 'period' },
    h('div', { class: 'seg' }, presets.map(([id, label, f, tt]) => h('button', { class: state.preset === id ? 'on' : '', onClick: () => onChange({ preset: id, from: f, to: tt }) }, label))),
    h('div', { class: 'period-custom' }, from, h('span', null, 'até'), to));
}

// ---------------------------------------------------------------- tempo real
export function live(kinds, fn, delay = 200) {
  let t;
  const l = (e) => {
    if (!kinds.includes(e.kind)) return;
    clearTimeout(t);
    t = setTimeout(() => fn(e), delay);
  };
  S.listeners.add(l);
  return l;
}
export function onLeave(fn) { S.cleanups.push(fn); }

export function connectEvents() {
  if (S.es) S.es.close();
  S.es = new EventSource('/api/events?token=' + encodeURIComponent(S.token));
  S.es.onmessage = (m) => {
    let e;
    try { e = JSON.parse(m.data); } catch { return; }
    for (const g of S.global) { try { g(e); } catch (err) { console.error(err); } }
    for (const l of [...S.listeners]) { try { l(e); } catch (err) { console.error(err); } }
  };
}
export function disconnectEvents() { if (S.es) { S.es.close(); S.es = null; } }

// ---------------------------------------------------------------- impressão (cupom 80mm)
export function printReceipt(o, { kitchen = false } = {}) {
  const st = S.boot?.settings || {};
  const items = o.items.filter((i) => !i.canceled);
  const area = document.getElementById('print-area');
  const line = (a, b) => `<div class="pl"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
  let html = `<div class="p-center"><b>${esc(st.name || '')}</b><br>${esc(st.address || '')}<br>${esc(st.phone || '')}</div><hr>`;
  html += `<div><b>${esc(orderTitle(o))}</b><br>Pedido nº ${o.num} · ${fDateTime(o.created_at)}</div>`;
  if (o.channel === 'delivery') html += `<div>${esc(o.customer_phone || '')}<br>${esc(o.address || '')}${o.zone_name ? ' - ' + esc(o.zone_name) : ''}</div>`;
  html += '<hr>';
  for (const i of items) {
    html += kitchen ? `<div class="pl"><span><b>${num(i.qty)}x</b> ${esc(i.name)}</span></div>` : line(`${num(i.qty)}x ${i.name}`, brl(i.price * i.qty));
    if (i.notes) html += `<div class="p-note">  ${esc(i.notes)}</div>`;
  }
  if (!kitchen) {
    html += '<hr>' + line('Subtotal', brl(o.subtotal));
    if (o.service) html += line(`Serviço (${num(o.service_pct)}%)`, brl(o.service));
    if (o.delivery_fee) html += line('Taxa de entrega', brl(o.delivery_fee));
    if (o.discount) html += line('Desconto', '-' + brl(o.discount));
    html += `<div class="pl big"><span>TOTAL</span><span>${brl(o.total)}</span></div>`;
    for (const p of o.payments || []) html += line(p.method_name, brl(p.amount));
    if (o.remaining > 0.009) html += line('A pagar', brl(o.remaining));
    html += '<hr><div class="p-center">Não é documento fiscal</div>';
  }
  area.innerHTML = html;
  window.print();
}
