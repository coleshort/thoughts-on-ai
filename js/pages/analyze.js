// analyze.js — compare the interviews that mention your terms with those that do not.
import { h, clear, esc, fmt, ticks, toggle, segmented, toast, highlight, excerpt, countryPicker } from '../ui.js';
import { toQuery, sizeWord } from '../engine.js';
import * as A from '../analysis.js';
import { hbar, stacked, dotCI, dumbbell, distro, PALETTE, FOCAL, OTHER } from '../charts.js';
import graph, { GRAPH_CSS } from '../graph.js';

const VIEWS = ['Map', 'Interviews', 'Words', 'Sentiment', 'Similar', 'Compare'];
const VIEW_HELP = {
  Map: 'The words used most in the interviews that mention your terms, compared with the rest. Hover a word for its numbers; click it to read interviews.',
  Interviews: 'Read every passage that mentions your terms, or the list of matching interviews.',
  Words: 'The words these interviews use most, and the ones that set them apart from the others.',
  Sentiment: 'Sentiment toward your terms: sentences that mention them, scored one by one and set against the same people’s other sentences.',
  Similar: 'Interviews whose wording is closest to a text you write.',
  Compare: 'How interviews with your terms answer each interview question, against the others.',
};
const EXAMPLE = 'hire, hiring, employee*, staff';
const P = { view: 'Map', mapMode: null, ivMode: 'Mentions in context', cmpMode: 'Answers to each interview question', cmpQ: null, simText: null, simThr: 0.15, simThrFor: null, dotColor: 'cluster', dotCountries: null, page: 0, example: false };
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const inWords = notes => h('div', { class: 'words', html: notes.map(md).join('<br>') });
const need = el => { el.append(h('p', { class: 'note box' }, 'Type one or more terms in the bar above, then press Analyze. This view compares the interviews that mention them with the others.')); };

export async function render(root, ctx, arg) {
  const c = ctx.corpus;
  if (arg.view && VIEWS.includes(arg.view)) P.view = arg.view;
  let run = 0;
  const terms = h('input', { class: 'inp', type: 'text', value: ctx.sel.terms || '', placeholder: 'e.g. entrepreneur*, startup*, founder*', spellcheck: false, autocomplete: 'off' });
  const body = h('div'), headline = h('div'), exampleBox = h('div');
  const countryCounts = () => { const s = c.scope({ cw: ctx.sel.cw }), n = new Uint32Array(c.countries.length); for (let d = 0; d < c.n; d++) if (s.mask[d]) n[c.country[d]]++; return n; };
  const picker = () => countryPicker(c, countryCounts(), ctx.sel.countries, v => { ctx.sel.countries = v; });
  let pickerEl = picker();
  const go = () => { ctx.sel.terms = terms.value.trim(); P.page = 0; analyze(); };
  terms.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });

  const textPop = (() => {
    const wrap = h('div', { class: 'pop-wrap' }); let pop = null;
    const close = () => { if (pop) { pop.remove(); pop = null; document.removeEventListener('mousedown', out, true); } }, out = e => { if (!wrap.contains(e.target)) close(); };
    wrap.append(h('button', { class: 'btn', onclick: () => {
      if (pop) return close();
      const set = k => v => { ctx.opts = { ...ctx.opts, [k]: v }; analyze(); };
      pop = h('div', { class: 'pop', style: { width: '360px' } },
        h('div', { style: { display: 'grid', gap: '10px' } },
          toggle('Lemmas', ctx.opts.lemma, set('lemma')), h('div', { class: 'note' }, 'Count all forms of a word as one: went, goes and going become go.'),
          toggle('Word beginnings', ctx.opts.prefix, set('prefix')), h('div', { class: 'note' }, 'A typed word also matches longer words that begin with it: found also finds founder.'),
          toggle('Stopwords', ctx.opts.stop, set('stop')), h('div', { class: 'note' }, 'Count words such as the, and, it.')));
      wrap.append(pop); document.addEventListener('mousedown', out, true);
    } }, 'Text ▾'));
    return wrap;
  })();

  root.append(
    h('h1', {}, 'Analyze'),
    h('p', { class: 'subtle' }, 'Compare the interviews that mention your terms with those that do not. Enter terms, press Analyze, then choose a view.'),
    h('div', { class: 'box' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('label', { class: 'fld' }, 'Your terms'), terms),
        h('div', { style: { width: '230px' } }, h('label', { class: 'fld' }, 'Countries'), h('div', { id: 'an-countries' }, pickerEl)),
        c.nCw ? h('div', {}, toggle('Sensitive', ctx.sel.cw === 'show', v => { ctx.sel.cw = v ? 'show' : 'hide'; const host = root.querySelector('#an-countries'); pickerEl = picker(); clear(host).append(pickerEl); }, 'Include interviews that carry a content warning')) : null),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn accent', onclick: go }, 'Analyze'),
        h('button', { class: 'btn', onclick: () => { P.example = !P.example; paintExample(); } }, 'Analysis example'),
        textPop,
        h('button', { class: 'btn', onclick: () => { ctx.resetSelection(); ctx.opts = { lemma: ctx.defaults.lemma, prefix: ctx.defaults.prefix, stop: ctx.defaults.stop }; terms.value = ctx.sel.terms; P.page = 0; ctx.openPage('analyze'); } }, 'Reset'))),
    exampleBox, headline, body);

  function paintExample() {
    clear(exampleBox);
    if (!P.example) return;
    exampleBox.append(h('div', { class: 'box' },
      h('h3', { style: { marginTop: 0 } }, 'A worked example: how do people talk about hiring?'),
      h('p', { class: 'note', html: `<b>Step 1.</b> Type the terms <code>${esc(EXAMPLE)}</code>. Commas mean “any of these”; the star matches any ending. Press Analyze.` }),
      h('p', { class: 'note', html: '<b>Step 2.</b> Open <b>Map</b>. The words nearest the center are the ones these interviews use far more than the rest. Click a word to read the interviews behind it.' }),
      h('p', { class: 'note', html: '<b>Step 3.</b> Open <b>Sentiment</b>. Sentences that mention hiring or staff are scored for tone and compared with the same people’s other sentences, so each person serves as their own baseline.' }),
      h('p', { class: 'note', html: '<b>Step 4.</b> Open <b>Compare</b> to see how these participants answered each interview question, against everyone else. Then use <b>Save</b> to download the interviews.' }),
      h('button', { class: 'btn', onclick: () => { terms.value = EXAMPLE; go(); } }, 'Use these terms')));
  }
  paintExample();

  async function analyze() {
    const me = ++run, q = toQuery(ctx.sel.terms), scope = c.scope(ctx.scopeSpec()), mo = { lemma: ctx.opts.lemma, prefix: ctx.opts.prefix };
    clear(headline); clear(body);
    let focal = null;
    if (q) {
      const bar = ticks('Finding the interviews that mention your terms'); let shown = false;
      const timer = setTimeout(() => { shown = true; headline.append(bar); }, 250);
      try { focal = await c.match(q, mo, scope, (f, t) => bar.set(f, t)); }
      catch (e) { clearTimeout(timer); clear(headline).append(h('p', { class: 'warn box' }, e.name === 'ParseError' ? e.message : `The search could not run: ${e.message}`)); return; }
      clearTimeout(timer); if (shown) bar.remove();
    }
    if (me !== run) return;
    const pos = q ? c.positiveTerms(q, mo) : [];
    const X = { ctx, c, scope, focal, q, terms: pos, rx: pos.map(t => t[1]), opts: ctx.opts, rerun: analyze, setTerms: t => { terms.value = t; go(); } };
    const notes = [];
    if (ctx.sel.cw === 'hide' && c.nCw) notes.push(`${fmt(c.nCw)} sensitive interviews hidden`);
    if (ctx.sel.ids.length) notes.push(`limited to ${fmt(ctx.sel.ids.length)} picked interviews`);
    headline.append(...[h('p', { html: q
      ? `<span class="bignum">${fmt(focal.n)}</span> <span class="subtle">of ${fmt(scope.n)} interviews in scope mention your terms (${(100 * focal.n / Math.max(1, scope.n)).toFixed(1)}%). Each view compares them with the other ${fmt(scope.n - focal.n)}.</span>`
      : `<span class="bignum">${fmt(scope.n)}</span> <span class="subtle">interviews in scope. Type terms above to focus on the interviews that mention them.</span>` }),
      notes.length ? h('div', { class: 'note' }, notes.join(' · ')) : null,
      ctx.sel.ids.length ? h('button', { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => { ctx.sel.ids = []; ctx.sel.idsKey = null; analyze(); } }, 'Remove the picked interviews') : null].filter(Boolean));
    const help = h('p', { class: 'note' }), viewEl = h('div');
    const show = async () => {
      const mine = ++run; help.textContent = VIEW_HELP[P.view]; clear(viewEl);
      try { await VIEW[P.view](viewEl, X, () => mine === run); } catch (e) { console.error(e); viewEl.append(h('p', { class: 'warn' }, `This view could not be drawn: ${e.message}`)); }
    };
    body.append(h('div', { style: { margin: '16px 0 6px' } }, segmented(VIEWS, P.view, v => { P.view = v; P.page = 0; show(); })), help, viewEl);
    show();
  }
  analyze();
}

// ------------------------------------------------------------------------------------------------ shared pieces
// A list of interviews with an excerpt each, 20 at a time, in a dialog.
function listDialog(X, title, rows, regexes) {
  let shown = 0;
  const list = h('div'), more = h('button', { class: 'btn', onclick: () => add() }, 'Show more');
  const close = () => back.remove();
  const back = h('div', { class: 'modal-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'modal' }, h('div', { class: 'rd-head' }, h('div', { class: 'rd-title', html: title }), h('button', { class: 'btn ghost sm', onclick: close }, '✕')), h('div', { class: 'rd-body' }, list, more)));
  const ids = rows.map(d => X.c.ids[d]);
  async function add() {
    const part = rows.slice(shown, shown + 20); shown += part.length; more.style.display = shown < rows.length ? '' : 'none';
    const texts = await X.c.text.texts(part);
    for (const d of part) list.append(h('div', { class: 'turn user hit' },
      h('div', {}, h('div', { class: 'who' }, `${X.c.ids[d]} · ${X.c.countryName(X.c.countries[X.c.country[d]])}`), h('div', { class: 'tx', html: highlight(excerpt(texts.get(d) || '', regexes, 320), regexes) })),
      h('button', { class: 'btn sm', onclick: () => X.ctx.read(X.c.ids[d], { list: ids, regexes }) }, 'Read')));
  }
  document.body.append(back); add();
}
async function openWord(X, word, mask, nGroup, groupLabel) {
  const res = await X.c.match(word.toLowerCase(), { lemma: true, prefix: false }, { mask, key: 'w:' + (X.focal ? X.focal.key : X.scope.key) + groupLabel, n: nGroup });
  const rows = X.c.rows(res.mask).sort((a, b) => res.counts[b] - res.counts[a]);
  const rx = [X.c.termRegex('word', word.toLowerCase(), { lemma: true, prefix: false }), ...X.rx];
  listDialog(X, `<b>${esc(word)}</b> <span class="subtle">· used in ${fmt(rows.length)} of ${fmt(nGroup)} ${esc(groupLabel)}</span>`, rows, rx);
}
function mountGraph(el, data, onOpen, onCenter) {
  const host = h('div'); el.append(host);
  const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', {}, GRAPH_CSS));
  graph({ data, parentElement: root, setTriggerValue: (k, v) => { if (k === 'open') onOpen(String(v)); else if (k === 'center') onCenter(String(v)); } });
}

// ------------------------------------------------------------------------------------------------ views
const VIEW = {
  async Map(el, X) {
    const modes = ['Around your terms', 'Web of words', 'Interviews as dots'];
    if (!P.mapMode || (!X.q && P.mapMode === modes[0])) P.mapMode = X.q ? modes[0] : modes[1];
    const out = h('div');
    el.append(h('div', { style: { margin: '6px 0 12px' } }, segmented(modes, P.mapMode, v => { P.mapMode = v; draw(); }, 'radio')), out);
    const draw = async () => {
      clear(out);
      const { c, scope, focal, opts } = X;
      if (P.mapMode === 'Interviews as dots') return dotsView(out, X);
      if (P.mapMode === 'Around your terms') {
        if (!X.q || !focal.n) return need(out);
        const view = c.view(opts.lemma, opts.stop), seeds = c.viewMatching(view, c.seedsForGraph(X.terms), opts.prefix);
        const g = A.ego(c, opts, focal, scope, seeds);
        if (!g.nodes.length) { out.append(h('p', { class: 'warn box' }, 'No word is shared by enough of these interviews to draw the map. Try broader terms.')); return; }
        mountGraph(out, A.egoData(g, X.ctx.sel.terms), w => openWord(X, w, focal.mask, focal.n, 'interviews that mention your terms'), t => X.setTerms(t));
        out.append(h('p', { class: 'note' }, 'Words nearest the center are most tied to your terms; a shared color marks words that appear together. Click a word to read its interviews, or double-click it to redraw the map around it.'),
          h('p', { class: 'note', html: `<b>What this shows.</b> Every interview in scope is read: the ${fmt(g.nf)} that mention your terms and the other ${fmt(g.no)}. Words are ranked by how distinctive they are of your terms (common in interviews with your terms, rare in the rest); the strongest sit closest to the center. A line joins two words that often appear in the same interviews, and a shared color marks a group of such words. A larger circle means more interviews with your terms use the word.` }));
        const top = g.assoc.slice(0, 36);
        const tbl = h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['word', 'interviews with your terms', '% with your terms', '% of others', '× as likely', 'log-odds z'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
          h('tbody', {}, ...top.map(r => h('tr', {}, h('td', {}, r.term), h('td', { class: 'num' }, fmt(r.with_seed)), h('td', { class: 'num' }, (100 * r.share).toFixed(1)), h('td', { class: 'num' }, (100 * r.share_else).toFixed(2)), h('td', { class: 'num' }, r.lift.toFixed(2)), h('td', { class: 'num' }, r.z.toFixed(2))))));
        out.append(h('div', { class: 'cols', style: { marginTop: '14px' } }, h('div', { class: 'scroll', style: { maxHeight: '360px' } }, tbl),
          inWords(top.slice(0, 5).map(r => `“${r.term}” appears in ${(100 * r.share).toFixed(0)}% of interviews that mention your terms and ${(100 * r.share_else).toFixed(1)}% of the others (${r.lift.toFixed(1)}× as likely).`))));
        return;
      }
      const useF = !!X.q && focal.n >= 20, mask = useF ? focal.mask : scope.mask, n = useF ? focal.n : scope.n, group = useF ? 'interviews that mention your terms' : 'interviews in scope';
      const g = A.web(c, opts, mask, n);
      if (!g.nodes.length) { out.append(h('p', { class: 'warn box' }, 'Too few shared words to draw the web.')); return; }
      mountGraph(out, A.webData(g, group), w => openWord(X, w, mask, n, group), t => X.setTerms(t));
      out.append(h('p', { class: 'note' }, `The most-used words in all ${fmt(n)} ${group}, linked when they appear in the same interviews; thicker links mean a stronger tie; colors mark groups of words that cluster together. Click a word to read its interviews; double-click it to redraw the map around it.`));
    };
    await draw();
  },

  async Interviews(el, X) {
    const { c, focal, scope } = X, out = h('div');
    const modes = ['Mentions in context', 'The list of interviews'];
    el.append(h('div', { style: { margin: '6px 0 12px' } }, segmented(modes, P.ivMode, v => { P.ivMode = v; P.page = 0; draw(); }, 'radio')), out);
    const draw = async () => {
      clear(out);
      const rows = c.rows(X.q ? focal.mask : scope.mask), ids = rows.map(d => c.ids[d]);
      if (P.ivMode === modes[0] && X.q) {
        const per = 20, pages = Math.max(1, Math.ceil(rows.length / per)), part = rows.slice(P.page * per, P.page * per + per);
        const pager = () => h('div', { class: 'row', style: { alignItems: 'center', margin: '8px 0' } },
          h('span', { class: 'note' }, `${fmt(rows.length)} interviews mention your terms. Showing interviews ${fmt(rows.length ? P.page * per + 1 : 0)} to ${fmt(P.page * per + part.length)}; every matching passage of each is listed.`), h('span', { style: { flex: 1 } }),
          h('button', { class: 'btn sm', disabled: P.page <= 0, onclick: () => { P.page--; draw(); } }, '‹ Previous'), h('span', { class: 'note' }, `Page ${P.page + 1} of ${fmt(pages)}`), h('button', { class: 'btn sm', disabled: P.page >= pages - 1, onclick: () => { P.page++; draw(); } }, 'Next ›'));
        out.append(pager());
        const wait = h('p', { class: 'note' }, 'Reading the interviews …'); out.append(wait);
        const turns = await c.text.turns(part, 'p'); wait.remove();
        let rxAll; try { rxAll = new RegExp(X.rx.map(r => `(?:${r})`).join('|'), 'i'); } catch (e) { rxAll = /$^/; }
        for (const d of part) for (const [idx, qid, text] of turns.get(d) || []) {
          const m = rxAll.exec(text); if (!m) continue;
          const a = Math.max(0, m.index - 200), b = Math.min(text.length, m.index + m[0].length + 200), snip = (a ? '…' : '') + text.slice(a, b) + (b < text.length ? '…' : '');
          out.append(h('div', { class: 'turn user hit' }, h('div', {}, h('div', { class: 'prov' }, `${c.ids[d]} · turn ${idx} · ${c.countries[c.country[d]] || '—'} · Q${qid}`), h('div', { class: 'tx', html: highlight(snip, X.rx) })),
            h('button', { class: 'btn sm', onclick: () => X.ctx.read(c.ids[d], { list: ids, regexes: X.rx }) }, 'Read')));
        }
        if (rows.length > per) out.append(pager());
      } else {
        const first = rows.slice(0, 1000);
        out.append(h('p', { class: 'note' }, `The first ${fmt(first.length)} interviews ${X.q ? 'that mention your terms' : 'in scope'}. Click a row to read it.`),
          h('div', { class: 'scroll' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'id'), h('th', {}, 'country'), h('th', { class: 'num' }, 'turns'), h('th', { class: 'num' }, 'words'))),
            h('tbody', {}, ...first.map(d => h('tr', { style: { cursor: 'pointer' }, onclick: () => X.ctx.read(c.ids[d], { list: ids, regexes: X.rx }) }, h('td', { class: 'mono' }, c.ids[d]), h('td', {}, c.countryName(c.countries[c.country[d]])), h('td', { class: 'num' }, fmt(c.turns[d])), h('td', { class: 'num' }, fmt(c.words[d]))))))));
      }
    };
    await draw();
  },

  async Words(el, X) {
    const r = A.words(X.c, X.opts, X.q ? X.focal : null, X.scope);
    if (r.error) { el.append(h('p', { class: 'warn box' }, r.error)); return; }
    const left = h('div', { html: hbar(r.common.map(t => ({ label: t.term, value: t.pct, tip: `${t.term}: ${t.pct.toFixed(1)}% of these interviews (${fmt(t.docs)}); used ${fmt(t.count)} times` })), { title: 'Most common words' + (X.q ? ' with your terms' : ''), xlabel: '% of interviews', suffix: '', valFmt: v => v.toFixed(1) + '%' }) });
    const notes = [`The most common word is “${r.common[0].term}”, used in ${r.common[0].pct.toFixed(0)}% of these interviews.`];
    let right;
    if (r.distinct) {
      const both = [...r.distinct.slice(0, 12), ...r.distinct.slice(-12)];
      right = h('div', { html: hbar(both.map(t => ({ label: t.term, value: t.z, color: t.z > 0 ? FOCAL : OTHER, tip: `${t.term}: ${t.pctF.toFixed(1)}% with your terms, ${t.pctR.toFixed(1)}% of others` })), { title: 'What sets them apart (right: more typical with your terms)', xlabel: 'log-odds z' }) });
      for (const t of r.distinct.slice(0, 4)) notes.push(`“${t.term}” is distinctive of interviews with your terms: ${t.pctF.toFixed(0)}% use it vs ${t.pctR.toFixed(0)}% of the others.`);
      for (const t of r.distinct.slice(-2)) notes.push(`“${t.term}” is more typical of the others: ${t.pctR.toFixed(0)}% of them use it vs ${t.pctF.toFixed(0)}% of interviews with your terms.`);
    } else right = h('p', { class: 'note box' }, 'Type terms above to see which words set those interviews apart from the others.');
    el.append(h('div', { class: 'cols' }, left, right), inWords(notes),
      h('p', { class: 'note' }, `Shares count interviews that use the word at least once. Lemmas ${X.opts.lemma ? 'on' : 'off'} · stopwords ${X.opts.stop ? 'counted' : 'left out'}.`));
  },

  async Sentiment(el, X) {
    if (!X.q || !X.focal.n) return need(el);
    const sets = X.c.termSets(X.q, { lemma: X.opts.lemma, prefix: X.opts.prefix });
    const R = A.sentiment(X.c, sets, X.focal, X.scope), { t, same, oth } = R;
    if (!t.n) { el.append(h('p', { class: 'warn box' }, 'No sampled sentence mentions the terms. Try broader terms.')); return; }
    const sg = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
    el.append(h('p', { html: 'When people mention your terms, how does the sentence sound? Each sentence that mentions a term is scored on its own and set against two baselines: <b>the same people’s other sentences</b>, which holds the speaker constant, and <b>sentences from other interviews</b>.' }),
      h('div', { class: 'metrics' },
        h('div', { class: 'metric' }, h('div', { class: 'k' }, 'Sentences that mention your terms'), h('div', { class: 'v' }, sg(t.mean))),
        h('div', { class: 'metric' }, h('div', { class: 'k' }, 'The same people’s other sentences'), h('div', { class: 'v' }, sg(same.mean)), h('span', { class: 'd' }, `difference ${sg(t.mean - same.mean)} · d = ${sg(R.dSame)}`)),
        h('div', { class: 'metric' }, h('div', { class: 'k' }, 'Sentences from other interviews'), h('div', { class: 'v' }, sg(oth.mean)), h('span', { class: 'd' }, `difference ${sg(t.mean - oth.mean)} · d = ${sg(R.dOth)}`))),
      h('p', { class: 'note' }, 'Reading the scale. Each sentence gets a tone score from −1 (most negative) through 0 (neutral) to +1 (most positive). The score adds up the tone of each word as rated by people (about 7,500 words), then adjusts for negation (not good), degree words (very, slightly), capitals, exclamation marks and the word but. A sentence at or above +0.05 counts as positive, at or below −0.05 as negative, and anything between as neutral. A difference of 0.10 in average score is modest; d puts it on a common scale (0.2 small, 0.5 medium). The score reads the tone of the wording, which is close to what the speaker thinks of the subject and can miss sarcasm.'));
    const parts = s => [{ v: s.neg, color: '#d99a94', name: 'negative' }, { v: s.neu, color: '#5c636c', name: 'neutral', dark: true }, { v: s.pos, color: '#8fa9c6', name: 'positive' }];
    el.append(h('div', { html: stacked([{ label: 'About your terms', parts: parts(t) }, { label: 'Same people, other sentences', parts: parts(same) }, { label: 'Other interviews', parts: parts(oth) }], { title: 'How the sentences sound: share negative, neutral and positive' }) }));
    if (R.byTerm.length > 1) el.append(h('div', { style: { maxWidth: '620px' }, html: dotCI(R.byTerm.map(r => ({ label: r.term, v: r.mean, lo: r.lo, hi: r.hi, tip: `${r.term}: ${sg(r.mean)} over ${fmt(r.n)} sentences` })), { title: 'Toward each term (mean, 95% interval; dashed line: the same people’s other sentences)', ref: same.mean, xlabel: 'Tone score (−1 negative … +1 positive)' }) }));
    const notes = [`Sentences that mention your terms average ${sg(t.mean)} on the −1 to +1 tone scale (${fmt(t.n)} sampled sentences from ${fmt(R.nInterviews)} interviews): ${t.pos.toFixed(0)}% positive, ${t.neg.toFixed(0)}% negative.`,
      `The same people's other sentences average ${sg(same.mean)}, so they sound ${t.mean > same.mean ? 'more positive' : 'more negative'} when the subject comes up (d = ${sg(R.dSame)}, ${sizeWord(R.dSame)}).`,
      `Against sentences from other interviews (${sg(oth.mean)}), the difference is d = ${sg(R.dOth)} (${sizeWord(R.dOth)}).`];
    if (R.byTerm.length > 1) { const lo = R.byTerm[0], hi = R.byTerm[R.byTerm.length - 1]; notes.push(`Among your terms, “${hi.term}” is spoken of most warmly (${sg(hi.mean)}) and “${lo.term}” least (${sg(lo.mean)}).`); }
    el.append(inWords(notes), h('p', { class: 'note' }, `These figures rest on a one-in-ten sample of sentences (${fmt(R.nSentences)} in all), each scored once. Baselines use up to 8,000 sampled sentences each.`));
  },

  async Similar(el, X) {
    const { c, scope } = X;
    if (P.simText === null) P.simText = (X.ctx.sel.terms || '').replace(/[*"()]|\b(AND|OR|NOT)\b/g, ' ').replace(/,/g, ' ').trim() || 'I started my own business and use AI to do the work of a whole team';
    const ta = h('textarea', { class: 'inp', rows: 3, style: { fontFamily: 'var(--serif)' } }, P.simText), out = h('div');
    const thr = h('input', { type: 'range', min: 0, max: 0.8, step: 0.01, value: P.simThr, style: { width: '100%' } });      // its range and step follow the scores (see draw)
    el.append(h('label', { class: 'fld' }, 'Find interviews that sound like this'), ta, h('div', { class: 'row', style: { margin: '8px 0' } }, h('button', { class: 'btn', onclick: () => { P.simText = ta.value; draw(); } }, 'Find'), h('span', { class: 'note' }, 'Write a sentence or two, or paste a quote. A full sentence works better than a single word.')), out);
    const draw = async () => {
      clear(out);
      const { sims, known } = A.similar(c, X.opts, P.simText, scope);
      if (!known) { out.append(h('p', { class: 'warn box' }, 'None of these words appear in the interviews. Try other wording.')); return; }
      const rows = c.rows(scope.mask).sort((a, b) => sims[b] - sims[a]), vals = rows.map(d => sims[d]);
      const info = h('p'), list = h('div'), chart = h('div');
      // The chart and the slider zoom to the scores that occur: narrow bands, up to just past the closest interview.
      const top = vals[0] || 0, step = [0.001, 0.002, 0.005, 0.01, 0.02].find(s => top * 1.05 / s <= 60) || 0.02;
      const hi = Math.max(step * 10, Math.ceil(top * 1.05 / step) * step), dec = step < 0.01 ? 3 : 2, snap = v => +(Math.round(v / step) * step).toFixed(3);
      let pos = vals.length; while (pos > 0 && !(vals[pos - 1] > 0)) pos--;                 // how many share at least one word
      if (P.simThrFor !== P.simText || P.simThr > hi) {                                     // a new text: start where about fifty interviews reach
        P.simThr = Math.max(step, Math.min(hi, Math.floor((vals[Math.min(49, Math.max(0, pos - 1))] || 0) / step) * step)); P.simThrFor = P.simText;
      }
      P.simThr = snap(P.simThr);
      thr.min = 0; thr.max = hi; thr.step = step; thr.value = P.simThr;
      const paint = async () => {
        const above = rows.filter(d => sims[d] >= P.simThr - 1e-9);
        info.innerHTML = `<b>${fmt(above.length)}</b> of ${fmt(rows.length)} interviews reach ${P.simThr.toFixed(dec)}.`;
        chart.innerHTML = distro(vals, { title: 'Interviews by closeness to your text', xlabel: 'Closeness to your text: 0 means no shared words, 1 means the same wording', ylabel: 'interviews, log scale',
          step, hi, vline: P.simThr, zeros: vals.length - pos });
        const shown = (above.length ? above : rows.filter(d => sims[d] > 0)).slice(0, 10), ids = (above.length ? above : shown).map(d => c.ids[d]);
        clear(list);
        if (!above.length && shown.length) list.append(h('p', { class: 'note' }, 'None reach the threshold. These are the closest; a longer description usually finds more.'));
        btn.style.display = above.length ? '' : 'none'; btn.onclick = () => { X.ctx.sel.ids = above.map(d => c.ids[d]); X.ctx.sel.idsKey = 'sim:' + P.simText + P.simThr; toast(`${fmt(above.length)} interviews are now the selection.`); X.rerun(); };
        const texts = await c.text.texts(shown);
        for (const d of shown) list.append(h('div', { class: 'turn user hit' }, h('div', {}, h('div', { class: 'who' }, `${c.ids[d]} · ${c.countryName(c.countries[c.country[d]])} · closeness ${sims[d].toFixed(dec)}`), h('div', { class: 'tx', html: highlight(excerpt(texts.get(d) || '', X.rx, 300), X.rx) })),
          h('button', { class: 'btn sm', onclick: () => X.ctx.read(c.ids[d], { list: ids, regexes: X.rx }) }, 'Read')));
      };
      const btn = h('button', { class: 'btn primary' }, 'Make these the selection');
      thr.oninput = () => { P.simThr = snap(+thr.value); lab.textContent = `Closeness threshold: ${P.simThr.toFixed(dec)}`; paint(); };
      const lab = h('label', { class: 'fld' }, `Closeness threshold: ${P.simThr.toFixed(dec)}`);
      out.append(h('div', { class: 'cols' }, h('div', {}, lab, thr, info, btn), chart), list, h('p', { class: 'note' }, 'Closeness compares the words the texts share, weighting rare words more. The chart counts interviews on a log scale, so the few close ones show beside the many distant ones; bars at or past the threshold are highlighted.'));
      await paint();
    };
    await draw();
  },

  async Compare(el, X) {
    if (!X.q || !X.focal.n) return need(el);
    const { c, focal, scope } = X, modes = ['Answers to each interview question', 'Per-interview measures', 'Every tag, ranked'], out = h('div');
    el.append(h('div', { style: { margin: '6px 0 12px' } }, segmented(modes, P.cmpMode, v => { P.cmpMode = v; draw(); }, 'radio')), out);
    const draw = async () => {
      clear(out);
      if (P.cmpMode === modes[0]) {
        const meta = await A.tagMeta(c), lists = meta.lists;
        if (!P.cmpQ || !lists.some(l => l[0] === P.cmpQ[0] && l[1] === P.cmpQ[1])) P.cmpQ = lists.find(l => l[0] === 5) || lists[0];
        const sel = h('select', { class: 'inp', onchange: () => { P.cmpQ = lists[+sel.value]; draw(); } }, ...lists.map((l, i) => h('option', { value: i, selected: l[0] === P.cmpQ[0] && l[1] === P.cmpQ[1] }, `Q${l[0]} · ${meta.questions[l[0]]}  —  ${l[1]}`)));
        out.append(h('label', { class: 'fld' }, 'Question'), sel);
        const [qid, tl] = P.cmpQ, r = await A.compareAnswers(c, qid, tl, focal, scope), qt = meta.questions[qid];
        if (!r.nf || !r.no) { out.append(h('p', { class: 'note box' }, 'Too few tagged answers to this question on one side.')); return; }
        out.append(h('div', { html: dumbbell(r.rows.map(x => ({ label: x.answer, a: x.pctO, b: x.pctF, tip: `${x.answer}: ${x.pctF.toFixed(1)}% with your terms (${fmt(x.kf)}), ${x.pctO.toFixed(1)}% of others (${fmt(x.ko)})` })), { title: `“${qt}”: main answer, % of interviews` }) }));
        const top = r.rows[0], gap = r.rows.slice().sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
        out.append(inWords([`On “${qt.toLowerCase()}”, the most common main answer among interviews that mention your terms is **${top.answer}** (${top.pctF.toFixed(0)}%, vs ${top.pctO.toFixed(0)}% of the others).`,
          `The largest difference is **${gap.answer}**: ${gap.pctF.toFixed(1)}% vs ${gap.pctO.toFixed(1)}%, ${Math.abs(gap.diff).toFixed(1)} points ${gap.diff > 0 ? 'more' : 'less'} often (95% CI ${gap.lo.toFixed(1)} to ${gap.hi.toFixed(1)}).`]),
          h('p', { class: 'note' }, `Each interview has one main answer per question, so each group's shares sum to 100%. Base: ${fmt(r.nf)} interviews with your terms and ${fmt(r.no)} others that answered. Tags were assigned by a model.`));
      } else if (P.cmpMode === modes[1]) {
        const res = await A.compareMeasures(c, focal, scope);
        if (!res.length) { out.append(h('p', { class: 'note box' }, 'No measures are available for these interviews.')); return; }
        out.append(h('div', { style: { maxWidth: '760px' }, html: dotCI(res.slice(0, 18).map(r => ({ label: r.measure, v: r.d, lo: r.lo, hi: r.hi, tip: `${r.measure}: ${r.withTerms.toPrecision(3)} with your terms, ${r.others.toPrecision(3)} others (d = ${r.d.toFixed(2)})` })), { title: 'Standardized difference, with your terms − others (Cohen’s d)', ref: 0, xlabel: 'Cohen’s d', labelW: 260, width: 760 }) }),
          inWords(res.slice(0, 5).map(r => `${r.measure}: ${r.withTerms.toPrecision(3)} with your terms vs ${r.others.toPrecision(3)} for the others (d = ${(r.d >= 0 ? '+' : '') + r.d.toFixed(2)}, ${sizeWord(r.d)}).`)),
          h('p', { class: 'note' }, res.map(r => `${r.measure}: ${r.def}`).join(' · ')));
      } else {
        const res = await A.compareTags(c, focal, scope), f = (v, d) => (v === v ? v.toFixed(d) : '');
        out.append(h('div', { class: 'scroll' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['tag', '% with your terms', '% of others', 'difference (points)', 'CI low', 'CI high', 'odds ratio', 'q'].map((t, i) => h('th', { class: i ? 'num' : '' }, t)))),
          h('tbody', {}, ...res.slice(0, 600).map(r => h('tr', {}, h('td', {}, r.tag), h('td', { class: 'num' }, f(r.pctA, 2)), h('td', { class: 'num' }, f(r.pctB, 2)), h('td', { class: 'num' }, f(r.diff, 2)), h('td', { class: 'num' }, f(r.lo, 2)), h('td', { class: 'num' }, f(r.hi, 2)), h('td', { class: 'num' }, f(r.or, 2)), h('td', { class: 'num' }, r.q < 0.001 ? '<0.001' : f(r.q, 3))))))),
          h('p', { class: 'note' }, 'Every top- and second-level tag, ranked by q-value (p-values adjusted for the number of tags compared). Prevalence is the share of interviews carrying the tag at least once. Q1 to Q9 are the interview questions listed under Answers.'));
      }
    };
    await draw();
  },
};

// ------------------------------------------------------------------------------------------------ interviews as dots
async function dotsView(el, X) {
  const { c, scope, focal } = X, D = await A.dots(c);
  const idx = []; for (let i = 0; i < D.rows.length; i++) if (scope.mask[D.rows[i]]) idx.push(i);
  if (idx.length < 20) { el.append(h('p', { class: 'warn box' }, 'Fewer than 20 placed interviews are in scope. Widen the scope above.')); return; }
  const names = Object.fromEntries(D.clusters.map(k => [k.cluster, k.terms.split(', ').slice(0, 3).join(' · ')]));
  const modes = ['cluster', 'country', 'length (words)'].concat(X.q ? ['your terms'] : []);
  if (!modes.includes(P.dotColor)) P.dotColor = 'cluster';
  const cc = new Map(); for (const i of idx) { const k = c.countries[c.country[D.rows[i]]]; cc.set(k, (cc.get(k) || 0) + 1); }
  const byCount = [...cc.entries()].filter(x => x[0]).sort((a, b) => b[1] - a[1]);
  if (!P.dotCountries) P.dotCountries = byCount.slice(0, 2).map(x => x[0]);
  const canvas = h('canvas'), tip = h('div', { class: 'tipbox' }), legend = h('div', { class: 'legend' }), extra = h('div');
  el.append(h('p', { class: 'note' }, `Each dot is one interview; dots that sit close use similar words. Shown: ${fmt(idx.length)} of the ${fmt(scope.n)} interviews in scope${D.rows.length < c.n ? ', drawn at random, because placing every one takes minutes' : ''}.`),
    h('div', { class: 'row', style: { alignItems: 'center', margin: '6px 0' } }, h('span', { class: 'note' }, 'Color by'), segmented(modes, P.dotColor, v => { P.dotColor = v; paint(); }, 'radio')), extra, legend, h('div', { class: 'dots-wrap' }, canvas, tip),
    h('p', { class: 'note' }, 'Hover a dot for its interview; click it to read. The layout places interviews by the words they share; the groups are named by their most typical words.'));
  const pts = [];
  function paint() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), Wd = canvas.clientWidth || 1000, Hd = 620;
    canvas.width = Wd * dpr; canvas.height = Hd * dpr;
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, Hd);
    const s = Math.min(Wd, Hd) / 2 - 16, X0 = Wd / 2, Y0 = Hd / 2;
    clear(legend); clear(extra); pts.length = 0;
    let colorOf, order = idx.slice();
    if (P.dotColor === 'cluster') { colorOf = i => PALETTE[D.cluster[i] % PALETTE.length]; for (const k of D.clusters) legend.append(h('span', {}, h('i', { style: { background: PALETTE[k.cluster % PALETTE.length] } }), names[k.cluster])); }
    else if (P.dotColor === 'country') {
      const sel = h('select', { class: 'inp sm', style: { width: '260px' }, onchange: () => { if (sel.value && !P.dotCountries.includes(sel.value)) { P.dotCountries.push(sel.value); paint(); } } }, h('option', { value: '' }, 'Add a country …'), ...byCount.map(([k, n]) => h('option', { value: k }, `${c.countryName(k)} · ${fmt(n)}`)));
      extra.append(h('div', { class: 'row', style: { alignItems: 'center', margin: '4px 0' } }, sel, ...P.dotCountries.map(k => h('button', { class: 'btn sm', onclick: () => { P.dotCountries = P.dotCountries.filter(x => x !== k); paint(); } }, `${c.countryName(k)} ✕`))));
      colorOf = i => { const k = P.dotCountries.indexOf(c.countries[c.country[D.rows[i]]]); return k < 0 ? 'rgba(120,126,134,.28)' : PALETTE[(k + 1) % PALETTE.length]; };
      order.sort((a, b) => (P.dotCountries.includes(c.countries[c.country[D.rows[a]]]) ? 1 : 0) - (P.dotCountries.includes(c.countries[c.country[D.rows[b]]]) ? 1 : 0));
      legend.append(h('span', {}, h('i', { style: { background: 'rgba(120,126,134,.5)' } }), 'Other countries'), ...P.dotCountries.map((k, j) => h('span', {}, h('i', { style: { background: PALETTE[(j + 1) % PALETTE.length] } }), c.countryName(k))));
    } else if (P.dotColor === 'your terms') {
      colorOf = i => (focal.mask[D.rows[i]] ? FOCAL : 'rgba(120,126,134,.28)');
      order.sort((a, b) => focal.mask[D.rows[a]] - focal.mask[D.rows[b]]);
      legend.append(h('span', {}, h('i', { style: { background: FOCAL } }), 'mention your terms'), h('span', {}, h('i', { style: { background: 'rgba(120,126,134,.5)' } }), 'others'));
    } else {
      const v = idx.map(i => c.words[D.rows[i]]).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.02)], hi = v[Math.floor(v.length * 0.98)] || 1;
      const SEQ = [[43, 56, 70], [71, 96, 122], [112, 144, 176], [183, 201, 220]];
      colorOf = i => { const t = Math.max(0, Math.min(1, (c.words[D.rows[i]] - lo) / (hi - lo || 1))) * (SEQ.length - 1), a = Math.floor(t), b = Math.min(SEQ.length - 1, a + 1), f = t - a; return `rgb(${SEQ[a].map((x, k) => Math.round(x + (SEQ[b][k] - x) * f)).join(',')})`; };
      legend.append(h('span', {}, h('i', { style: { background: 'rgb(43,56,70)' } }), `${fmt(lo)} words or fewer`), h('span', {}, h('i', { style: { background: 'rgb(183,201,220)' } }), `${fmt(hi)} words or more`));
    }
    for (const i of order) { const x = X0 + D.x[i] * s, y = Y0 - D.y[i] * s; g.fillStyle = colorOf(i); g.beginPath(); g.arc(x, y, 2.6, 0, 6.2832); g.fill(); pts.push([x, y, i]); }
  }
  const near = e => { const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; let best = null, bd = 64; for (const p of pts) { const d2 = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (d2 < bd) { bd = d2; best = p; } } return [best, mx, my]; };
  canvas.addEventListener('mousemove', e => { const [p, mx, my] = near(e); if (!p) { tip.style.display = 'none'; return; } const d = D.rows[p[2]]; tip.innerHTML = `<b>${esc(c.ids[d])}</b> · ${esc(c.countryName(c.countries[c.country[d]]))}<br>${esc(names[D.cluster[p[2]]] || '')} · ${fmt(c.words[d])} words`; tip.style.display = 'block'; tip.style.left = Math.min(mx + 14, canvas.clientWidth - 290) + 'px'; tip.style.top = (my + 14) + 'px'; });
  canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  canvas.addEventListener('click', e => { const [p] = near(e); if (p) X.ctx.read(c.ids[D.rows[p[2]]], { regexes: X.rx }); });
  requestAnimationFrame(paint);
}
