// app.js — the shell: the cover, the map, and the pages that open over it. Everything runs in this browser tab.
import terrain from './terrain.js';
import { Corpus, toQuery } from './engine.js';
import { HttpSource } from './store.js';
import { CONFIG } from './config.js';
import { h, clear, ticks, toast, fmt, openReader, chartTips } from './ui.js';

const LS = 'aiint-web-v1';
const saved = (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })();
const BASE_DEFAULTS = { start: CONFIG.startTerm, lemma: true, prefix: true, stop: false, cw: 'hide' };

export const ctx = {
  config: CONFIG, corpus: null,
  defaults: { ...BASE_DEFAULTS, ...(saved.defaults || {}) },
  opts: null,                    // {lemma, prefix, stop}: how words are counted and matched, everywhere
  sel: null,                     // the shared selection: {terms, cw, countries, ids}
  focus: null, panel: null, panelSeq: 0, entered: false, page: null,
  llm: { brand: 'ollama', key: '', base: '', model: '', models: [] },      // kept in memory only
  persist() { try { localStorage.setItem(LS, JSON.stringify({ defaults: this.defaults })); } catch (e) { /* private mode */ } },
  resetSelection() { this.sel = { terms: this.defaults.start, cw: this.defaults.cw, countries: [], ids: [] }; },
  scopeSpec() { return { cw: this.sel.cw, countries: this.sel.countries, ids: this.sel.ids, idsKey: this.sel.idsKey }; },
  read(id, o) { openReader(this, id, o); },
};
ctx.opts = { lemma: ctx.defaults.lemma, prefix: ctx.defaults.prefix, stop: ctx.defaults.stop };
ctx.resetSelection();

const $ = id => document.getElementById(id);
const PHONE = document.documentElement.classList.contains('m');        // set in index.html
const world = () => { const el = $('aiint-terrain'); return el && el.__w; };

// ------------------------------------------------------------------------------------------------ data
// The files download at once. Reading them into memory waits until the cover's title has formed (or the visitor
// presses Explore), so the animation is not interrupted.
let letGo; const calm = new Promise(r => { letGo = r; });
addEventListener('message', e => { if (e.data && e.data.aiint === 'hero-settled') letGo(); });
setTimeout(letGo, 5000);
ctx.loadData = async function (onProgress = () => {}) {
  const c = await Corpus.open(new HttpSource(new URL(CONFIG.data, location.href).href), 'en', onProgress, calm);
  ctx.corpus = c;
  if (!c.nCw) ctx.sel.cw = 'hide';
  ctx.focus = null; ctx.panel = null; ctx.globe = await c.globe(ctx.opts);
  return c;
};
ctx.dataLabel = () => (ctx.corpus ? `${fmt(ctx.corpus.n)} interviews about AI` : '');

// ------------------------------------------------------------------------------------------------ the map
let oneShotError = null;
function mapData() {
  const c = ctx.corpus;
  return { globe: ctx.globe || null, focus: ctx.focus, start: ctx.sel.terms || ctx.defaults.start, home: true,
    stats: c ? ctx.dataLabel() : '', opts: { ...ctx.opts },
    panel: ctx.panel, panel_seq: ctx.panelSeq, close: 0, error: oneShotError };
}
function renderMap() {
  terrain({ data: mapData(), setTriggerValue: onTrigger, parentElement: document.body });
  oneShotError = null;
}
ctx.renderMap = renderMap;
const focusSig = term => JSON.stringify([term.toLowerCase().trim(), ctx.corpus.scopeKey(ctx.scopeSpec()), ctx.opts, ctx.corpus.manifest.name, ctx.corpus.n]);
const say = e => ((e instanceof RangeError || e.name === 'ParseError') ? e.message : null);

async function travel(term, keyword) {
  term = String(term).trim().slice(0, 80);
  try {
    const f = await ctx.corpus.focus(term, keyword, ctx.opts, ctx.scopeSpec());
    f.sig = focusSig(term);
    ctx.focus = f; ctx.sel.terms = term;
    renderMap();
    const focal = ctx.corpus.cache.get('match:' + f.focalKey);
    if (focal) ctx.corpus.excerpts(focal.mask, [...f.related.map(r => r.w), ...f.words.slice(0, 1)], ctx.opts).then(ex => { f.excerpts = ex; }).catch(() => {});
  } catch (e) {
    if (!say(e)) console.error(e);
    oneShotError = say(e) || `Could not travel to “${term}”.`;
    renderMap();
  }
}
ctx.travel = travel;

async function onTrigger(k, v) {
  const c = ctx.corpus;
  if (!c) return;
  try {
    if (k === 'go') await travel(v);
    else if (k === 'top') { ctx.panel = { kind: 'top', ...(await c.top(String(v), ctx.opts, ctx.scopeSpec())) }; ctx.panelSeq++; renderMap(); }
    else if (k === 'more') { ctx.panel = { kind: 'more', ...(await c.top(String(v.word), ctx.opts, ctx.scopeSpec(), 10, +v.offset || 0)) }; ctx.panelSeq++; renderMap(); }      // the next ten, as the list is scrolled
    else if (k === 'read') { ctx.panel = { kind: 'read', ...(await c.transcript(String(v))) }; ctx.panelSeq++; renderMap(); }
    else if (k === 'analyze') { ctx.sel.terms = String(v).trim(); openPage('analyze', { view: 'Interviews' }); }
    else if (k === 'nav') { if (v === 'cover') showCover(); else openPage(String(v)); }
    else if (k === 'opts') {
      ctx.opts = { lemma: !!v.lemma, prefix: !!v.prefix, stop: !!v.stop };
      ctx.globe = await c.globe(ctx.opts);
      if (ctx.focus) { try { const f = await c.focus(ctx.focus.term, null, ctx.opts, ctx.scopeSpec()); f.sig = focusSig(f.term); ctx.focus = f; } catch (e) { /* keep the old focus */ } }
      renderMap();
    }
  } catch (e) {
    console.error(e);
    oneShotError = say(e) || 'That did not work. Try again.';
    if (k === 'more') { ctx.panel = { kind: 'more', word: String(v.word), offset: +v.offset || 0, top: [], more: false, failed: true }; ctx.panelSeq++; renderMap(); return; }
    if (k === 'top' || k === 'read') { ctx.panel = { kind: 'top', word: String(v), total: 0, top: [] }; ctx.panelSeq++; }
    renderMap();
  }
}

// When the selection changed on a page, the map follows it on return.
async function syncMap() {
  if (!ctx.corpus || !ctx.entered) return;
  const term = (ctx.sel.terms || '').trim() || (ctx.focus ? ctx.focus.term : ctx.defaults.start);
  if (ctx.focus && ctx.focus.sig === focusSig(term)) return;
  ctx.globe = await ctx.corpus.globe(ctx.opts);
  await travel(term);
}

// ------------------------------------------------------------------------------------------------ pages over the map
const PAGES = { analyze: ['Analyze', () => import('./pages/analyze.js')], ask: ['Ask', () => import('./pages/ask.js')],
  save: ['Save', () => import('./pages/save.js')], settings: ['Settings', () => import('./pages/settings.js')] };

function paintNav() {
  const bar = clear($('navbar'));
  bar.append(h('button', { class: 'btn ghost', onclick: closeSheet, title: 'Back to the landscape (your selection stays)' }, '← Map'));
  for (const [k, [title]] of Object.entries(PAGES)) if (!(PHONE && (k === 'ask' || k === 'save'))) bar.append(h('button', { class: 'btn' + (ctx.page === k ? ' primary' : ''), onclick: () => { if (ctx.page !== k) openPage(k); } }, title));
  bar.append(h('span', { class: 'sp' }), h('button', { class: 'btn ghost', onclick: closeSheet, title: 'Close and return to the map' }, '✕'));
}
const wait = ms => new Promise(r => setTimeout(r, ms));
let pageSeq = 0;
async function openPage(name, arg) {
  if (PHONE && (name === 'ask' || name === 'save')) name = 'analyze';      // phones: the map, Analyze and Settings
  if (!PAGES[name]) return;
  const sheet = $('sheet'), page = $('page'), seq = ++pageSeq, changing = sheet.classList.contains('on') && !sheet.classList.contains('closing');
  ctx.page = name; paintNav();
  if (changing) { page.classList.add('swap'); await wait(130); if (seq !== pageSeq) return; }      // the old page fades out
  else { sheet.classList.remove('closing'); sheet.classList.add('on'); page.classList.add('swap'); const w = world(); if (w) w.background(); }
  clear(page);
  window.scrollTo(0, 0);
  const shown = () => requestAnimationFrame(() => { if (seq === pageSeq) page.classList.remove('swap'); });      // the new one fades in
  try {
    const mod = await PAGES[name][1]();
    if (seq !== pageSeq) return;
    const done = mod.render(page, ctx, arg || {});
    shown();
    await done;
  } catch (e) { console.error(e); if (seq === pageSeq) { clear(page).append(h('p', { class: 'warn' }, `This page could not open: ${e.message}`)); shown(); } }
}
function closeSheet() {
  if (!ctx.page) return;
  const sheet = $('sheet'), seq = ++pageSeq;
  ctx.page = null; sheet.classList.add('closing');
  const w = world(); if (w) w.foreground();
  setTimeout(() => { if (seq !== pageSeq) return; sheet.classList.remove('on', 'closing'); clear($('page')); }, 190);
  syncMap();
}
// A click or tap beside the box, on the map, closes it. The press must start and end there, so selecting text
// and letting go outside the box does not close the page.
let downOutside = false;
$('sheet').addEventListener('pointerdown', e => { downOutside = e.target === e.currentTarget; });
$('sheet').addEventListener('click', e => { if (e.target === e.currentTarget && downOutside && !document.querySelector('.modal-back')) closeSheet(); downOutside = false; });
ctx.openPage = openPage; ctx.closeSheet = closeSheet;
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !ctx.page) return;
  if (document.querySelector('.modal-back, .pop')) return;
  const a = document.activeElement;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  closeSheet();
});

// ------------------------------------------------------------------------------------------------ the cover
let wantsIn = false, loading = null;
function showCover() {
  ctx.entered = false; wantsIn = false;
  $('cover').classList.remove('off'); paintCta();
}
function enter() {
  if (!ctx.corpus) { wantsIn = true; letGo(); paintCta(); return; }
  ctx.entered = true; $('cover').classList.add('off');
  renderMap();
  if (ctx.focus && ctx.focus.sig !== focusSig(ctx.focus.term)) travel(ctx.focus.term);
}
function paintCta() {
  const cta = clear($('cta'));
  if (ctx.corpus && !wantsIn) {
    cta.append(h('button', { class: 'explore', onclick: enter }, 'Explore'));
  } else if (loading) cta.append(loading);
  else cta.append(h('button', { class: 'explore', onclick: enter }, 'Explore'));
}
async function boot() {
  $('cite').innerHTML = `${CONFIG.cite}<br><span class="by">Interactive tool by <a href="${CONFIG.author.url}" target="_blank" rel="noopener">${CONFIG.author.name}</a></span>`;
  loading = ticks('Loading the interviews');
  paintCta();
  const prog = (f, t) => loading.set(f, t);
  try {
    await ctx.loadData(prog);
    const hero = document.querySelector('#cover iframe');
    const sub = `${fmt(ctx.corpus.n)} conversations about AI`;
    const post = () => { try { hero.contentWindow.postMessage({ sub }, '*'); } catch (e) { /* not ready */ } };
    post(); hero.addEventListener('load', post);
    loading = null;
    if (wantsIn) { wantsIn = false; enter(); } else paintCta();
  } catch (e) {
    console.error(e);
    clear($('cta')).append(h('div', { class: 'warn', style: { font: '400 .9rem var(--sans)' } }, `The data could not be loaded (${e.message}). Reload the page to try again.`));
  }
}
chartTips();
window.__aiint = ctx;         // for the browser console and the tests
boot();
