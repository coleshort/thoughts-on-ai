// ui.js — small building blocks shared by the pages: elements, the tick progress bar, toggles, the reader.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = n => Number(n).toLocaleString('en-US');
export const pct = (x, d = 0) => (100 * x).toFixed(d) + '%';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
export const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

// A progress bar of thin ticks that light up from left to right.
export function ticks(text = '') {
  const label = h('div', { class: 'tb-label' }), on = h('div', { class: 'tb-on' }), head = h('div', { class: 'tb-head' });
  const el = h('div', { class: 'tickbar' }, label, h('div', { class: 'tb-track' }, h('div', { class: 'tb-off' }), on, head));
  const t0 = performance.now();
  el.set = (f, tx) => {
    const p = Math.max(0, Math.min(1, f || 0));
    on.style.width = `calc((100% - 16px) * ${p.toFixed(4)})`; head.style.left = `calc(8px + (100% - 16px) * ${p.toFixed(4)} - 1px)`;
    const s = Math.floor((performance.now() - t0) / 1000);
    label.innerHTML = `<b>${(100 * p).toFixed(p > 0 && p < 1 ? 1 : 0)}%</b> · ${esc(tx ?? text)}${s >= 3 ? ` · <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>` : ''}`;
  };
  el.set(0, text);
  return el;
}

export function toggle(label, value, onChange, help) {
  const sw = h('span', { class: 'sw' + (value ? ' on' : '') });
  const el = h('label', { class: 'toggle', title: help || null, onclick: e => { e.preventDefault(); el.value = !el.value; sw.classList.toggle('on', el.value); onChange(el.value); } }, sw, h('span', {}, label));
  el.value = !!value;
  return el;
}

export function segmented(options, value, onChange, cls = 'seg') {
  const el = h('div', { class: cls, role: 'tablist' });
  const paint = () => [...el.children].forEach(b => b.classList.toggle('on', b.dataset.v === String(el.value)));
  el.value = value;
  for (const o of options) {
    const [v, text] = Array.isArray(o) ? o : [o, o];
    el.append(h('button', { type: 'button', 'data-v': v, onclick: () => { if (el.value === v) return; el.value = v; paint(); onChange(v); } }, text));
  }
  paint();
  return el;
}

export function toast(msg, ms = 3200) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms);
}

// Mark every hit of the patterns in a piece of text.
export function highlight(text, regexes) {
  if (!regexes || !regexes.length) return esc(text);
  let rx;
  try { rx = new RegExp(regexes.map(r => `(?:${r})`).join('|'), 'gi'); } catch (e) { return esc(text); }
  let out = '', last = 0, m, guard = 0;
  while ((m = rx.exec(text)) && guard++ < 2000) {
    if (m[0] === '') { rx.lastIndex++; continue; }
    out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

// A short excerpt around the first hit (common.excerpt_for).
export function excerpt(text, regexes, maxLen = 360) {
  if (regexes && regexes.length) {
    try {
      const m = new RegExp(regexes.map(r => `(?:${r})`).join('|'), 'i').exec(text);
      if (m) { const a = Math.max(0, m.index - maxLen / 2), b = Math.min(text.length, m.index + m[0].length + maxLen / 2); return (a ? '…' : '') + text.slice(a, b) + (b < text.length ? '…' : ''); }
    } catch (e) { /* fall through */ }
  }
  return text.slice(0, maxLen) + (text.length > maxLen ? '…' : '');
}

export function download(name, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

const QLABEL = { 0: 'opening', 10: 'closing' };
// The reader: one interview in full, over the page. list (optional) lets ‹ › step through a set of interviews.
export function openReader(ctx, id, { list = null, regexes = null, quote = null } = {}) {
  let cur = id;
  const body = h('div', { class: 'rd-body' }), head = h('div', { class: 'rd-title' });
  const prev = h('button', { class: 'btn ghost sm', title: 'Previous interview', onclick: () => step(-1) }, '‹'), next = h('button', { class: 'btn ghost sm', title: 'Next interview', onclick: () => step(1) }, '›');
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
  const back = h('div', { class: 'modal-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'modal reader' }, h('div', { class: 'rd-head' }, head, list && list.length > 1 ? prev : null, list && list.length > 1 ? next : null, h('button', { class: 'btn ghost sm', onclick: close, title: 'Close' }, '✕')), body));
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (list && e.key === 'ArrowRight') step(1); else if (list && e.key === 'ArrowLeft') step(-1); };
  const step = d => { const i = list.indexOf(cur); cur = list[(i + d + list.length) % list.length]; show(); };
  async function show() {
    const c = ctx.corpus;
    head.innerHTML = `Interview <code>${esc(cur)}</code>`;
    clear(body).append(h('div', { class: 'subtle' }, 'Loading the interview …'));
    try {
      const t = await c.transcript(cur);
      head.innerHTML = `Interview <code>${esc(cur)}</code> <span class="subtle">· ${esc(c.countryName(t.country))}${list && list.length > 1 ? ` · ${list.indexOf(cur) + 1} of ${fmt(list.length)}` : ''}</span>`;
      clear(body);
      const flat = s => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
      const fq = quote ? flat(quote).slice(0, 40) : null; let marked = false;
      for (const turn of t.turns) {
        const who = turn.r === 'user' ? 'Participant' : 'Interviewer', ql = turn.q >= 1 && turn.q <= 9 ? ` · question ${turn.q}` : (QLABEL[turn.q] ? ` · ${QLABEL[turn.q]}` : '');
        const el = h('div', { class: 'turn ' + (turn.r === 'user' ? 'user' : 'bot') }, h('div', { class: 'who' }, who + ql));
        const tx = h('div', { class: 'tx' });
        if (fq && !marked && turn.r === 'user' && flat(turn.t).includes(fq)) {
          const k = flat(turn.t).indexOf(fq); marked = true;
          tx.innerHTML = esc(turn.t.slice(0, k)) + '<mark class="q">' + esc(turn.t.slice(k, k + quote.length + 4)) + '</mark>' + esc(turn.t.slice(k + quote.length + 4));
        } else tx.innerHTML = turn.r === 'user' ? highlight(turn.t, regexes) : esc(turn.t);
        el.append(tx); body.append(el);
      }
      const mk = body.querySelector('mark');
      body.scrollTop = mk ? Math.max(0, mk.offsetTop - 140) : 0;
    } catch (e) { clear(body).append(h('div', { class: 'warn' }, e.message)); }
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
  show();
}

// A list of countries to choose from: a button that opens a searchable checklist.
export function countryPicker(corpus, counts, value, onChange) {
  const btn = h('button', { type: 'button', class: 'select' });
  const label = () => { btn.textContent = value.length ? (value.length <= 2 ? value.map(c => corpus.countryName(c).replace(/ \(.*\)$/, '')).join(', ') : `${value.length} countries`) : 'All countries'; };
  const wrap = h('div', { class: 'pop-wrap' }, btn);
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', outside, true); } };
  const outside = e => { if (!wrap.contains(e.target)) closePop(); };
  btn.addEventListener('click', () => {
    if (pop) return closePop();
    const search = h('input', { type: 'text', placeholder: 'Search countries', class: 'inp sm' }), list = h('div', { class: 'pop-list' });
    const codes = corpus.countries.map((c, i) => [c, counts[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const paint = () => {
      const q = search.value.trim().toLowerCase();
      clear(list);
      for (const [c, n] of codes) {
        const name = corpus.countryName(c);
        if (q && !name.toLowerCase().includes(q)) continue;
        const cb = h('input', { type: 'checkbox', checked: value.includes(c) });
        cb.addEventListener('change', () => { value = cb.checked ? [...value, c] : value.filter(x => x !== c); label(); onChange(value); });
        list.append(h('label', { class: 'pop-item' }, cb, h('span', {}, name), h('span', { class: 'subtle' }, fmt(n))));
      }
    };
    search.addEventListener('input', paint);
    pop = h('div', { class: 'pop' }, search, list, h('div', { class: 'pop-foot' }, h('button', { class: 'btn ghost sm', onclick: () => { value = []; label(); onChange(value); paint(); } }, 'Clear'), h('button', { class: 'btn ghost sm', onclick: closePop }, 'Done')));
    wrap.append(pop); paint(); search.focus();
    document.addEventListener('mousedown', outside, true);
  });
  label();
  return wrap;
}

// One note that follows the pointer over any chart mark that carries data-tip ("label: numbers").
export function chartTips() {
  const tip = h('div', { id: 'tip' }); document.body.append(tip);
  let cur = null;
  const place = e => {
    const w = tip.offsetWidth, hh = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 16;
    if (x + w > innerWidth - 8) x = e.clientX - w - 12;
    if (y + hh > innerHeight - 8) y = e.clientY - hh - 12;
    tip.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`;
  };
  document.addEventListener('pointermove', e => {
    const el = e.target && e.target.closest ? e.target.closest('.chart [data-tip]') : null;
    if (el !== cur) {
      cur = el;
      if (!el) { tip.classList.remove('on'); return; }
      const t = el.getAttribute('data-tip'), k = t.indexOf(': ');
      tip.innerHTML = k > 0 && k < 60 ? `<b>${esc(t.slice(0, k))}</b><br>${esc(t.slice(k + 2))}` : esc(t);
      tip.classList.add('on');
    }
    if (cur) place(e);
  }, { passive: true });
  document.addEventListener('pointerleave', () => { cur = null; tip.classList.remove('on'); });
  addEventListener('scroll', () => { cur = null; tip.classList.remove('on'); }, { passive: true });
}
