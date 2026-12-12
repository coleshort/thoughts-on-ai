// analysis.js — the numbers behind the Analyze views. Each function names the reference routine it follows.
import { getBin, getJSON } from './store.js';
import { summarize, cohenD, newcombe, oddsRatio, chi2p2x2, bhFdr, wilson } from './engine.js';
import { PALETTE } from './charts.js';
import { esc } from './ui.js';

const F_ELIGIBLE = 1, F_STOP = 2;
const fmt = n => Number(n).toLocaleString('en-US');

// ------------------------------------------------------------------------------------------------ Words (flow.v_words)
// Counts follow textstats.tokenize: stopwords dropped before and after reducing a word to its lemma, unless stopwords are counted.
function wordCols(c, opts) {
  return c.memo(`wcols:${opts.lemma ? 1 : 0}${opts.stop ? 1 : 0}`, () => {
    const col = new Int32Array(c.V).fill(-1), names = [];
    const colOf = new Int32Array(opts.lemma ? c.lemmas.length : 0).fill(-1);
    for (let i = 0; i < c.V; i++) {
      if (!(c.tokFlags[i] & F_ELIGIBLE)) continue;
      if (!opts.stop && (c.tokFlags[i] & F_STOP)) continue;
      if (opts.lemma) {
        const L = c.tokLemma[i];
        if (!opts.stop && (c.lemmaFlags[L] & F_STOP)) continue;
        if (colOf[L] < 0) { colOf[L] = names.length; names.push(c.lemmas[L]); }
        col[i] = colOf[L];
      } else { col[i] = names.length; names.push(c.vocab[i]); }
    }
    return { col, names, n: names.length };
  });
}
function kept(df, cnt, minDf = 3, maxFeatures = 20000) {        // CountVectorizer(min_df, max_features)
  let idx = []; for (let i = 0; i < df.length; i++) if (df[i] >= minDf) idx.push(i);
  if (idx.length > maxFeatures) idx = idx.sort((a, b) => cnt[b] - cnt[a]).slice(0, maxFeatures);
  return new Set(idx);
}
export function words(c, opts, focal, scope) {
  const W = wordCols(c, opts), m = W.n, hasQ = !!focal;
  const dfF = new Uint32Array(m), cntF = new Uint32Array(m), dfR = new Uint32Array(m), cntR = new Uint32Array(m), stamp = new Int32Array(m).fill(-1);
  const ptr = c.docPtr, tok = c.tok, tf = c.tf, sm = scope.mask, fm = hasQ ? focal.mask : sm;
  for (let d = 0; d < c.n; d++) {
    if (!sm[d]) continue;
    const isF = fm[d] === 1, df = isF ? dfF : dfR, cnt = isF ? cntF : cntR;
    for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const j = W.col[tok[k]]; if (j < 0) continue; cnt[j] += tf[k]; if (stamp[j] !== d) { stamp[j] = d; df[j]++; } }
  }
  const nF = hasQ ? focal.n : scope.n, nR = hasQ ? scope.n - focal.n : 0;
  if (nF < 10) return { error: 'Too few interviews to count words.' };
  const kF = kept(dfF, cntF);
  if (!kF.size) return { error: 'No words repeat often enough to count.' };
  const common = [...kF].sort((a, b) => cntF[b] - cntF[a]).slice(0, 20).map(j => ({ term: W.names[j], count: cntF[j], docs: dfF[j], pct: 100 * dfF[j] / nF }));
  let distinct = null;
  if (hasQ && nR >= 10) {
    const kR = kept(dfR, cntR), terms = [...new Set([...kF, ...kR])];
    const ya = terms.map(j => (kF.has(j) ? dfF[j] : 0)), yb = terms.map(j => (kR.has(j) ? dfR[j] : 0));
    let n0 = 0, na = 0, nb = 0; for (let i = 0; i < terms.length; i++) { n0 += ya[i] + yb[i]; na += ya[i]; nb += yb[i]; }
    const a0 = Math.sqrt(n0);
    distinct = terms.map((j, i) => {                             // stats.weighted_log_odds
      const al = a0 * (ya[i] + yb[i]) / n0, la = Math.log((ya[i] + al) / (na + a0 - ya[i] - al)), lb = Math.log((yb[i] + al) / (nb + a0 - yb[i] - al));
      return { term: W.names[j], z: (la - lb) / Math.sqrt(1 / (ya[i] + al) + 1 / (yb[i] + al)), logOdds: la - lb, pctF: 100 * ya[i] / nF, pctR: 100 * yb[i] / nR };
    }).sort((a, b) => b.z - a.z);
  }
  return { common, distinct, nF, nR };
}

// ------------------------------------------------------------------------------------------------ Sentiment
// From the one-in-ten sentence sample (the sample stands in for scoring every sentence).
export function sentiment(c, termSets, focal, scope, capBase = 8000) {
  // each term is either any-of a set of words, or (phrases) all-of several sets; every set gets one bit
  const nT = termSets.length, bits = new Uint32Array(c.V), defs = []; let nb = 0;
  for (const t of termSets) {
    const groups = t.ids ? [t.ids] : t.needs, mine = [];
    for (const g of groups) { if (nb >= 31) break; for (const id of g) bits[id] |= (1 << nb); mine.push(1 << nb); nb++; }
    defs.push({ any: !!t.ids, mask: mine.reduce((x, y) => x | y, 0) });
  }
  const per = termSets.map(() => []), T = [], S = [], O = [], docsT = new Set(), p = c.sPtr, st = c.sTok;
  for (let s = 0; s < c.nS; s++) {
    const d = c.sDoc[s]; if (!scope.mask[d]) continue;
    let b = 0; for (let k = p[s], e = p[s + 1]; k < e; k++) b |= bits[st[k]];
    const v = c.sComp[s] / 10000; let any = false;
    for (let i = 0; i < nT; i++) { const df = defs[i]; if (df.mask && (df.any ? (b & df.mask) !== 0 : (b & df.mask) === df.mask)) { any = true; if (focal.mask[d]) { per[i].push(v); T.push(v); } } }
    if (focal.mask[d]) { if (any) docsT.add(d); else S.push(v); } else if (!any) O.push(v);
  }
  const sample = (arr, cap) => {                                  // seeded, so the same question gives the same answer
    if (arr.length <= cap) return arr;
    let seed = 1; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; }
    return a.slice(0, cap);
  };
  const t = summarize(T), same = summarize(sample(S, capBase)), oth = summarize(sample(O, capBase));
  const byTerm = termSets.map((ts, i) => ({ term: ts.label, ...summarize(per[i]) })).filter(r => r.n > 0).sort((a, b) => a.mean - b.mean);
  return { t, same, oth, dSame: cohenD(t, same), dOth: cohenD(t, oth), byTerm, nInterviews: docsT.size, nSentences: c.nS };
}

// ------------------------------------------------------------------------------------------------ Compare
async function lazyBin(c, name) { if (!c['_' + name]) c['_' + name] = getBin(c.source, `${c.lang}/${name}.bin`); return c['_' + name]; }

export async function compareMeasures(c, focal, scope) {         // flow.v_compare, "Per-interview measures"
  const M = await lazyBin(c, 'measures'), names = M.meta.names, n = M.meta.n, out = [];
  for (let j = 0; j < names.length; j++) {
    const col = M.arrays.m.subarray(j * n, (j + 1) * n);
    let na = 0, sa = 0, qa = 0, nb = 0, sb = 0, qb = 0;
    for (let d = 0; d < n; d++) { if (!scope.mask[d]) continue; const v = col[d]; if (v !== v) continue; if (focal.mask[d]) { na++; sa += v; qa += v * v; } else { nb++; sb += v; qb += v * v; } }
    if (na + nb <= 50 || na < 2 || nb < 2) continue;
    const ma = sa / na, mb = sb / nb, va = (qa - na * ma * ma) / (na - 1), vb = (qb - nb * mb * mb) / (nb - 1);
    const sp = Math.sqrt(((na - 1) * va + (nb - 1) * vb) / (na + nb - 2));
    if (!(sp > 0)) continue;
    out.push({ measure: M.meta.pretty[j].replace('(VADER compound)', '(tone score)'), def: M.meta.defs[j], withTerms: ma, others: mb, diff: ma - mb, d: (ma - mb) / sp, n: na + nb });
  }
  const se = Math.sqrt(1 / Math.max(1, focal.n) + 1 / Math.max(1, scope.n - focal.n));
  for (const r of out) { r.lo = r.d - 1.96 * se; r.hi = r.d + 1.96 * se; }
  return out.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
}
export async function tagMeta(c) { const T = await lazyBin(c, 'tags'); return T.meta; }
function tagCounts(c, T, focal, scope) {
  const kf = new Uint32Array(T.meta.tags.length), ko = new Uint32Array(T.meta.tags.length), p = T.arrays.tPtr, ids = T.arrays.tIds;
  for (let d = 0; d < c.n; d++) { if (!scope.mask[d]) continue; const a = focal.mask[d] ? kf : ko; for (let k = p[d], e = p[d + 1]; k < e; k++) a[ids[k]]++; }
  return { kf, ko };
}
export async function compareAnswers(c, qid, tlist, focal, scope) {  // flow.answer_shares
  const T = await lazyBin(c, 'tags'), { kf, ko } = c.memo(`tagc:${focal.key}`, () => tagCounts(c, T, focal, scope));
  const rows = []; let nf = 0, no = 0;
  T.meta.tags.forEach((t, i) => { if (t.k === 'A' && t.q === qid && t.l === tlist && (kf[i] || ko[i])) { rows.push({ answer: t.a, kf: kf[i], ko: ko[i] }); nf += kf[i]; no += ko[i]; } });
  if (!nf || !no) return { rows: [], nf, no };
  for (const r of rows) { r.pctF = 100 * r.kf / nf; r.pctO = 100 * r.ko / no; r.diff = r.pctF - r.pctO; const [lo, hi] = newcombe(r.kf, nf, r.ko, no); r.lo = 100 * lo; r.hi = 100 * hi; }
  return { rows: rows.sort((a, b) => b.pctF - a.pctF), nf, no };
}
export async function compareTags(c, focal, scope) {              // stats.compare_prevalence over every top- and second-level tag
  const T = await lazyBin(c, 'tags'), { kf, ko } = c.memo(`tagc:${focal.key}`, () => tagCounts(c, T, focal, scope));
  const na = focal.n, nb = scope.n - focal.n, rows = [];
  T.meta.tags.forEach((t, i) => {
    if (t.k !== 'T' || !(kf[i] || ko[i])) return;
    const ka = kf[i], kb = ko[i], [lo, hi] = newcombe(ka, na, kb, nb), [or] = oddsRatio(ka, na, kb, nb);
    rows.push({ tag: t.t, pctA: 100 * ka / na, pctB: 100 * kb / nb, diff: 100 * (ka / na - kb / nb), lo: 100 * lo, hi: 100 * hi, or, p: chi2p2x2(ka, na - ka, kb, nb - kb) });
  });
  const q = bhFdr(rows.map(r => (r.p === r.p ? r.p : 1)));
  rows.forEach((r, i) => { r.q = q[i]; });
  return rows.sort((a, b) => a.q - b.q);
}

// ------------------------------------------------------------------------------------------------ Similar
// Closeness of each interview to a text: shared words, rare words weighing more (TF-IDF with sublinear counts, cosine).
export function similar(c, opts, text, scope) {
  const W = wordCols(c, opts), m = W.n, ptr = c.docPtr, tok = c.tok, tf = c.tf, sm = scope.mask;
  const base = c.memo(`sim:${opts.lemma ? 1 : 0}${opts.stop ? 1 : 0}:${scope.key}`, () => {
    const df = new Uint32Array(m), stamp = new Int32Array(m).fill(-1);
    for (let d = 0; d < c.n; d++) { if (!sm[d]) continue; for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const j = W.col[tok[k]]; if (j >= 0 && stamp[j] !== d) { stamp[j] = d; df[j]++; } } }
    const idf = new Float32Array(m); for (let j = 0; j < m; j++) idf[j] = Math.log((1 + scope.n) / (1 + df[j])) + 1;
    const norm = new Float32Array(c.n), acc = new Float32Array(m), touched = [];
    for (let d = 0; d < c.n; d++) {
      if (!sm[d]) continue;
      touched.length = 0;
      for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const j = W.col[tok[k]]; if (j < 0) continue; if (acc[j] === 0) touched.push(j); acc[j] += tf[k]; }
      let s = 0; for (const j of touched) { const w = (1 + Math.log(acc[j])) * idf[j]; s += w * w; acc[j] = 0; }
      norm[d] = Math.sqrt(s);
    }
    return { idf, norm };
  });
  const q = new Map();
  for (const w of (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [])) { const i = c.tokId.get(w); if (i === undefined) continue; const j = W.col[i]; if (j >= 0) q.set(j, (q.get(j) || 0) + 1); }
  const qw = new Float32Array(m); let qn = 0;
  for (const [j, n] of q) { qw[j] = (1 + Math.log(n)) * base.idf[j]; qn += qw[j] * qw[j]; }
  qn = Math.sqrt(qn);
  const sims = new Float32Array(c.n), acc = new Float32Array(m), touched = [];
  if (qn > 0) for (let d = 0; d < c.n; d++) {
    if (!sm[d]) continue;
    touched.length = 0;
    for (let k = ptr[d], e = ptr[d + 1]; k < e; k++) { const j = W.col[tok[k]]; if (j < 0 || qw[j] === 0) continue; if (acc[j] === 0) touched.push(j); acc[j] += tf[k]; }
    let dot = 0; for (const j of touched) { dot += (1 + Math.log(acc[j])) * base.idf[j] * qw[j]; acc[j] = 0; }
    sims[d] = base.norm[d] > 0 ? dot / (base.norm[d] * qn) : 0;
  }
  return { sims, known: q.size };
}

// ------------------------------------------------------------------------------------------------ word graphs (termindex.ego / web)
function cooc(c, view, mask, cols) {
  const k = cols.length, pos = new Int32Array(view.nCols).fill(-1), M = Array.from({ length: k }, () => new Uint32Array(k)), stamp = new Int32Array(k).fill(-1), here = [];
  cols.forEach((cc, i) => { pos[cc] = i; });
  const ptr = c.docPtr, tok = c.tok, col = view.col;
  for (let d = 0; d < c.n; d++) {
    if (!mask[d]) continue;
    here.length = 0;
    for (let q = ptr[d], e = ptr[d + 1]; q < e; q++) { const cc = col[tok[q]]; if (cc < 0) continue; const i = pos[cc]; if (i >= 0 && stamp[i] !== d) { stamp[i] = d; here.push(i); } }
    for (let a = 0; a < here.length; a++) for (let b = a; b < here.length; b++) { M[here[a]][here[b]]++; if (a !== b) M[here[b]][here[a]]++; }
  }
  return M;
}
// Greedy modularity (Clauset, Newman & Moore): merge the pair of groups that raises modularity most, until none does.
function communities(n, edges) {
  let m2 = 0; const deg = new Float64Array(n);
  for (const [i, j, w] of edges) { deg[i] += w; deg[j] += w; m2 += 2 * w; }
  if (!m2) return [Array.from({ length: n }, (_, i) => i)];
  const comm = new Map(); for (let i = 0; i < n; i++) comm.set(i, { members: [i], a: deg[i] / m2, e: new Map() });
  for (const [i, j, w] of edges) { if (i === j) continue; comm.get(i).e.set(j, (comm.get(i).e.get(j) || 0) + w / m2); comm.get(j).e.set(i, (comm.get(j).e.get(i) || 0) + w / m2); }
  for (;;) {
    let best = 0, bi = -1, bj = -1;
    for (const [i, ci] of comm) for (const [j, eij] of ci.e) { if (j <= i) continue; const dq = 2 * (eij - ci.a * comm.get(j).a); if (dq > best + 1e-12) { best = dq; bi = i; bj = j; } }
    if (bi < 0) break;
    const A = comm.get(bi), B = comm.get(bj);
    A.members.push(...B.members); A.a += B.a;
    for (const [k, w] of B.e) { if (k === bi) continue; A.e.set(k, (A.e.get(k) || 0) + w); const K = comm.get(k); K.e.set(bi, (K.e.get(bi) || 0) + w); K.e.delete(bj); }
    A.e.delete(bj); comm.delete(bj);
  }
  return [...comm.values()].map(x => x.members).sort((a, b) => b.length - a.length);
}
function declutter(nodes, sizeKey, keepCenter = 0, iters = 120) {   // termindex._declutter
  if (nodes.length < 2) return nodes;
  const px = 1 / 250, mx = Math.max(1, ...nodes.map(n => n[sizeKey]));
  const rad = nodes.map(n => (6 + 20 * Math.sqrt(n[sizeKey] / mx)) * px), fs = nodes.map(n => 11 + 5 * Math.sqrt(n[sizeKey] / mx));
  const halfW = nodes.map((n, i) => Math.max(rad[i], String(n.label).length * fs[i] * 0.31 * px)), xy = nodes.map(n => [n.x, n.y]);
  for (let it = 0; it < iters; it++) {
    let moved = false;
    for (let i = 0; i < xy.length; i++) for (let j = i + 1; j < xy.length; j++) {
      const dx = xy[j][0] - xy[i][0], dy = xy[j][1] - xy[i][1], needX = halfW[i] + halfW[j] + 4 * px, needY = rad[i] + rad[j] + 16 * px;
      if (Math.abs(dx) < needX && Math.abs(dy) < needY) {
        const ox = needX - Math.abs(dx), oy = needY - Math.abs(dy);
        if (ox / needX < oy / needY) { const s = dx >= 0 ? 1 : -1; xy[i][0] -= s * ox / 2; xy[j][0] += s * ox / 2; }
        else { const s = dy >= 0 ? 1 : -1; xy[i][1] -= s * oy / 2; xy[j][1] += s * oy / 2; }
        moved = true;
      }
    }
    if (keepCenter) for (let i = 0; i < xy.length; i++) if (Math.abs(xy[i][0]) < 0.40 + halfW[i] && Math.abs(xy[i][1]) < 0.09 + rad[i] + 14 * px) { xy[i][1] = (xy[i][1] >= 0 ? 1 : -1) * (0.09 + rad[i] + 14 * px + 1e-3); moved = true; }
    if (!moved) break;
  }
  const m = Math.max(1, ...xy.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1]))));
  return nodes.map((n, i) => ({ ...n, x: xy[i][0] / m, y: xy[i][1] / m }));
}
const KEY = { z: 'z', pmi: 'pmi', jaccard: 'jaccard', count: 'with_seed', lift: 'lift' };

export function ego(c, opts, focal, scope, seedCols, topN = 36, minCo = 15, measure = 'z') {
  const view = c.view(opts.lemma, opts.stop), { rows, nf, no } = c.associations(view, focal, scope, seedCols, minCo);
  if (!rows.length || !nf) return { nodes: [], edges: [], assoc: [], nf, no };
  const key = KEY[measure], assoc = rows.slice().sort((a, b) => b[key] - a[key]), top = assoc.slice(0, topN), cols = top.map(r => r.col);
  const Cm = cooc(c, view, scope.mask, cols);
  let E = [];
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) { const cc = Cm[i][j]; if (cc >= minCo) E.push({ i, j, source: top[i].term, target: top[j].term, count: cc, jaccard: cc / Math.max(1, Cm[i][i] + Cm[j][j] - cc) }); }
  const comms = E.length ? communities(cols.length, E.map(e => [e.i, e.j, e.jaccard])) : [cols.map((_, i) => i)];
  const order = [], group = new Map();
  comms.forEach((members, gi) => { members.slice().sort((a, b) => top[b][key] - top[a][key]).forEach(i => { order.push(i); group.set(i, gi); }); });
  if (E.length) {                                                 // draw each word's four strongest ties
    E.sort((a, b) => b.jaccard - a.jaccard); const keep = new Set();
    for (let w = 0; w < cols.length; w++) E.filter(e => e.i === w || e.j === w).slice(0, 4).forEach(e => keep.add(e));
    E = E.filter(e => keep.has(e));
  }
  const smax = Math.max(...top.map(r => r[key])), smin = Math.min(...top.map(r => r[key]));
  let nodes = order.map((i, k) => {
    const r = top[i], ang = 2 * Math.PI * k / Math.max(1, order.length) + 0.3, rel = smax > smin ? (r[key] - smin) / (smax - smin) : 0.5, radius = 0.32 + 0.66 * (1 - rel);
    return { id: r.term, label: r.term, x: radius * Math.cos(ang), y: radius * Math.sin(ang), group: group.get(i), with_seed: r.with_seed, docs: r.with_seed + r.with_others, assoc: r[key], lift: r.lift, z: r.z, share: r.share, share_else: r.share_else };
  });
  nodes = declutter(nodes, 'with_seed', 0.2);
  return { nodes, edges: E, assoc, nf, no };
}

function spring(n, edges, k, seed = 1, iterations = 50) {         // Fruchterman–Reingold, as networkx.spring_layout
  let s = seed >>> 0; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pos = Array.from({ length: n }, () => [rnd(), rnd()]), A = Array.from({ length: n }, () => new Float64Array(n));
  for (const [i, j, w] of edges) { A[i][j] = w; A[j][i] = w; }
  let t = 0.1; const dt = t / (iterations + 1);
  for (let it = 0; it < iterations; it++) {
    const disp = pos.map(() => [0, 0]);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = pos[i][0] - pos[j][0], dy = pos[i][1] - pos[j][1], d = Math.max(0.01, Math.hypot(dx, dy)), f = k * k / (d * d) - A[i][j] * d / k;
      disp[i][0] += dx * f; disp[i][1] += dy * f;
    }
    for (let i = 0; i < n; i++) { const len = Math.max(0.01, Math.hypot(disp[i][0], disp[i][1])); pos[i][0] += disp[i][0] * t / len; pos[i][1] += disp[i][1] * t / len; }
    t -= dt;
  }
  const cx = pos.reduce((a, p) => a + p[0], 0) / n, cy = pos.reduce((a, p) => a + p[1], 0) / n;
  return pos.map(p => [p[0] - cx, p[1] - cy]);
}
export function web(c, opts, mask, nMask, topN = 40, minCo = 15) {
  const view = c.view(opts.lemma, opts.stop), d = c.df(view, mask);
  let cols = Array.from(d.keys()).sort((a, b) => d[b] - d[a]).slice(0, topN).filter(j => d[j] >= Math.max(1, minCo));
  if (cols.length < 3) return { nodes: [], edges: [] };
  const Cm = cooc(c, view, mask, cols), words = cols.map(j => view.names[j]);
  let E = [];
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) { const cc = Cm[i][j]; if (cc >= minCo) E.push({ i, j, source: words[i], target: words[j], count: cc, jaccard: cc / Math.max(1, Cm[i][i] + Cm[j][j] - cc) }); }
  if (E.length) { E.sort((a, b) => b.jaccard - a.jaccard); const keep = new Set(); for (let w = 0; w < cols.length; w++) E.filter(e => e.i === w || e.j === w).slice(0, 5).forEach(e => keep.add(e)); E = E.filter(e => keep.has(e)); }
  const comms = E.length ? communities(cols.length, E.map(e => [e.i, e.j, e.jaccard])) : [cols.map((_, i) => i)], group = new Map();
  comms.forEach((mem, gi) => mem.forEach(i => group.set(i, gi)));
  const pos = spring(cols.length, E.map(e => [e.i, e.j, e.jaccard]), 1.6 / Math.sqrt(Math.max(1, cols.length)));
  const sx = Math.max(1e-9, ...pos.map(p => Math.abs(p[0]))), sy = Math.max(1e-9, ...pos.map(p => Math.abs(p[1])));
  const nodes = declutter(words.map((w, i) => ({ id: w, label: w, x: pos[i][0] / sx * 0.95, y: pos[i][1] / sy * 0.95, group: group.get(i) || 0, docs: d[cols[i]], with_seed: d[cols[i]] })), 'docs');
  return { nodes, edges: E, n: nMask };
}
const THEME = { panel: '#1d2025', border: '#2a2e34', text: '#e7e5e0', muted: '#9aa0a7', edge: '#8b929b', ink: '#e7e5e0', onink: '#141619', tipbg: '#101215' };
export function egoData(g, hubText, measure = 'z', height = 640) {     // graphview.ego_data
  const mx = Math.max(1, ...g.nodes.map(n => n.with_seed)), out = g.nodes.map(r => ({
    id: r.id, label: r.label, x: r.x, y: r.y, r: +(6 + 20 * Math.sqrt(r.with_seed / mx)).toFixed(1), fs: +(11 + 5 * Math.sqrt(r.with_seed / mx)).toFixed(1), color: PALETTE[r.group % PALETTE.length], bold: false,
    tip: `<b style='font-size:13.5px'>${esc(r.label)}</b><br><b>${(r.share * 100).toFixed(0)}%</b> of the interviews that mention your terms use this word (${fmt(r.with_seed)} of ${fmt(g.nf)}).<br>Among the other ${fmt(g.no)} interviews, ${(r.share_else * 100).toFixed(1)}% do.<br>So it is <b>${r.lift.toFixed(1)} times as common</b> alongside your terms (first share ÷ second).<br><span style='opacity:.7'>Distinctiveness score ${r.z.toFixed(1)}: higher means the gap is larger and rests on more interviews.</span><br><span style='opacity:.7'>click: read its interviews · double-click: redraw around it</span>` }));
  const wmax = Math.max(1e-9, ...g.edges.map(e => e.jaccard)), edges = g.edges.map(e => ({ s: e.source, t: e.target, w: +(0.6 + 2.6 * e.jaccard / wmax).toFixed(2), o: +(0.10 + 0.35 * e.jaccard / wmax).toFixed(3) }));
  out.push({ id: '__hub__', label: '', x: 0, y: 0, r: 0.1, fs: 1, color: 'transparent', tip: '', bold: false });
  for (const r of g.nodes.slice().sort((a, b) => b.assoc - a.assoc).slice(0, 6)) edges.push({ s: '__hub__', t: r.id, w: 1.1, o: 0.18, hub: true });
  return { nodes: out, edges, theme: THEME, height, hub: hubText, recenter: true, sig: `ego:${hubText}:${out.length}:${measure}:${g.nf}`,
    hint: 'Hover a word for its numbers · click to read its interviews · double-click to redraw around it · scroll to zoom, drag to pan' };
}
export function webData(g, label, height = 640) {                      // graphview.web_data
  const mx = Math.max(1, ...g.nodes.map(n => n.docs)), out = g.nodes.map(r => ({
    id: r.id, label: r.label, x: r.x, y: r.y, r: +(5 + 18 * Math.sqrt(r.docs / mx)).toFixed(1), fs: +(10.5 + 4.5 * Math.sqrt(r.docs / mx)).toFixed(1), color: PALETTE[r.group % PALETTE.length], bold: false,
    tip: `<b style='font-size:13.5px'>${esc(r.label)}</b><br>used in <b>${fmt(r.docs)}</b> of ${fmt(g.n)} ${label} (${(100 * r.docs / Math.max(1, g.n)).toFixed(0)}%)<br>Words of the same color tend to appear in the same interviews.<br><span style='opacity:.7'>click: read its interviews · double-click: redraw around it</span>` }));
  const wmax = Math.max(1e-9, ...g.edges.map(e => e.jaccard));
  return { nodes: out, edges: g.edges.map(e => ({ s: e.source, t: e.target, w: +(0.5 + 3 * e.jaccard / wmax).toFixed(2), o: +(0.12 + 0.4 * e.jaccard / wmax).toFixed(3) })), theme: THEME, height, hub: null, recenter: true,
    sig: `web:${out.length}:${g.n}`, hint: 'Hover a word · click to read its interviews · double-click to redraw around it · scroll to zoom, drag to pan' };
}
export async function dots(c) { if (!c._dots) c._dots = getJSON(c.source, `${c.lang}/dots.json`); return c._dots; }
export { wilson };
