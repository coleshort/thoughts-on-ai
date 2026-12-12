// engine.js — every count the site shows is computed here, in the browser, from the index files written by webbuild.py.
// The rules follow the reference implementation in Python: boolean.py (query language), lemmas.py (word forms), termindex.py (shares, lift,
// log-odds), landscape.py (the map's region around a term and sentence tone), stats.py (intervals and tests).
import { getRaw, parseBin, getJSON, TextStore } from './store.js';

const SLICE = 6;                                             // milliseconds of preparing before the page gets a turn to draw
const pause = () => new Promise(r => setTimeout(r, 0));

const F_ELIGIBLE = 1, F_STOP = 2, F_ALIAS = 4, ALIAS = '\u0001', NONE = 0xffffffff;
export const SPLIT = /(?<=[.!?])\s+|\n+/;
const CJK = /[぀-ヿ㐀-鿿가-힯฀-๿]/;
const PLAIN = /^[0-9a-z_]+$/;
const WS = '[\\t\\n\\f\\r ]+';
const LANG_CODES = new Set(['en', 'es', 'pt', 'fr', 'de', 'it', 'id', 'ru', 'ko', 'ja', 'zh', 'th']);   // codes the seed rule skips

const IRREG = { went: 'go', gone: 'go', goes: 'go', going: 'go', was: 'be', were: 'be', is: 'be', are: 'be', am: 'be', been: 'be', being: 'be',
  had: 'have', has: 'have', having: 'have', did: 'do', does: 'do', done: 'do', doing: 'do', made: 'make', making: 'make',
  said: 'say', says: 'say', saw: 'see', seen: 'see', sees: 'see', took: 'take', taken: 'take', got: 'get', gotten: 'get',
  gave: 'give', given: 'give', came: 'come', knew: 'know', known: 'know', thought: 'think', told: 'tell', felt: 'feel',
  found: 'find', left: 'leave', kept: 'keep', began: 'begin', begun: 'begin', wrote: 'write', written: 'write',
  brought: 'bring', bought: 'buy', taught: 'teach', caught: 'catch', built: 'build', sent: 'send', spent: 'spend',
  lost: 'lose', meant: 'mean', met: 'meet', paid: 'pay', ran: 'run', sat: 'sit', spoke: 'speak', spoken: 'speak',
  stood: 'stand', understood: 'understand', won: 'win', wore: 'wear', worn: 'wear', chose: 'choose', chosen: 'choose',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad', children: 'child', people: 'person', men: 'man', women: 'woman',
  mice: 'mouse', feet: 'foot', teeth: 'tooth', geese: 'goose', lives: 'life', wives: 'wife', knives: 'knife' };

const CHATTER = new Set(`able about actually after again ago also although always am another any anyone anything anyway around ask asked away back
bad based basically because become been before being believe best better big bit came can cannot case certain certainly come
comes coming could couldn day days definitely did didn different do does doesn doing don done down during each easier easy
either else enough especially etc even ever every everyone everything example fact far feel feels felt few find first for
found from get gets getting give given gives go goes going gone good got great guess had happen happened hard has hasn have
haven having help helped helpful helps here how however idea important instead into isn itself just keep kind know known last
least less let like likely little long look looking lot lots made make makes making many may maybe mean means might mind more
most much must myself need needed needs never new next nice nothing now often okay once one ones only other others otherwise
our out over own part particular particularly people perhaps person place point possible pretty probably put quite rather
re real really right said same say saying says see seem seems seen several should shouldn since so some someone something
sometimes sort start started still stuff such sure take taken taking tell than thank thanks that their them themselves then
there these they thing things think thinking though thought through time times today together too took toward tried true try
trying two under understand until use used useful uses using usually very want wanted wants was wasn way ways well went were
what whatever when where whether which while who whole why will with within without won work worked works would wouldn yeah
year years yes yet you your yourself able ai also claude anthropic chatgpt really things`.split(/\s+/));
const okWord = w => w.length >= 3 && /^\p{L}+$/u.test(w) && !CHATTER.has(w);

export const escRe = s => s.replace(/[.*+?^${}()|[\]\\\/\-]/g, '\\$&');

// ------------------------------------------------------------------------------------------------ query language
export class ParseError extends Error {}
const TOKEN = /\s*(\(|\)|"[^"]*"|\/(?:[^\/\\]|\\.)+\/|\bAND\b|\bOR\b|\bNOT\b|-?[^\s()]+)/iy;

export function parse(expr) {
  expr = expr.trim();
  const toks = []; let pos = 0;
  while (pos < expr.length) {
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(expr);
    if (!m) throw new ParseError(`Cannot read the search near: ${expr.slice(pos, pos + 20)}`);
    toks.push(m[1]); pos = TOKEN.lastIndex;
  }
  if (!toks.length) throw new ParseError('Type a term to search for.');
  let i = 0;
  const peek = () => (i < toks.length ? toks[i] : null), take = () => toks[i++];
  const term = t => {
    if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) return ['term', 'phrase', t.slice(1, -1)];
    if (t.startsWith('/') && t.endsWith('/') && t.length >= 3) return ['term', 'regex', t.slice(1, -1)];
    if (t.endsWith('*') && t.length > 1 && !t.slice(0, -1).includes('*') && !t.includes('?')) return ['term', 'prefix', t.slice(0, -1)];
    if ((t.includes('*') || t.includes('?')) && t.replace(/^[*?]+|[*?]+$/g, '').length > 0) return ['term', 'wild', t];
    return ['term', 'word', t];
  };
  const parseOr = () => { let node = parseAnd(); while (peek() && peek().toUpperCase() === 'OR') { take(); node = ['or', [node, parseAnd()]]; } return node; };
  const parseAnd = () => {
    const items = [parseNot()];
    while (peek() && peek() !== ')' && peek().toUpperCase() !== 'OR') { if (peek().toUpperCase() === 'AND') take(); items.push(parseNot()); }
    return items.length === 1 ? items[0] : ['and', items];
  };
  const parseNot = () => {
    const t = peek();
    if (t === null) throw new ParseError('The search ends where a term is expected.');
    if (t.toUpperCase() === 'NOT') { take(); return ['not', parseNot()]; }
    if (t.startsWith('-') && t.length > 1) { take(); return ['not', term(t.slice(1))]; }
    return parseAtom();
  };
  const parseAtom = () => {
    const t = take();
    if (t === '(') { const node = parseOr(); if (peek() !== ')') throw new ParseError('A closing parenthesis is missing.'); take(); return node; }
    if (t === ')') throw new ParseError('A parenthesis closes before it opens.');
    if (['AND', 'OR'].includes(t.toUpperCase())) throw new ParseError(`${t} needs a term on both sides.`);
    return term(t);
  };
  const node = parseOr();
  if (peek() !== null) throw new ParseError(`Unexpected ${peek()} in the search.`);
  return node;
}

// Comma-separated terms become an OR query; text with AND / OR / NOT, quotes, parentheses or /regex/ is used as written.
export function toQuery(text) {
  const t = (text || '').trim();
  if (!t) return '';
  if (/\b(AND|OR|NOT)\b|["()\/]/.test(t)) return t.replace(/\s+/g, ' ');
  return t.split(/[,;\n]/).map(x => x.trim()).filter(Boolean).map(x => (x.includes(' ') ? `"${x}"` : x)).join(' OR ');
}

function leaves(ast, positiveOnly) {
  const out = [];
  const go = (n, neg) => {
    if (n[0] === 'term') { if (!positiveOnly || !neg) out.push(n); }
    else if (n[0] === 'not') go(n[1], !neg);
    else for (const c of n[1]) go(c, neg);
  };
  go(ast, false);
  return out;
}

function enRules(w) {
  if (IRREG[w]) return IRREG[w];
  if (w.length <= 3) return w;
  for (const [suf, rep] of [['ies', 'y'], ['ied', 'y'], ['ying', 'y']]) if (w.endsWith(suf) && w.length > suf.length + 1) return w.slice(0, -suf.length) + rep;
  const dbl = b => b.length > 2 && b[b.length - 1] === b[b.length - 2] && !'lsz'.includes(b[b.length - 1]);
  const ends = (b, list) => list.some(x => b.endsWith(x));
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (w.endsWith('ing') && w.length > 5) { const b = w.slice(0, -3); return dbl(b) ? b.slice(0, -1) : (ends(b, ['at', 'iz', 'ak', 'ag', 'uc', 'ut', 'id', 'ov', 'av']) ? b + 'e' : b); }
  if (w.endsWith('ed') && w.length > 4) { const b = w.slice(0, -2); return dbl(b) ? b.slice(0, -1) : (ends(b, ['at', 'iz', 'ak', 'ag', 'uc', 'ut', 'id', 'ov', 'av', 'us']) ? b + 'e' : b); }
  if (w.endsWith('es') && ends(w.slice(0, -2), ['sh', 'ch', 'x', 'z', 'ss'])) return w.slice(0, -2);
  if (w.endsWith('s') && !ends(w, ['ss', 'us', 'is'])) return w.slice(0, -1);
  return w;
}

// ------------------------------------------------------------------------------------------------ statistics
const Z975 = 1.959963984540054;
export function wilson(k, n) {
  if (!n) return [NaN, NaN];
  const p = k / n, d = 1 + Z975 * Z975 / n, c = (p + Z975 * Z975 / (2 * n)) / d, h = Z975 * Math.sqrt(p * (1 - p) / n + Z975 * Z975 / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
export function newcombe(k1, n1, k2, n2) {
  const [l1, u1] = wilson(k1, n1), [l2, u2] = wilson(k2, n2), p1 = k1 / n1, p2 = k2 / n2, d = p1 - p2;
  return [d - Math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2), d + Math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2)];
}
export function oddsRatio(k1, n1, k2, n2) {
  const a = k1 + 0.5, b = n1 - k1 + 0.5, c = k2 + 0.5, d = n2 - k2 + 0.5, or = (a / b) / (c / d), se = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
  return [or, Math.exp(Math.log(or) - Z975 * se), Math.exp(Math.log(or) + Z975 * se)];
}
function erfc(x) {            // Numerical Recipes, fractional error below 1.2e-7
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
export function chi2p2x2(a, b, c, d) {      // chi-square test of a 2×2 table with Yates' correction, as scipy does by default
  const n = a + b + c + d, r1 = a + b, r2 = c + d, c1 = a + c, c2 = b + d;
  if (!r1 || !r2 || !c1 || !c2) return NaN;
  let chi = 0;
  for (const [o, e] of [[a, r1 * c1 / n], [b, r1 * c2 / n], [c, r2 * c1 / n], [d, r2 * c2 / n]]) { const diff = Math.max(0, Math.abs(o - e) - 0.5); chi += diff * diff / e; }
  return erfc(Math.sqrt(chi / 2));
}
export function bhFdr(p) {
  const n = p.length, order = p.map((v, i) => i).sort((i, j) => p[i] - p[j]), out = new Array(n);
  let q = 1;
  for (let r = n - 1; r >= 0; r--) { q = Math.min(q, p[order[r]] * n / (r + 1)); out[order[r]] = Math.min(q, 1); }
  return out;
}
export function summarize(x) {          // mean, 95% interval and tone shares of a list of sentence scores
  const n = x.length;
  if (!n) return { n: 0, mean: NaN, lo: NaN, hi: NaN, pos: NaN, neg: NaN, neu: NaN, sd: NaN };
  let s = 0, pos = 0, neg = 0;
  for (const v of x) { s += v; if (v > 0.05) pos++; else if (v < -0.05) neg++; }
  const m = s / n; let ss = 0;
  for (const v of x) ss += (v - m) * (v - m);
  const sd = n > 1 ? Math.sqrt(ss / (n - 1)) : NaN, se = sd / Math.sqrt(n);
  return { n, mean: m, lo: m - 1.96 * se, hi: m + 1.96 * se, pos: 100 * pos / n, neg: 100 * neg / n, neu: 100 * (n - pos - neg) / n, sd };
}
export function cohenD(a, b) {          // a, b: {n, mean, sd}
  if (a.n < 2 || b.n < 2) return NaN;
  const sp = Math.sqrt(((a.n - 1) * a.sd * a.sd + (b.n - 1) * b.sd * b.sd) / (a.n + b.n - 2));
  return sp > 0 ? (a.mean - b.mean) / sp : 0;
}
export const sizeWord = d => (d !== d ? 'not estimable' : (Math.abs(d) < 0.2 ? 'negligible' : Math.abs(d) < 0.5 ? 'small' : Math.abs(d) < 0.8 ? 'medium' : 'large'));

function logOddsZ(ya, yb) {             // Monroe, Colaresi & Quinn weighted log-odds with an informative prior (termindex._log_odds_z)
  const n = ya.length, z = new Float64Array(n);
  let n0 = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) { n0 += ya[i] + yb[i]; na += ya[i]; nb += yb[i]; }
  if (!n0) return z;
  const a0 = Math.sqrt(n0);
  for (let i = 0; i < n; i++) {
    const al = a0 * (ya[i] + yb[i]) / n0 + 1e-9;
    const la = Math.log((ya[i] + al) / Math.max(na + a0 - ya[i] - al, 1e-9)), lb = Math.log((yb[i] + al) / Math.max(nb + a0 - yb[i] - al, 1e-9));
    z[i] = (la - lb) / Math.sqrt(1 / (ya[i] + al) + 1 / (yb[i] + al));
  }
  return z;
}

// ------------------------------------------------------------------------------------------------ the corpus
export class Corpus {
  static async open(source, lang = 'en', onProgress = () => {}, gate = null) {
    const c = new Corpus();
    c.source = source; c.lang = lang;
    c.manifest = await getJSON(source, 'manifest.json');
    c.info = c.manifest.langs[lang];
    const sizes = c.info.files, total = sizes['index.bin'] + sizes['docs.bin'] + sizes['sent.bin'];
    let got = { i: 0, d: 0, s: 0 };
    const rep = (k, label) => (f, bytes) => { got[k] = bytes; onProgress(Math.min(0.9, (got.i + got.d + got.s) / total * 0.9), label); };
    const raw = await Promise.all([
      getRaw(source, `${lang}/index.bin`, rep('i', 'Loading the word index')),
      getRaw(source, `${lang}/docs.bin`, rep('d', 'Loading the list of interviews')),
      getRaw(source, `${lang}/sent.bin`, rep('s', 'Loading sentence tone')),
    ]);
    if (source.release) source.release();
    onProgress(0.9, 'Preparing the index');
    if (gate) await gate;                                    // the cover's animation finishes first: preparing takes the processor
    await pause(); const ix = parseBin(raw[0]); raw[0] = null;
    await pause(); await c._initIndex(ix, f => onProgress(0.9 + 0.08 * f, 'Preparing the index'));
    await pause(); c._initDocs(parseBin(raw[1]));
    await pause(); c._initSent(parseBin(raw[2]));
    c.text = new TextStore(source, lang, c.info.text);
    c.globes = new Map(); c.cache = new Map();
    onProgress(1, 'Ready');
    return c;
  }

  // Done in slices of a few milliseconds, so the page keeps drawing while the index is prepared.
  async _initIndex(ix, onStep = () => {}) {
    const a = ix.arrays;
    this.n = ix.meta.nDocs; this.V = ix.meta.V;
    this.docPtr = a.docPtr; this.tf = a.tf; this.tokFlags = a.tokFlags; this.tokLemma = a.tokLemma; this.lemmaFlags = a.lemmaFlags;
    const tok = a.tok, ptr = a.docPtr;                       // stored as gaps within each interview; make them word numbers once
    let t = performance.now();
    for (let d = 0; d < this.n; d++) {
      let v = 0; for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { v = k === ptr[d] ? tok[k] : v + tok[k]; tok[k] = v; }
      if ((d & 255) === 0 && performance.now() - t > SLICE) { onStep(0.6 * d / this.n); await pause(); t = performance.now(); }
    }
    this.tok = tok;
    this.vocab = ix.strings.vocab; this.lemmas = ix.strings.lemmas; this.meta = ix.meta;
    this.tokId = new Map(); this.lemmaId = new Map();
    this.runOf = new Array(this.V);                           // the plain-letter run a search can match: the word itself, or the run inside a longer word
    for (let i = 0; i < this.V; i++) {
      const w = this.vocab[i]; this.tokId.set(w, i);
      this.runOf[i] = (this.tokFlags[i] & F_ALIAS) ? w.slice(1) : (PLAIN.test(w) ? w : null);
      if ((i & 2047) === 0 && performance.now() - t > SLICE) { onStep(0.6 + 0.25 * i / this.V); await pause(); t = performance.now(); }
    }
    for (let i = 0; i < this.lemmas.length; i++) {
      this.lemmaId.set(this.lemmas[i], i);
      if ((i & 2047) === 0 && performance.now() - t > SLICE) { await pause(); t = performance.now(); }
    }
    this.forms = new Map();                                   // lemma → the counted words that share it
    for (let i = 0; i < this.V; i++) {
      if (this.tokFlags[i] & F_ELIGIBLE) { const L = this.tokLemma[i]; if (!this.forms.has(L)) this.forms.set(L, []); this.forms.get(L).push(i); }
      if ((i & 2047) === 0 && performance.now() - t > SLICE) { onStep(0.9 + 0.1 * i / this.V); await pause(); t = performance.now(); }
    }
    this.views = new Map();
  }
  _initDocs(docs) {
    const a = docs.arrays, s = docs.strings;
    this.ids = s.ids; this.countries = s.countries; this.countryNames = s.countryNames;
    this.country = a.country; this.cw = a.cw; this.chars = a.chars; this.words = a.words; this.turns = a.turns; this.nCw = docs.meta.nCw;
    this.rowOf = new Map(); for (let i = 0; i < this.ids.length; i++) this.rowOf.set(this.ids[i], i);
  }
  _initSent(sent) { const a = sent.arrays; this.sPtr = a.sPtr; this.sTok = a.sTok; this.sComp = a.sComp; this.sDoc = a.sDoc; this.nS = sent.meta.n; }

  memo(key, fn) {
    if (this.cache.has(key)) { const v = this.cache.get(key); this.cache.delete(key); this.cache.set(key, v); return v; }
    const v = fn(); this.cache.set(key, v);
    if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value);
    return v;
  }
  countryName(code) { const i = this.countries.indexOf(code); return i >= 0 ? this.countryNames[i] : code; }

  // ---------------------------------------------------------------- scope: which interviews are in play
  // spec: {cw: 'hide'|'show'|'only', countries: [codes], ids: [interview ids] }
  scopeKey(spec) { return JSON.stringify([spec.cw || 'hide', [...(spec.countries || [])].sort(), (spec.ids || []).length ? (spec.idsKey || spec.ids.join(',')) : '']); }
  scope(spec = {}) {
    return this.memo('scope:' + this.scopeKey(spec), () => {
      const m = new Uint8Array(this.n), cw = spec.cw || 'hide';
      let cset = null;
      if (spec.countries && spec.countries.length) { cset = new Uint8Array(this.countries.length); for (const c of spec.countries) { const i = this.countries.indexOf(c); if (i >= 0) cset[i] = 1; } }
      let idm = null;
      if (spec.ids && spec.ids.length) { idm = new Uint8Array(this.n); for (const id of spec.ids) { const r = this.rowOf.get(id); if (r !== undefined) idm[r] = 1; } }
      let n = 0;
      for (let d = 0; d < this.n; d++) {
        if (cw === 'hide' ? this.cw[d] : (cw === 'only' ? !this.cw[d] : false)) continue;
        if (cset && !cset[this.country[d]]) continue;
        if (idm && !idm[d]) continue;
        m[d] = 1; n++;
      }
      return { mask: m, n, key: this.scopeKey(spec), plain: cw === 'hide' && !cset && !idm };
    });
  }

  // ---------------------------------------------------------------- word forms and search terms
  lemmaOf(w) {
    const i = this.tokId.get(w);
    if (i !== undefined && this.tokLemma[i] !== NONE) return this.lemmas[this.tokLemma[i]];
    return /^\p{L}+$/u.test(w) ? enRules(w) : w;
  }
  formsOf(w) {                                               // lemmas.forms: every counted form that shares the word's lemma
    const lem = this.lemmaOf(w), out = new Set([w, lem]), L = this.lemmaId.get(lem);
    if (L !== undefined) for (const i of this.forms.get(L) || []) out.add(this.vocab[i]);
    for (const [k, v] of Object.entries(IRREG)) if (v === lem) out.add(k);
    return [...out].sort((a, b) => a.length - b.length);
  }
  // The search pattern for a term; used here to check phrases against the text and to mark hits.
  termRegex(kind, value, opts) {
    if (kind === 'regex') return value;
    if (kind === 'wild') return '\\b' + [...value].map(ch => (ch === '*' ? '\\w*' : ch === '?' ? '\\w' : escRe(ch))).join('') + '\\b';
    if (kind === 'word' && opts && (opts.lemma || opts.prefix) && !CJK.test(value)) {
      const w = value.toLowerCase();
      let alts = (opts.lemma ? this.formsOf(w) : [w]).map(escRe);
      if (opts.prefix && w.length >= 4) alts = [escRe(w) + '\\w*', ...alts.filter(a => !a.startsWith(escRe(w)))];
      return '\\b(?:' + [...new Set(alts)].join('|') + ')\\b';
    }
    if (kind === 'phrase') { const e = value.split(/\s+/).filter(Boolean).map(escRe).join(WS); return CJK.test(value) ? e : '\\b' + e + '\\b'; }
    if (kind === 'prefix') return CJK.test(value) ? escRe(value) : '\\b' + escRe(value);
    return CJK.test(value) ? escRe(value) : '\\b' + escRe(value) + '\\b';
  }
  _exact(set, f) { const i = this.tokId.get(f); if (i !== undefined) set.add(i); if (PLAIN.test(f)) { const j = this.tokId.get(ALIAS + f); if (j !== undefined) set.add(j); } }
  _prefix(set, w) {
    if (PLAIN.test(w)) { const r = this.runOf; for (let i = 0; i < this.V; i++) if (r[i] !== null && r[i].startsWith(w)) set.add(i); }
    else for (let i = 0; i < this.V; i++) if (!(this.tokFlags[i] & F_ALIAS) && this.vocab[i].startsWith(w)) set.add(i);
  }
  // One search term → either the set of words that satisfy it, or (phrases, patterns, hyphenated words) a pattern to check
  // against the text plus the words an interview must contain to be worth checking.
  compileTerm(kind, value, opts) {
    const v = value.toLowerCase();
    const single = /^[\p{L}\p{N}_]+$/u.test(v) && !CJK.test(v);
    const set = new Set();
    if (kind === 'word' && single) {
      if (opts && opts.lemma) for (const f of this.formsOf(v)) this._exact(set, f); else this._exact(set, v);
      if (opts && opts.prefix && v.length >= 4) this._prefix(set, v);
      return { type: 'tokens', ids: set };
    }
    if (kind === 'prefix' && single) { this._prefix(set, v); return { type: 'tokens', ids: set }; }
    if (kind === 'wild' && /^[\p{L}\p{N}_*?]+$/u.test(v)) {
      const rx = new RegExp('^' + [...v].map(ch => (ch === '*' ? '[0-9a-z_]*' : ch === '?' ? '[0-9a-z_]' : escRe(ch))).join('') + '$');
      const r = this.runOf;
      for (let i = 0; i < this.V; i++) if (r[i] !== null && rx.test(r[i])) set.add(i);
      return { type: 'tokens', ids: set };
    }
    const need = [];
    if (kind !== 'regex') for (const run of v.match(/[0-9a-z_]{2,}/g) || []) { const s = new Set(); this._prefix(s, run); need.push(s); }
    let rx;
    try { rx = new RegExp(this.termRegex(kind, value, opts), 'i'); } catch (e) { throw new ParseError(`The pattern /${value}/ is not valid.`); }
    return { type: 'text', rx, need };
  }
  positiveTerms(q, opts) {                                   // [[label, pattern]] for every term that is not negated
    let ast; try { ast = parse(q); } catch (e) { return []; }
    return leaves(ast, true).map(([, kind, val]) => [kind === 'prefix' ? val + '*' : kind === 'regex' ? `/${val}/` : val, this.termRegex(kind, val, opts)]);
  }
  // For sentence-level work: each positive term as the words that satisfy it (phrases: the words a sentence must all contain).
  termSets(q, opts) {
    let ast; try { ast = parse(q); } catch (e) { return []; }
    return leaves(ast, true).map(([, kind, val]) => {
      const c = this.compileTerm(kind, val, opts), label = kind === 'prefix' ? val + '*' : kind === 'regex' ? `/${val}/` : val;
      return c.type === 'tokens' ? { label, ids: c.ids } : (c.need.length ? { label, needs: c.need } : null);
    }).filter(Boolean);
  }
  seedsForGraph(terms) {
    const seeds = [];
    for (const [label] of terms) { if (label.startsWith('/')) continue; if (label.includes(' ')) seeds.push(...label.split(/\s+/).filter(w => w && !LANG_CODES.has(w.toLowerCase()))); else seeds.push(label); }
    return [...new Set(seeds)];
  }

  // ---------------------------------------------------------------- matching
  // Which interviews in scope satisfy the query. Returns {mask, n, counts} where counts is the number of mentions per
  // interview (all positive terms together). Phrases and patterns read the text of candidate interviews.
  async match(q, opts, scope, onProgress) {
    const key = `match:${q}|${opts.lemma ? 1 : 0}${opts.prefix ? 1 : 0}|${scope.key}`;
    if (this.cache.has(key)) return this.memo(key);
    const ast = parse(q), all = leaves(ast, false), pos = new Set(leaves(ast, true));
    const comp = all.map(([, kind, val]) => this.compileTerm(kind, val, opts));
    const n = this.n, ptr = this.docPtr, tok = this.tok, tf = this.tf, sm = scope.mask;
    // every word set gets a bit; one pass over the interviews collects which sets each one touches
    const sets = [];
    comp.forEach((c, i) => { if (c.type === 'tokens') { c.bit = sets.length; sets.push(c.ids); } else c.needBits = c.need.map(s => { sets.push(s); return sets.length - 1; }); });
    const hit = sets.map(() => new Uint8Array(n));
    const cnt = new Uint32Array(n);
    const posTok = new Uint8Array(this.V);
    comp.forEach((c, i) => { if (c.type === 'tokens' && pos.has(all[i])) for (const t of c.ids) posTok[t] = 1; });
    for (let g = 0; g < sets.length; g += 30) {
      const bits = new Uint32Array(this.V), group = sets.slice(g, g + 30);
      group.forEach((s, j) => { for (const t of s) bits[t] |= (1 << j); });
      const first = g === 0;
      for (let d = 0; d < n; d++) {
        if (!sm[d]) continue;
        let b = 0, c = 0;
        for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const t = tok[k]; b |= bits[t]; if (first && posTok[t]) c += tf[k]; }
        if (b) for (let j = 0; j < group.length; j++) if (b & (1 << j)) hit[g + j][d] = 1;
        if (first) cnt[d] = c;
      }
    }
    if (!sets.length) for (let d = 0; d < n; d++) cnt[d] = 0;
    // phrases and patterns: read the candidates
    const textTerms = comp.filter(c => c.type === 'text');
    if (textTerms.length) {
      const cand = new Uint8Array(n); const rows = [];
      for (let d = 0; d < n; d++) {
        if (!sm[d]) continue;
        for (const c of textTerms) { let ok = true; for (const b of c.needBits) if (!hit[b][d]) { ok = false; break; } if (ok) { cand[d] = 1; break; } }
        if (cand[d]) rows.push(d);
      }
      textTerms.forEach(c => { c.res = new Uint8Array(n); });
      for (let i = 0; i < rows.length; i += 2048) {
        const part = rows.slice(i, i + 2048);
        const texts = await this.text.texts(part, f => onProgress && onProgress((i + f * part.length) / rows.length, `Reading ${rows.length.toLocaleString()} interviews to check the wording`));
        for (const d of part) {
          const t = texts.get(d) || '';
          textTerms.forEach((c, j) => {
            if (!c.needBits.every(b => hit[b][d])) return;
            if (c.rx.test(t)) { c.res[d] = 1; if (pos.has(all[comp.indexOf(c)])) { const m = t.match(new RegExp(c.rx.source, 'gi')); cnt[d] += m ? m.length : 0; } }
          });
        }
      }
    }
    const val = comp.map(c => (c.type === 'tokens' ? hit[c.bit] : c.res));
    const idx = new Map(all.map((t, i) => [t, i]));
    const ev = (node, d) => (node[0] === 'term' ? val[idx.get(node)][d] === 1 : node[0] === 'not' ? !ev(node[1], d) : node[0] === 'and' ? node[1].every(c => ev(c, d)) : node[1].some(c => ev(c, d)));
    const mask = new Uint8Array(n); let total = 0;
    for (let d = 0; d < n; d++) if (sm[d] && ev(ast, d)) { mask[d] = 1; total++; }
    const out = { mask, n: total, counts: cnt, key: key.slice(6) };
    this.cache.set(key, out);
    if (this.cache.size > 40) this.cache.delete(this.cache.keys().next().value);
    return out;
  }

  // ---------------------------------------------------------------- views: how words are counted (lemmas, stopwords)
  view(lemma, stop) {
    const k = (lemma ? 1 : 0) * 2 + (stop ? 1 : 0);
    if (this.views.has(k)) return this.views.get(k);
    const col = new Int32Array(this.V).fill(-1), names = [], byName = new Map();
    if (lemma) {
      const colOfLemma = new Int32Array(this.lemmas.length).fill(-1);
      for (let i = 0; i < this.V; i++) {
        if (!(this.tokFlags[i] & F_ELIGIBLE)) continue;
        const L = this.tokLemma[i];
        if (!stop && (this.lemmaFlags[L] & F_STOP)) continue;
        if (colOfLemma[L] < 0) { colOfLemma[L] = names.length; names.push(this.lemmas[L]); }
        col[i] = colOfLemma[L];
      }
    } else {
      for (let i = 0; i < this.V; i++) { if (!(this.tokFlags[i] & F_ELIGIBLE)) continue; if (!stop && (this.tokFlags[i] & F_STOP)) continue; col[i] = names.length; names.push(this.vocab[i]); }
    }
    names.forEach((w, i) => byName.set(w, i));
    const v = { key: k, lemma, stop, col, names, byName, nCols: names.length };
    this.views.set(k, v);
    return v;
  }
  // termindex.View.matching: the columns a search word stands for (to leave them out of "related words")
  viewMatching(view, patterns, prefixOn) {
    const out = new Set();
    for (let p of patterns) {
      p = p.trim().toLowerCase(); if (!p) continue;
      if (p.endsWith('*') && !p.slice(0, -1).includes('*') && !p.includes('?')) { const stem = p.slice(0, -1); view.names.forEach((w, i) => { if (w.startsWith(stem)) out.add(i); }); }
      else if (p.includes('*') || p.includes('?')) { const rx = new RegExp('^' + [...p].map(ch => (ch === '*' ? '\\w*' : ch === '?' ? '\\w' : escRe(ch))).join('') + '$'); view.names.forEach((w, i) => { if (rx.test(w)) out.add(i); }); }
      else {
        for (const c of [view.lemma ? this.lemmaOf(p) : p, p]) { const i = view.byName.get(c); if (i !== undefined) out.add(i); }
        if (prefixOn && p.length >= 4) view.names.forEach((w, i) => { if (w.startsWith(p)) out.add(i); });
      }
    }
    return [...out].sort((a, b) => (view.names[a] < view.names[b] ? -1 : 1));
  }
  // How many interviews of a set use each word (a word counts once per interview).
  df(view, mask) {
    const out = new Uint32Array(view.nCols), stamp = new Int32Array(view.nCols).fill(-1), col = view.col, ptr = this.docPtr, tok = this.tok;
    for (let d = 0; d < this.n; d++) {
      if (!mask[d]) continue;
      for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const c = col[tok[k]]; if (c >= 0 && stamp[c] !== d) { stamp[c] = d; out[c]++; } }
    }
    return out;
  }
  dfScope(view, scope) { return this.memo(`df:${view.key}:${scope.key}`, () => this.df(view, scope.mask)); }

  // termindex.associations: each word's use among the interviews with the terms and among the others in scope
  associations(view, focal, scope, seedCols, minCo) {
    const dfF = this.df(view, focal.mask), dfS = this.dfScope(view, scope), nf = focal.n, no = scope.n - focal.n, m = view.nCols;
    const dfO = new Float64Array(m); for (let i = 0; i < m; i++) dfO[i] = dfS[i] - dfF[i];
    const z = logOddsZ(dfF, dfO), seeds = new Set(seedCols), rows = [], thr = Math.max(1, minCo);
    for (let i = 0; i < m; i++) {
      if (dfF[i] < thr || seeds.has(i)) continue;
      const sf = dfF[i] / Math.max(1, nf), so = dfO[i] / Math.max(1, no), lift = sf / Math.max(so, 0.5 / Math.max(1, no));
      rows.push({ term: view.names[i], col: i, with_seed: dfF[i], with_others: dfO[i], share: sf, share_else: so, lift, pmi: Math.log2(Math.max(lift, 1e-12)), jaccard: dfF[i] / Math.max(1, nf + dfO[i]), z: z[i] });
    }
    return { rows, nf, no, dfF };
  }

  // ---------------------------------------------------------------- sentence tone
  // For sentences whose interview is in `mask`: per word, how many sampled sentences use it and the sum of their scores.
  sentStats(view, mask) {
    const sum = new Float64Array(view.nCols), sq = new Float64Array(view.nCols), cnt = new Uint32Array(view.nCols), stamp = new Int32Array(view.nCols).fill(-1), col = view.col, p = this.sPtr, t = this.sTok;
    for (let s = 0; s < this.nS; s++) {
      if (!mask[this.sDoc[s]]) continue;
      const v = this.sComp[s] / 10000;
      for (let k = p[s], e = p[s + 1]; k < e; k++) { const c = col[t[k]]; if (c >= 0 && stamp[c] !== s) { stamp[c] = s; sum[c] += v; sq[c] += v * v; cnt[c]++; } }
    }
    return { sum, sq, cnt };
  }
  // The usual tone: every sampled sentence of the interviews in scope (mean, variance, count).
  sentBase(scope) {
    return this.memo('sbase:' + scope.key, () => {
      let n = 0, sum = 0, sq = 0;
      for (let s = 0; s < this.nS; s++) { if (!scope.mask[this.sDoc[s]]) continue; const v = this.sComp[s] / 10000; n++; sum += v; sq += v * v; }
      const mean = n ? sum / n : 0;
      return { n, mean, varc: n > 1 ? (sq - n * mean * mean) / (n - 1) : 0 };
    });
  }
  // +1 or −1 when a group of sentences (count, sum, sum of squares) differs from the usual tone at the 5% level
  // (two-sided test of two means with unequal variances); 0 when it does not.
  sentSig(n, sum, sq, base) {
    if (n < 8 || base.n < 8) return 0;
    const m = sum / n, v = Math.max(0, (sq - n * m * m) / (n - 1)), se = Math.sqrt(v / n + base.varc / base.n);
    if (!(se > 0)) return 0;
    const z = (m - base.mean) / se;
    return z > 1.96 ? 1 : z < -1.96 ? -1 : 0;
  }
  sentMeanAny(view, cols, mask, minN = 8) {                   // SentIndex.mean_for with several columns
    if (!cols.length) return [null, 0];
    const want = new Uint8Array(view.nCols); for (const c of cols) want[c] = 1;
    const col = view.col, p = this.sPtr, t = this.sTok; let n = 0, sum = 0, sq = 0;
    for (let s = 0; s < this.nS; s++) {
      if (mask && !mask[this.sDoc[s]]) continue;
      for (let k = p[s], e = p[s + 1]; k < e; k++) { const c = col[t[k]]; if (c >= 0 && want[c]) { const v = this.sComp[s] / 10000; n++; sum += v; sq += v * v; break; } }
    }
    return [n >= minN ? sum / n : null, n, sum, sq];
  }

  // ---------------------------------------------------------------- the map
  async globe(opts) {
    const name = `globe_L${opts.lemma ? 1 : 0}S${opts.stop ? 1 : 0}.json`;
    if (!this.globes.has(name)) this.globes.set(name, await getJSON(this.source, `${this.lang}/${name}`));
    return this.globes.get(name);
  }
  // landscape.focus through terrain.focus_for: the term's interviews, its ten most tied words, heat and tone for the map.
  async focus(term, keyword, opts, scopeSpec, onProgress) {
    const scope = this.scope(scopeSpec), view = this.view(opts.lemma, opts.stop), globe = await this.globe(opts);
    let q = keyword && keyword.trim() !== toQuery(term).trim() ? keyword : toQuery(term);
    const mo = { lemma: opts.lemma, prefix: opts.prefix };
    const terms = this.positiveTerms(q, mo), cols = this.viewMatching(view, this.seedsForGraph(terms), opts.prefix);
    const focal = await this.match(q, mo, scope, onProgress);
    if (focal.n < 5) throw new RangeError(`Fewer than five interviews${scope.plain ? '' : ' in your selection'} use “${term}”.`);
    const exclude = cols.map(c => view.names[c]);
    const { rows, dfF } = this.associations(view, focal, scope, cols, Math.max(5, Math.floor(focal.n * 0.01)));
    const rel = rows.filter(r => r.lift >= 1.5 && okWord(r.term)).map(r => ({ ...r, score: r.with_seed * Math.log(r.lift) })).sort((a, b) => b.score - a.score).slice(0, 10);
    const liftOf = new Map(rows.map(r => [r.term, r.lift]));
    const st = this.sentStats(view, focal.mask), heat = {}, sent_map = {};
    const r3 = x => Math.round(x * 1000) / 1000, r4 = x => Math.round(x * 10000) / 10000;
    for (const g of globe.words) {
      const L = liftOf.get(g.w);
      heat[g.w] = L === undefined ? 0 : r3(Math.max(0, Math.min(1, Math.log(Math.max(L, 1e-9)) / Math.log(4))));
      const c = view.byName.get(g.w);
      if (c !== undefined && st.cnt[c] >= 10) sent_map[g.w] = r3(st.sum[c] / st.cnt[c]);
    }
    const [s0, n0, sum0, sq0] = this.sentMeanAny(view, cols, scope.mask), base = this.sentBase(scope);
    const related = rel.map(r => ({ w: r.term, n: r.with_seed, share: r4(r.share), share_else: r4(r.share_else), lift: r3(r.lift),
      sent: st.cnt[r.col] >= 8 ? r3(st.sum[r.col] / st.cnt[r.col]) : null, sent_n: st.cnt[r.col], sent_sig: this.sentSig(st.cnt[r.col], st.sum[r.col], st.sq[r.col], base) }));
    return { term, n: focal.n, n_all: scope.n, share: focal.n / Math.max(1, scope.n), sent: s0, sent_n: n0, sent_sig: this.sentSig(n0, sum0, sq0, base), words: exclude, related, heat, sent_map,
      excerpts: {}, matched: exclude.slice(0, 12), scope_note: this.scopeNote(scopeSpec), q, focalKey: focal.key };
  }
  scopeNote(spec) {
    const s = this.scope(spec);
    if (s.plain) return '';
    const bits = [], cs = spec.countries || [];
    if (cs.length) bits.push(cs.slice(0, 3).map(c => this.countryName(c)).join(', ') + (cs.length > 3 ? ` and ${cs.length - 3} more` : ''));
    if ((spec.cw || 'hide') !== 'hide') bits.push('sensitive interviews ' + (spec.cw === 'show' ? 'included' : 'only'));
    if (spec.ids && spec.ids.length) bits.push(`${spec.ids.length.toLocaleString()} picked interviews`);
    return 'interviews in your selection (' + bits.join('; ') + ')';
  }
  // A few short sentences per word from the interviews that mention the term (shown when a peak is hovered).
  async excerpts(focalMask, words, opts, per = 3, maxDocs = 160) {
    const rows = []; for (let d = 0; d < this.n; d++) if (focalMask[d]) rows.push(d);
    let seed = 1; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    const pick = rows.slice(0, maxDocs), texts = await this.text.texts(pick);
    const want = words.map(w => [w, new RegExp('\\b(?:' + this.formsOf(w.toLowerCase()).map(escRe).join('|') + ')\\b', 'i')]);
    const out = Object.fromEntries(words.map(w => [w, []]));
    for (const d of pick) {
      for (let s of (texts.get(d) || '').split(SPLIT)) {
        s = (s || '').split(/\s+/).filter(Boolean).join(' ');
        if (s.length < 30 || s.length > 260) continue;
        for (const [w, rx] of want) if (out[w].length < per && rx.test(s)) out[w].push({ id: this.ids[d], s });
      }
      if (want.every(([w]) => out[w].length >= per)) break;
    }
    return out;
  }
  // landscape.top_conversations: the interviews in scope that use a word (any of its forms) most often, with a sentence or two.
  // The interviews that use a word most, k at a time: offset 0 gives the first k, offset k the next, and so on.
  async top(word, opts, scopeSpec, k = 10, offset = 0) {
    const scope = this.scope(scopeSpec);
    let res, rxs;
    if (/[*?,;"()\/]|\s/.test(word)) {                          // not one plain word: match it the way Analyze does
      const q = toQuery(word), mo = { lemma: opts.lemma, prefix: opts.prefix };
      res = await this.match(q, mo, scope);
      rxs = this.positiveTerms(q, mo).map(t => t[1]);
    } else {
      const mo = { lemma: true, prefix: false };
      res = await this.match(word.toLowerCase(), mo, scope);
      rxs = [this.termRegex('word', word.toLowerCase(), mo)];
    }
    const rows = this.memo(`toprows:${word}|${opts.lemma ? 1 : 0}${opts.prefix ? 1 : 0}|${scope.key}`, () => {      // sorted once, then read page by page
      const r = []; for (let d = 0; d < this.n; d++) if (res.mask[d]) r.push(d);
      return r.sort((a, b) => res.counts[b] - res.counts[a] || (this.ids[a] < this.ids[b] ? -1 : 1));
    });
    const pick = rows.slice(offset, offset + k), texts = await this.text.texts(pick);
    const rx = new RegExp(rxs.map(r => `(?:${r})`).join('|') || '$^', 'i');
    const top = pick.map(d => {
      const sents = (texts.get(d) || '').split(SPLIT).filter(s => s && rx.test(s)).map(s => s.split(/\s+/).filter(Boolean).join(' '));
      return { id: this.ids[d], country: this.countries[this.country[d]], n: res.counts[d], chars: this.chars[d], ex: sents.slice(0, 2).map(s => s.slice(0, 300)) };
    });
    return { word, total: res.n, top, rx: rxs, offset, more: offset + k < rows.length };
  }
  async transcript(id) {
    const row = this.rowOf.get(id);
    if (row === undefined) throw new Error(`Interview ${id} is not in this data.`);
    const turns = await this.text.transcript(row);
    return { id, country: this.countries[this.country[row]], language: this.lang, turns: turns.map(t => ({ r: t.r, t: t.t, q: t.q, i: t.i })) };
  }
  rows(mask) { const out = []; for (let d = 0; d < this.n; d++) if (mask[d]) out.push(d); return out; }
}
