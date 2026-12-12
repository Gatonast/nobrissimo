// Cardápio online de delivery da Nobríssimo Burger. O pedido cai direto no sistema (quadro de delivery e cozinha).
import { h, clear, GET, POST, brl, toast } from './core.js';
import { splashDone, skeleton, watchNumbers } from './nativo.js';

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const root = document.getElementById('loja');

let store;
let cart = load('nb_cart', []);
let cust = load('nb_cust', { name: '', phone: '', street: '', number: '', complement: '', neighborhood: '', reference: '', zone_id: '' });
let last = load('nb_last', null); // { id, phone, num } do último pedido, para acompanhar
let pollTimer;
let onScroll;

const byId = (id) => store.products.find((p) => p.id === id) || store.extras.find((p) => p.id === id);
const unit = (l) => { const p = byId(l.product_id); return p.price + l.extras.reduce((s, x) => s + byId(x).price, 0); };
const subtotal = () => cart.reduce((s, l) => s + unit(l) * l.qty, 0);
const count = () => cart.reduce((s, l) => s + l.qty, 0);
const persist = () => save('nb_cart', cart);
const sameLine = (a, b) => a.product_id === b.product_id && a.notes === b.notes
  && JSON.stringify(a.drinks) === JSON.stringify(b.drinks) && JSON.stringify([...a.extras].sort()) === JSON.stringify([...b.extras].sort());
const describe = (l) => [
  ...l.drinks.map((d) => byId(d).name),
  ...[...new Set(l.extras)].map((x) => `+ ${l.extras.filter((e) => e === x).length}x ${byId(x).name}`),
  l.notes ? `Obs: ${l.notes}` : '',
].filter(Boolean).join(' · ');

// foto do produto; sem foto cadastrada mostra uma ilustração provisória
// BASE = pasta onde a página está (vazio no sistema; "/nobrissimo" no GitHub). NB_API = endereço do sistema quando a página está no GitHub.
const BASE = window.NB_BASE || '';
const NOBRE = document.documentElement.classList.contains('nobre'); // visual limpo (GitHub e /cardapio do sistema)
const photo = (p) => (p.image ? BASE + '/uploads/' + p.image
  : BASE + '/img/' + (p.kind === 'bebida' ? 'ph-drink.svg' : p.kind === 'side' ? 'ph-fries.svg' : p.drinks >= 2 ? 'ph-casal.svg' : p.drinks === 1 ? 'ph-combo.svg' : 'ph-burger.svg'));
const img = (p) => {
  const el = h('img', { src: photo(p), alt: p.name, loading: 'lazy' });
  // foto nova que ainda não foi copiada para o GitHub: busca direto no sistema
  if (p.image && window.NB_API) el.addEventListener('error', () => { if (!el.dataset.tried) { el.dataset.tried = 1; el.src = window.NB_API + '/uploads/' + p.image; } });
  return el;
};

const ICON = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>',
  orders: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 016 0v2"/></svg>',
};

// Tema: Automático (segue o celular), Claro ou Escuro
const THEMES = [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
function themeButton() {
  return h('button', { type: 'button', class: 'tema-btn', 'aria-label': 'Tema claro ou escuro', onClick: themeSheet },
    h('span', { html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z"/></svg>' }));
}
function themeSheet() {
  const opts = h('div', { class: 'opts' });
  const draw = () => clear(opts, THEMES.map(([v, label]) => h('button', {
    type: 'button', class: 'opt' + (window.NBTheme.get() === v ? ' on' : ''), onClick: () => { window.NBTheme.set(v); draw(); },
  }, label)));
  draw();
  const back = sheet(
    h('div', { class: 'sheet-head' }, h('h2', null, 'Aparência'), h('button', { class: 'x', onClick: () => back.remove(), 'aria-label': 'Fechar' }, '✕')),
    opts,
    h('p', { class: 'muted' }, 'Automático acompanha o tema do seu celular.'));
}

async function init() {
  const loading = root.querySelector('.loading');
  if (loading) { const s = skeleton(5); s.classList.add('wrap'); loading.replaceWith(s); }
  splashDone();
  try {
    store = await GET('/public/store');
  } catch (e) {
    // página do GitHub com o sistema desligado: mostra o último cardápio salvo e o pedido vai só pelo WhatsApp
    if (window.NB_BASE === undefined) return clear(root, h('div', { class: 'msg' }, h('h2', null, 'Ops'), h('p', null, e.message)));
    try {
      store = await (await fetch(BASE + '/store.json', { cache: 'no-store' })).json();
      store.offline = true;
      store.open = true;
    } catch {
      return clear(root, h('div', { class: 'msg' }, h('h2', null, 'Ops'), h('p', null, 'Não foi possível carregar o cardápio. Chame no WhatsApp.')));
    }
  }
  document.title = `${store.name} — Cardápio`;
  cart = cart.filter((l) => byId(l.product_id) && l.drinks.every(byId) && l.extras.every(byId)); // some o que saiu do cardápio
  persist();
  paint();
  watchNumbers();
  root.classList.add('entrando'); // itens entram em cascata só na primeira vez
  setTimeout(() => root.classList.remove('entrando'), 450);
  const add = new URLSearchParams(location.search).get('add'); // vindo da página do GitHub: abre o item direto
  if (add) {
    history.replaceState(null, '', location.pathname);
    const p = byId(+add);
    if (p) pick(p);
  }
  if (last) trackStatus();
}

function paint() {
  const cats = store.categories;
  const n = count();
  const tabs = h('nav', { class: 'tabs' }, cats.map((c, i) => h('button', {
    class: 'tab' + (i === 0 ? ' on' : ''), 'data-cat': c.id,
    onClick: () => document.getElementById('cat-' + c.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
  }, c.name)));
  const featured = store.products.filter((p) => p.featured);
  const minFee = store.zones.length ? Math.min(...store.zones.map((z) => z.fee)) : null;
  const phoneDigits = String(store.phone || '').replace(/\D/g, '');
  const rows = [
    h('div', { class: 'srow' }, h('span', { class: store.open ? 'ok' : 'mut' }, store.open ? 'Aberto agora' : 'Fechado no momento',
      store.open && store.eta_delivery ? h('span', { class: 'mut' }, ` · ${String(store.eta_delivery).replace('-', '–')} min`) : null),
      h('span', { class: 'mut' }, minFee === null ? 'Taxa de entrega a combinar' : `Entrega a partir de ${brl(minFee)}`)),
    store.phone ? h('div', { class: 'srow click', onClick: () => { if (phoneDigits) location.href = 'https://wa.me/55' + phoneDigits; } },
      h('span', null, h('b', null, 'WhatsApp'), ' ', h('span', { class: 'mut' }, store.phone)), h('span', { class: 'go' }, '›')) : null,
  ];
  // visual "nobre" (página do GitHub): cabeçalho sóbrio, sem capa nem ilustrações; o do sistema mantém a capa
  const head = NOBRE
    ? h('header', { class: 'nb-head' },
      h('div', { class: 'wrap' }, themeButton(),
        h('h1', { class: 'brand' }, 'Nobríssimo ', h('em', null, 'Burger')),
        h('p', { class: 'sub' }, 'Hambúrguer artesanal · entrega e retirada'),
        h('hr', { class: 'rule' }), rows),
      h('div', { id: 'track', class: 'wrap' }))
    : h('header', null,
      h('div', { class: 'cover' },
        h('div', { class: 'cover-t' }, 'Nobríssimo', h('span', null, 'Burger'), h('small', null, 'HAMBÚRGUER ARTESANAL')),
        h('div', { class: 'cover-art' }, ['ph-burger', 'ph-combo', 'ph-fries'].map((n) => h('img', { src: `${BASE}/img/${n}.svg`, alt: '' }))),
        h('span', { class: 'tag' }, h('i', { class: 'dot' + (store.open ? '' : ' off') }), store.open ? 'Aberto' : 'Fechado')),
      h('div', { class: 'store' },
        h('div', { class: 'logo' }, 'NB'),
        h('h1', null, store.name || 'Nobríssimo Burger'),
        h('div', { class: 'sub' }, 'Hambúrguer artesanal · Delivery e retirada'),
        rows),
      h('div', { id: 'track' }));
  clear(root,
    NOBRE ? h('div', { class: 'mini-head' }, h('div', { class: 'wrap' },
      h('b', { onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, 'Nobríssimo ', h('em', null, 'Burger')), themeButton())) : null,
    head,
    h('main', { class: 'wrap' },
      featured.length && !NOBRE ? h('section', null, h('h2', { class: 'sec-title' }, 'Destaques'),
        h('div', { class: 'hl' }, featured.map((p) => h('div', { class: 'hl-item', onClick: () => pick(p) },
          h('div', { class: 'hl-img' }, img(p)), h('span', { class: 'price' }, brl(p.price)), h('div', { class: 'nm' }, p.name))))) : null),
    tabs,
    h('main', { class: 'wrap' },
      cats.map((c) => h('section', { class: 'cat', id: 'cat-' + c.id },
        h('h2', null, c.name),
        h('div', { class: 'grid' }, store.products.filter((p) => p.category_id === c.id).map(card)))),
      h('p', { class: 'foot' }, h('b', null, '@Nobrissimoburger'), h('br'), store.phone || '')),
    n && store.open ? h('div', { class: 'bar' }, h('button', { onClick: openCart }, h('span', { 'data-num': 'sacola-qtd' }, `Ver sacola (${n})`), h('b', { 'data-num': 'sacola' }, brl(subtotal())))) : null,
    h('div', { class: 'nav' }, h('div', { class: 'nav-in' },
      h('button', { class: 'on', onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, h('span', { html: ICON.home }), 'Início'),
      h('button', { onClick: () => (status ? showTrack() : toast('Você ainda não fez nenhum pedido')) }, h('span', { html: ICON.orders }), 'Pedidos'),
      h('button', { onClick: () => (n ? openCart() : toast('Sua sacola está vazia')) }, h('span', { html: ICON.bag }), 'Sacola', n ? h('i', { class: 'badge' }, n) : null))));
  paintTrack();
  // destaca a aba da categoria que está na tela
  if (onScroll) window.removeEventListener('scroll', onScroll);
  onScroll = () => {
    // cabeçalho grande saiu da tela: entra o cabeçalho compacto
    document.body.classList.toggle('rolou', NOBRE && tabs.getBoundingClientRect().top <= 52);
    let cur = cats[0]?.id;
    for (const c of cats) if (document.getElementById('cat-' + c.id).getBoundingClientRect().top <= 140) cur = c.id;
    tabs.querySelectorAll('.tab').forEach((b) => {
      const on = Number(b.dataset.cat) === cur;
      b.classList.toggle('on', on);
      if (on && tabs.scrollWidth > tabs.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

const pick = (p) => store.open && (p.kind !== 'main' ? quickAdd(p) : openProduct(p)); // bebida e acompanhamento entram direto

function card(p) {
  const inCart = cart.filter((l) => l.product_id === p.id).reduce((s, l) => s + l.qty, 0);
  return h('div', { class: 'prod nobre-item', onClick: () => pick(p) },
    h('div', { class: 'prod-info' }, h('b', null, p.name), p.description ? h('p', null, p.description) : null, h('span', { class: 'price' }, brl(p.price))),
    h('div', { class: 'pimg' }, img(p),
      store.open ? h('button', { class: 'add' + (inCart ? ' has' : ''), 'aria-label': `Adicionar ${p.name}` }, inCart || '+') : null));
}

function addLine(line) {
  const same = cart.find((l) => sameLine(l, line));
  if (same) same.qty += line.qty; else cart.push(line);
  persist();
  paint();
}
function quickAdd(p) { addLine({ product_id: p.id, qty: 1, notes: '', drinks: [], extras: [] }); toast(`${p.name} na sacola`); }

// ---------------------------------------------------------------- folha do produto
function sheet(...content) {
  const back = h('div', { class: 'back' });
  back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
  back.append(h('div', { class: 'sheet' }, content));
  back.remove = () => { // fecha deslizando para baixo
    back.classList.add('out');
    setTimeout(() => Element.prototype.remove.call(back), 210);
  };
  document.body.append(back);
  return back;
}

function openProduct(p) {
  const drinks = Array(p.drinks).fill(null);
  const extras = {}; // id -> quantidade
  let qty = 1;
  const notes = h('input', { type: 'text', maxlength: 150, placeholder: 'Ex.: sem cebola, ponto da carne…' });
  const addBtn = h('button', { class: 'btn primary' });
  const body = h('div', { style: { display: 'grid', gap: '16px' } });
  const back = sheet(
    h('div', { class: 'shero' }, img(p), h('button', { class: 'x', onClick: () => back.remove(), 'aria-label': 'Fechar' }, '✕')),
    h('div', { class: 'sheet-head' }, h('div', null, h('h2', null, p.name), p.description ? h('p', null, p.description) : null, h('b', { style: { display: 'block', marginTop: '6px' } }, brl(p.price)))),
    body);
  const drinkList = store.products.filter((x) => x.kind === 'bebida');
  const total = () => (p.price + Object.entries(extras).reduce((s, [id, k]) => s + byId(Number(id)).price * k, 0)) * qty;
  const ready = () => drinks.every(Boolean);
  const draw = () => {
    clear(body,
      p.drinks ? drinks.map((sel, i) => h('div', { class: 'group' },
        h('h3', null, p.drinks > 1 ? `Bebida ${i + 1}` : 'Escolha sua bebida', h('em', null, 'Obrigatório')),
        h('div', { class: 'opts' }, drinkList.map((d) => h('button', { type: 'button', class: 'opt' + (sel === d.id ? ' on' : ''), onClick: () => { drinks[i] = d.id; draw(); } }, d.name))))) : null,
      p.kind === 'main' && store.extras.length ? h('div', { class: 'group' }, h('h3', null, 'Quer turbinar?', h('em', { class: 'opt-l' }, 'Opcional')),
        store.extras.map((x) => h('div', { class: 'extra' },
          h('div', null, h('b', null, x.name), h('br'), h('small', null, `+ ${brl(x.price)}`)),
          h('div', { class: 'step' },
            h('button', { type: 'button', onClick: () => { extras[x.id] = Math.max(0, (extras[x.id] || 0) - 1); draw(); } }, '−'),
            h('span', null, extras[x.id] || 0),
            h('button', { type: 'button', onClick: () => { extras[x.id] = Math.min(4, (extras[x.id] || 0) + 1); draw(); } }, '+'))))) : null,
      h('label', { class: 'field' }, h('span', null, 'Observação'), notes),
      h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } },
        h('div', { class: 'step' },
          h('button', { type: 'button', onClick: () => { qty = Math.max(1, qty - 1); draw(); } }, '−'), h('span', null, qty),
          h('button', { type: 'button', onClick: () => { qty = Math.min(20, qty + 1); draw(); } }, '+')),
        Object.assign(addBtn, { disabled: !ready(), textContent: ready() ? `Adicionar · ${brl(total())}` : 'Escolha a bebida', onclick: () => {
          addLine({ product_id: p.id, qty, notes: notes.value.trim(), drinks: [...drinks], extras: Object.entries(extras).flatMap(([id, k]) => Array(k).fill(Number(id))) });
          back.remove();
          toast(`${p.name} na sacola`);
        } })));
    addBtn.style.flex = '1';
  };
  draw();
}

// ---------------------------------------------------------------- sacola e finalização
function openCart() {
  const content = h('div', { style: { display: 'grid', gap: '14px' } });
  const back = sheet(content);
  const close = () => { back.remove(); paint(); };
  const drawCart = () => {
    if (!cart.length) return close();
    clear(content,
      h('div', { class: 'sheet-head' }, h('h2', null, 'Sua sacola'), h('button', { class: 'x', onClick: close, 'aria-label': 'Fechar' }, '✕')),
      cart.map((l) => h('div', { class: 'line' },
        h('div', { class: 'step' },
          h('button', { onClick: () => { l.qty -= 1; if (l.qty <= 0) cart.splice(cart.indexOf(l), 1); persist(); drawCart(); } }, '−'), h('span', null, l.qty),
          h('button', { onClick: () => { l.qty = Math.min(20, l.qty + 1); persist(); drawCart(); } }, '+')),
        h('div', { class: 'info' }, h('b', null, byId(l.product_id).name), describe(l) ? h('small', null, describe(l)) : null),
        h('b', null, brl(unit(l) * l.qty)))),
      h('div', { class: 'tot' }, h('span', null, 'Subtotal'), h('b', null, brl(subtotal()))),
      h('button', { class: 'btn primary', onClick: () => drawCheckout() }, 'Continuar'),
      h('button', { class: 'btn ghost', onClick: close }, 'Pedir mais coisas'));
  };

  const drawCheckout = () => {
    let mode = 'entrega';
    let payment = store.payments[0]?.code || '';
    const f = (key, label, extra = {}) => {
      const inp = h('input', { type: 'text', value: cust[key] || '', maxlength: 80, ...extra, onInput: (e) => { cust[key] = e.target.value; save('nb_cust', cust); } });
      return h('label', { class: 'field' }, h('span', null, label), inp);
    };
    const err = h('div', { class: 'err', style: { display: 'none' } });
    const change = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Ex.: 50' });
    const obs = h('textarea', { rows: 2, maxlength: 150, placeholder: 'Alguma observação para o pedido?' });
    const sum = h('div');
    const zoneSel = store.zones.length ? h('select', { onChange: (e) => { cust.zone_id = e.target.value; save('nb_cust', cust); drawSum(); } },
      h('option', { value: '' }, 'Escolha o bairro'),
      store.zones.map((z) => h('option', { value: z.id, selected: String(z.id) === String(cust.zone_id) }, `${z.name} — ${brl(z.fee)}`))) : null;
    const fee = () => (mode === 'retirada' ? 0 : store.zones.find((z) => String(z.id) === String(cust.zone_id))?.fee || 0);
    const drawSum = () => clear(sum,
      h('div', { class: 'tot' }, h('span', null, 'Subtotal'), h('span', null, brl(subtotal()))),
      mode === 'entrega' ? h('div', { class: 'tot' }, h('span', null, 'Entrega'), h('span', null, store.zones.length ? (cust.zone_id ? brl(fee()) : 'escolha o bairro') : 'a combinar')) : null,
      h('div', { class: 'tot big' }, h('span', null, 'Total'), h('span', { 'data-num': 'total-pedido' }, brl(subtotal() + fee()))));
    const addr = h('div', { style: { display: 'grid', gap: '10px' } });
    const drawAddr = () => clear(addr,
      mode === 'entrega' ? [
        h('div', { class: 'row2 n' }, f('number', 'Número', { inputmode: 'numeric' }), f('street', 'Rua')),
        f('complement', 'Complemento (opcional)'),
        zoneSel ? h('label', { class: 'field' }, h('span', null, 'Bairro'), zoneSel) : f('neighborhood', 'Bairro'),
        f('reference', 'Ponto de referência (opcional)'),
      ] : h('p', { class: 'muted' }, `Retire em: ${store.address || 'nosso endereço'}`));
    const payBox = h('div', { class: 'opts' });
    const changeBox = h('label', { class: 'field' }, h('span', null, 'Troco para quanto? (opcional)'), change);
    const drawPay = () => {
      clear(payBox, store.payments.map((m) => h('button', { type: 'button', class: 'opt' + (payment === m.code ? ' on' : ''), onClick: () => { payment = m.code; drawPay(); } }, m.name)));
      changeBox.style.display = payment === 'dinheiro' ? '' : 'none';
    };
    const seg = h('div', { class: 'seg' });
    const drawSeg = () => {
      clear(seg, ['entrega', 'retirada'].map((m) => h('button', { type: 'button', class: 'btn' + (mode === m ? ' primary' : ''), onClick: () => { mode = m; drawSeg(); drawAddr(); drawSum(); } }, m === 'entrega' ? '🛵 Entrega' : '🏪 Retirada')));
    };
    let sending = false;
    const send = h('button', { class: 'btn primary' }, 'Enviar pedido');
    send.addEventListener('click', async () => {
      if (sending) return;
      sending = true; send.disabled = true; send.textContent = 'Enviando…'; err.style.display = 'none';
      try {
        const r = await POST('/public/delivery-order', {
          name: cust.name, phone: cust.phone, mode, zone_id: cust.zone_id || null, payment, change_for: payment === 'dinheiro' ? change.value : '',
          address: { street: cust.street, number: cust.number, complement: cust.complement, neighborhood: cust.neighborhood, reference: cust.reference },
          notes: obs.value,
          items: cart.map((l) => ({ product_id: l.product_id, qty: l.qty, notes: l.notes, drinks: l.drinks, extras: l.extras })),
        });
        last = { id: r.id, phone: cust.phone.replace(/\D/g, ''), num: r.num };
        save('nb_last', last);
        cart = []; persist();
        back.remove();
        paint();
        done(r);
        trackStatus();
      } catch (e) {
        err.textContent = e.message; err.style.display = '';
        sending = false; send.disabled = false; send.textContent = 'Enviar pedido';
        err.scrollIntoView({ block: 'center' });
      }
    });
    // Mesmo pedido em texto para o WhatsApp da loja (vale também com o sistema fora do ar)
    const waBtn = h('button', { type: 'button', class: 'btn wa' + (store.offline ? ' primary' : '') }, 'Pedir pelo WhatsApp');
    waBtn.addEventListener('click', () => {
      const pay = store.payments.find((m) => m.code === payment)?.name || '';
      const a = [cust.street, cust.number, cust.complement, cust.neighborhood || store.zones.find((z) => String(z.id) === String(cust.zone_id))?.name].filter(Boolean).join(', ');
      const txt = [
        'Olá! Quero fazer um pedido:',
        ...cart.map((l) => `• ${l.qty}x ${byId(l.product_id).name}${describe(l) ? ` (${describe(l)})` : ''} - ${brl(unit(l) * l.qty)}`),
        `Total dos itens: ${brl(subtotal())}${mode === 'entrega' && fee() ? ` + entrega ${brl(fee())}` : ''}`,
        mode === 'retirada' ? 'Retirada no local' : `Entrega: ${a || '(informo o endereço aqui)'}${cust.reference ? ` - ref.: ${cust.reference}` : ''}`,
        pay ? `Pagamento: ${pay}${payment === 'dinheiro' && change.value ? ` (troco para ${change.value})` : ''}` : '',
        cust.name ? `Nome: ${cust.name}` : '', cust.phone ? `Celular: ${cust.phone}` : '', obs.value ? `Obs: ${obs.value}` : '',
      ].filter(Boolean).join('\n');
      window.open('https://wa.me/55' + String(store.phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(txt), '_blank', 'noopener');
    });
    drawSeg(); drawAddr(); drawPay(); drawSum();
    clear(content,
      h('div', { class: 'sheet-head' }, h('h2', null, 'Finalizar pedido'), h('button', { class: 'x', onClick: close, 'aria-label': 'Fechar' }, '✕')),
      seg,
      h('div', { class: 'row2' }, f('name', 'Seu nome', { autocomplete: 'name' }), f('phone', 'Celular com DDD', { inputmode: 'tel', autocomplete: 'tel', placeholder: '(11) 9....-....' })),
      addr,
      h('div', { class: 'group' }, h('h3', null, mode === 'retirada' ? 'Pagamento na retirada' : 'Pagamento na entrega'), payBox),
      changeBox,
      h('label', { class: 'field' }, h('span', null, 'Observação'), obs),
      sum, err,
      store.offline ? h('p', { class: 'muted' }, 'O pedido pelo site está indisponível agora. Envie pelo WhatsApp que atendemos do mesmo jeito.') : send,
      waBtn,
      h('button', { class: 'btn ghost', onClick: drawCart }, 'Voltar para a sacola'));
  };
  drawCart();
}

function done(r) {
  const back = sheet(h('div', { class: 'done' },
    h('div', { style: { fontSize: '48px' } }, '🍔'),
    h('h2', null, `Pedido #${r.num} enviado!`),
    h('p', { class: 'muted' }, 'Recebemos o seu pedido e já vamos preparar. Total: ', h('b', null, brl(r.total)), '.'),
    h('p', { class: 'muted' }, 'Acompanhe o andamento na aba Pedidos.'),
    h('button', { class: 'btn primary', style: { width: '100%' }, onClick: () => back.remove() }, 'Ok')));
}

// ---------------------------------------------------------------- acompanhar pedido
const STEPS = [['novo', 'Pedido recebido'], ['preparo', 'Em preparo'], ['pronto', 'Pronto'], ['saiu', 'Saiu para entrega'], ['entregue', 'Concluído']];
let status = null;

async function trackStatus() {
  clearTimeout(pollTimer);
  if (!last || store.offline) return;
  try {
    status = await GET(`/public/delivery-status?id=${last.id}&phone=${last.phone}`);
  } catch {
    last = null; save('nb_last', null); status = null; paintTrack(); return;
  }
  paintTrack();
  if (status.canceled || status.stage === 'entregue') {
    pollTimer = setTimeout(() => { last = null; save('nb_last', null); status = null; paintTrack(); }, 600000); // some depois de 10 min
    return;
  }
  pollTimer = setTimeout(trackStatus, 15000);
}

function paintTrack() {
  const box = document.getElementById('track');
  if (!box) return;
  if (!status || !last) return clear(box);
  const label = status.refused ? 'Recusado' : status.canceled ? 'Cancelado' : STEPS.find(([k]) => k === status.stage)?.[1] || '';
  clear(box, h('div', { class: 'track', onClick: showTrack }, h('span', null, `Pedido #${status.num}`), h('b', null, label)));
}

function showTrack() {
  if (!status) return;
  const steps = STEPS.filter(([k]) => !(status.pickup && k === 'saiu'));
  const idx = steps.findIndex(([k]) => k === status.stage);
  const back = sheet(h('div', { class: 'done' },
    h('h2', null, `Pedido #${status.num}`),
    status.refused ? h('p', { class: 'err' }, `A loja não conseguiu aceitar este pedido${status.reason ? ` (${status.reason.toLowerCase()})` : ''}. Chame no WhatsApp se precisar.`)
      : status.canceled ? h('p', { class: 'err' }, 'Este pedido foi cancelado. Chame no WhatsApp se precisar.')
      : h('div', { class: 'stages' }, steps.map(([k, label], i) => h('div', { class: i < idx ? 'past' : i === idx ? 'on' : '' }, (i < idx ? '✔ ' : '') + label))),
    h('p', { class: 'muted' }, 'Atualiza sozinho.'),
    h('button', { class: 'btn primary', style: { width: '100%' }, onClick: () => back.remove() }, 'Fechar')));
}

init();
