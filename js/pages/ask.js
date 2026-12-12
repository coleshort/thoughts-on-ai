// ask.js — put a question to a language model about the interviews. The model reads whole interviews (the participants'
// answers under the question each one answers) and must cite interview ids; every quote is checked against the interview.
import { h, clear, esc, fmt, ticks, segmented, toast, download, excerpt } from '../ui.js';
import { toQuery } from '../engine.js';
import { csvRow } from '../zip.js';

const PROVIDERS = { anthropic: ['Anthropic Claude', 'anthropic', 'https://api.anthropic.com'], openai: ['OpenAI GPT', 'openai', 'https://api.openai.com/v1'],
  gemini: ['Google Gemini', 'openai', 'https://generativelanguage.googleapis.com/v1beta/openai'], xai: ['xAI Grok', 'openai', 'https://api.x.ai/v1'],
  ollama: ['Ollama', 'ollama', 'http://localhost:11434'], other: ['Other (enter its address)', 'openai', ''] };
const NOT_CHAT = ['embed', 'tts', 'whisper', 'dall-e', 'image', 'imagen', 'veo', 'moderation', 'audio', 'realtime', 'aqa', 'rerank'];
const SYSTEM = 'You help a social scientist read interviews about how people live and work with AI. Use only the interviews given. Cite interview ids in square brackets for every claim. Only if nothing at all bears on the question, say so. Do not guess who a participant is.';
const BUDGET = { anthropic: 520000, openai: 360000, ollama: 110000 }, RATE = { anthropic: 0.9, openai: 0.9, ollama: 9.0 }, MAX_ONE = 12000, MIN_ONE = 900;
const EXAMPLE_Q = 'What worries founders most about relying on AI?';
const QLAB = { 1: 'The last thing they used AI for', 2: 'Their most memorable moment with AI', 3: 'A time AI made something better', 4: 'A time AI made something worse',
  5: "What they won't use AI for, or are uneasy about", 6: "What they'd like AI to help change", 7: "What they wouldn't want AI to change", 8: "What they'd want Anthropic to do", 9: 'Anything else they wanted to share' };
const P = { scope: 'filter', terms: null, q: '', n: 40, result: null, open: true };
const dur = s => (s >= 120 ? `${(s / 60).toFixed(0)} min` : `${Math.floor(s)} s`);
const rateKey = cfg => `aiint-rate:${cfg.proto}:${cfg.model}`;

// ------------------------------------------------------------------------------------------------ talking to a model
async function ping(proto, base, key) {
  const j = async (url, headers) => { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`); return r.json(); };
  if (proto === 'ollama') return ((await j(base.replace(/\/$/, '') + '/api/tags', {})).models || []).map(m => m.name);
  if (proto === 'anthropic') return ((await j(base.replace(/\/$/, '') + '/v1/models?limit=100', { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' })).data || []).map(m => m.id);
  return ((await j(base.replace(/\/$/, '') + '/models', { Authorization: `Bearer ${key}` })).data || []).map(m => m.id);
}
async function chat(cfg, user, maxTokens, doc, signal) {
  const full = doc ? doc + user : user, base = cfg.base.replace(/\/$/, '');
  const post = async (url, headers, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
    if (!r.ok) { const e = new Error(`${r.status} ${(await r.text()).slice(0, 240)}`); e.status = r.status; throw e; }
    return r.json();
  };
  if (cfg.proto === 'ollama') {
    const need = Math.floor((SYSTEM.length + full.length) / 3) + maxTokens + 2000, ctxN = Math.min(98304, Math.max(8192, Math.ceil(need / 4096) * 4096));
    const body = { model: cfg.model, stream: false, keep_alive: '30m', think: 'low', options: { temperature: 0, num_predict: maxTokens + 600, num_ctx: ctxN }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: full }] };
    let j;
    try { j = await post(base + '/api/chat', {}, body); }
    catch (e) { if (e.status !== 400) throw e; delete body.think; j = await post(base + '/api/chat', {}, body); }   // a model without a thinking mode refuses the setting
    return { text: j.message.content, in: j.prompt_eval_count ?? null, out: j.eval_count ?? null };
  }
  if (cfg.proto === 'anthropic') {
    const content = [...(doc ? [{ type: 'text', text: doc, cache_control: { type: 'ephemeral' } }] : []), { type: 'text', text: user }];
    const j = await post(base + '/v1/messages', { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, { model: cfg.model, max_tokens: maxTokens, system: SYSTEM, messages: [{ role: 'user', content }] });
    const u = j.usage || {};
    return { text: (j.content || []).map(b => b.text || '').join(''), in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), out: u.output_tokens ?? null };
  }
  const j = await post(base + '/chat/completions', { Authorization: `Bearer ${cfg.key}` }, { model: cfg.model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: full }] });
  const u = j.usage || {};
  return { text: j.choices[0].message.content, in: u.prompt_tokens ?? null, out: u.completion_tokens ?? null };
}

// One interview for the model (ask._whole): each participant answer under the question it answers, shortened in proportion if long.
function whole(turns, allow) {
  const ans = turns.filter(t => t[2].trim().length >= 15 && (t[1] >= 1 && t[1] <= 9)).map(t => [t[1], QLAB[t[1]], t[2].split(/\s+/).filter(Boolean).join(' ')]);
  const total = ans.reduce((a, x) => a + x[2].length, 0) || 1, k = Math.min(1, Math.max(0.05, (allow - 14 * ans.length) / total)), out = [];
  let last = null;
  for (const [qid, lab, t] of ans) {
    if (qid !== last) { out.push(`[${lab || 'Question ' + qid}]`); last = qid; }
    const cut = Math.max(120, Math.floor(t.length * k));
    out.push('- ' + (t.length <= cut ? t : t.slice(0, cut).replace(/\s+\S*$/, '') + ' …'));
  }
  return out.join('\n').slice(0, allow + 400);
}
function relevant(txt, ids) {                                    // ask._relevant
  txt = txt.replace(/[‐-―]/g, '-');
  const m = /RELEVANT\s*:([\s\S]*)$/i.exec(txt);
  const body = (m ? txt.slice(0, m.index) : txt).trim().replace(/[\s*_#>-]+$/, '');
  const listed = m ? ids.filter(i => m[1].includes(i)) : [];
  return [body, listed.length ? listed : ids.filter(i => body.includes(i))];
}
function plan(n, proto, avg) {                                   // ask._plan
  const budget = BUDGET[proto], want = Math.min(MAX_ONE, Math.max(MIN_ONE, avg * 1.15)), allow = Math.floor(Math.max(MIN_ONE, Math.min(want, budget * 0.94 / Math.max(1, n))));
  return [allow, Math.max(1, Math.ceil(n * allow / budget))];
}

// ------------------------------------------------------------------------------------------------ the page
export async function render(root, ctx) {
  const c = ctx.corpus, L = ctx.llm;
  if (P.terms === null) P.terms = ctx.sel.terms || ctx.defaults.start;
  const conn = h('div'), form = h('div'), out = h('div');
  root.append(h('h1', {}, 'Ask'), h('p', { class: 'subtle' }, 'Put a question to a language model about the interviews.'), conn, form, out);
  let job = null;

  function paintConn() {
    clear(conn);
    const cfgOk = L.connected && L.model;
    const head = h('button', { class: 'select', onclick: () => { P.open = !P.open; paintConn(); } }, `${P.open ? '▾' : '▸'}  ${cfgOk ? `LLM: ${PROVIDERS[L.brand][0]} · ${L.model}` : 'Connect an LLM'}`);
    conn.append(head);
    if (!P.open) return;
    const setBrand = b => { L.brand = b; L.connected = false; L.models = []; L.model = ''; paintConn(); paintForm(); };
    if (L.brand !== 'ollama') P.cloud = L.brand;                       // the service last chosen under "Another provider"
    const kind = segmented([['ollama', 'Ollama'], ['cloud', 'Another provider']], L.brand === 'ollama' ? 'ollama' : 'cloud', v => setBrand(v === 'ollama' ? 'ollama' : (P.cloud || 'anthropic')));
    const brand = h('select', { class: 'inp', onchange: () => setBrand(brand.value) }, ...Object.entries(PROVIDERS).filter(([k]) => k !== 'ollama').map(([k, v]) => h('option', { value: k, selected: k === L.brand }, v[0])));
    const key = h('input', { class: 'inp', type: 'password', value: L.key, autocomplete: 'off', placeholder: 'Shown as dots; kept in memory for this tab only' });
    const addr = h('input', { class: 'inp', type: 'text', value: L.base || '', placeholder: 'https://…/v1' });
    const msg = h('div', { class: 'note' });
    const connect = async () => {
      const [label, proto, def] = PROVIDERS[L.brand];
      L.key = key.value.trim(); const base = L.brand === 'other' ? addr.value.trim() : def;
      if (L.brand === 'other' && !base) { msg.textContent = 'Enter the provider’s address.'; return; }
      msg.textContent = 'Connecting …';
      try {
        let models = [...new Set((await ping(proto, base, L.key)).map(m => (m.startsWith('models/') ? m.slice(7) : m)))].sort();
        const chatM = models.filter(m => !NOT_CHAT.some(w => m.toLowerCase().includes(w)));
        L.models = chatM.length ? chatM : models; L.proto = proto; L.base = base; L.connected = true;
        let prev = ''; try { prev = localStorage.getItem('aiint-model:' + L.brand) || ''; } catch (e) { /* no storage */ }
        L.model = L.models.includes(prev) ? prev : (L.models[0] || '');
        P.open = false; paintConn(); paintForm();
      } catch (e) {
        L.connected = false;
        const fix = L.brand === 'ollama'
          ? `Check that Ollama is running. Ollama accepts pages on this computer; a page on the web must be allowed first. In Terminal: <code>launchctl setenv OLLAMA_ORIGINS "${esc(location.origin)}"</code>, then quit and reopen Ollama. If the browser asks to reach devices on your local network, allow it.`
          : 'Check the key. Some providers do not accept requests from a web page.';
        msg.innerHTML = `<span class="warn">Could not connect to ${esc(label)}. ${fix} (${esc(String(e.message).replace(L.key || '\u0000', '•••').slice(0, 160))})</span>`;
      }
    };
    conn.append(h('div', { class: 'box' },
      h('div', { class: 'row' }, h('div', {}, h('label', { class: 'fld' }, 'Connect an LLM'), kind),
        L.brand !== 'ollama' ? h('div', { style: { width: '240px' } }, h('label', { class: 'fld' }, 'Provider'), brand) : null,
        L.brand !== 'ollama' ? h('div', { class: 'grow' }, h('label', { class: 'fld' }, 'API key'), key) : null,
        L.brand === 'other' ? h('div', { class: 'grow' }, h('label', { class: 'fld' }, 'Address of the provider’s API'), addr) : null,
        h('button', { class: 'btn primary', onclick: connect }, 'Connect')),
      msg,
      cfgOk ? h('div', { style: { marginTop: '10px', maxWidth: '420px' } }, h('label', { class: 'fld' }, `${PROVIDERS[L.brand][0]} model`),
        h('select', { class: 'inp', onchange: e => { L.model = e.target.value; try { localStorage.setItem('aiint-model:' + L.brand, L.model); } catch (er) { /* no storage */ } paintConn(); paintForm(); } }, ...L.models.map(m => h('option', { value: m, selected: m === L.model }, m)))) : null,
      h('p', { class: 'note' }, 'Your question and the participants’ answers from the interviews you choose go to the provider you connect. Nothing else leaves this browser.')));
  }

  async function pick() {                                         // which interviews, and a few words describing them
    if (P.scope === 'all') { const s = c.scope({ cw: 'show' }); return { rows: c.rows(s.mask), note: 'all interviews', rx: [] }; }
    const q = toQuery(P.terms), sc = c.scope(ctx.scopeSpec()), mo = { lemma: ctx.opts.lemma, prefix: ctx.opts.prefix };
    if (!q) return { rows: c.rows(sc.mask), note: 'interviews in your filter', rx: [] };
    const m = await c.match(q, mo, sc);
    return { rows: c.rows(m.mask), note: `interviews that mention ${P.terms.trim()}`, rx: c.positiveTerms(q, mo).map(t => t[1]) };
  }

  async function paintForm() {
    clear(form);
    if (job) return;
    const cfgOk = L.connected && L.model, terms = h('input', { class: 'inp', type: 'text', value: P.terms, spellcheck: false });
    const qa = h('textarea', { class: 'inp', rows: 3, style: { fontFamily: 'var(--serif)' }, placeholder: `e.g. ${EXAMPLE_Q}` }, P.q);
    const useExample = () => { qa.value = EXAMPLE_Q; P.q = EXAMPLE_Q; tabKey.style.display = 'none'; paintAsk(); qa.focus(); };
    const tabKey = h('span', { class: 'kbd tabkey', title: 'Tab fills in the example', onclick: useExample, style: { display: P.q.trim() ? 'none' : '' } }, '⇥');
    qa.addEventListener('keydown', e => { if (e.key === 'Tab' && !qa.value.trim()) { e.preventDefault(); useExample(); } });
    qa.addEventListener('input', () => { P.q = qa.value; tabKey.style.display = qa.value.trim() ? 'none' : ''; paintAsk(); });
    const est = h('div', { class: 'note' }), slider = h('div'), askBtn = h('button', { class: 'btn primary' }, 'Ask');
    let picked = null;
    const paintAsk = () => { askBtn.disabled = !(cfgOk && P.q.trim() && picked && picked.rows.length); };
    const refresh = async () => {
      P.terms = terms.value;
      try { picked = await pick(); } catch (e) { picked = null; clear(slider).append(h('p', { class: 'warn' }, 'The terms could not be read. Check quotes and parentheses.')); est.textContent = ''; paintAsk(); return; }
      const m = picked.rows.length, opts = [20, 40, 100, 250, 500, 1000, 2500].filter(x => x < m).concat([m]);
      if (!opts.includes(P.n)) P.n = opts.includes(40) ? 40 : opts[opts.length - 1];
      const range = h('input', { type: 'range', min: 0, max: opts.length - 1, step: 1, value: opts.indexOf(P.n), style: { width: '100%' } }), lab = h('label', { class: 'fld' });
      const upd = () => {
        P.n = opts[+range.value]; lab.textContent = `How many of the ${fmt(m)} to read: ${P.n === m ? 'all ' : ''}${fmt(P.n)}`;
        const proto = cfgOk ? L.proto : 'anthropic', sample = picked.rows.slice(0, 3000), avg = sample.length ? sample.reduce((a, d) => a + c.chars[d], 0) / sample.length : 3000;
        const [allow, calls] = plan(P.n, proto, avg), callsAll = calls + (calls > 1 ? 1 : 0), tok = Math.floor(P.n * allow / 4 + callsAll * 300 + (callsAll - 1) * 500 + 900);
        let rate = RATE[proto]; try { rate = +(localStorage.getItem(rateKey({ proto, model: L.model })) || rate); } catch (e) { /* no storage */ }
        const sec = tok / 1000 * rate;
        est.innerHTML = `Approximate tokens: <b>${fmt(tok)}</b> &nbsp;·&nbsp; Requests: <b>${callsAll}</b> &nbsp;·&nbsp; Estimated time: <b>~${dur(sec)}</b> (± ${dur(Math.max(5, sec * 0.4))})${sec > 300 ? '<br><span class="warn">Reading fewer interviews is faster. You can cancel at any time.</span>' : ''}`;
        P.plan = { allow, calls, callsAll, tok, sec };
      };
      range.addEventListener('input', upd);
      clear(slider).append(lab, range); upd(); paintAsk();
    };
    terms.addEventListener('keydown', e => { if (e.key === 'Enter') refresh(); });
    terms.addEventListener('blur', () => { if (terms.value !== P.terms) refresh(); });
    askBtn.addEventListener('click', () => { if (!askBtn.disabled) start(picked); });
    form.append(h('div', { class: 'box' },
      h('label', { class: 'fld' }, 'Interviews to read'),
      segmented([['filter', 'Those that match your terms and filters'], ['all', `Every interview · ${fmt(c.n)}`]], P.scope, v => { P.scope = v; paintForm(); }, 'radio'),
      P.scope === 'filter' ? h('div', { style: { marginTop: '10px' } }, h('label', { class: 'fld' }, 'Terms'), terms) : null,
      h('label', { class: 'fld', style: { marginTop: '10px' } }, 'Your question'), h('div', { class: 'qa-wrap' }, qa, tabKey), h('div', { style: { marginTop: '10px' } }, slider), est,
      h('div', { style: { marginTop: '10px' } }, askBtn),
      cfgOk ? null : h('p', { class: 'note' }, 'Connect a model above to ask a question.')));
    await refresh();
  }

  async function start(picked) {
    const cfg = { proto: L.proto, base: L.base, key: L.key, model: L.model, label: PROVIDERS[L.brand][0] }, q = P.q.trim(), n = P.n;
    // a seeded random draw, so the same question reads the same interviews
    const rows = picked.rows.slice(); let seed = 1; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = rows[i]; rows[i] = rows[j]; rows[j] = x; }
    const use = rows.slice(0, n), ids = use.map(d => c.ids[d]), { allow, calls } = P.plan, budget = BUDGET[cfg.proto];
    const ctl = new AbortController(), t0 = performance.now(), bar = ticks('Reading the interviews');
    job = { ctl }; clear(form); clear(out);
    out.append(bar, h('button', { class: 'btn', style: { marginTop: '10px' }, onclick: () => ctl.abort() }, 'Cancel'));
    const estSec = P.plan.sec, tick = setInterval(() => bar.set(Math.min(0.97, (performance.now() - t0) / 1000 / Math.max(5, estSec)), label), 500);
    let label = 'Reading the interviews';
    const used = { in: 0, out: 0 }; let ncalls = 0, chars = 0;
    const call = async (user, maxTok, doc) => { const r = await chat(cfg, user, maxTok, doc, ctl.signal); used.in = used.in === null || r.in === null ? null : used.in + r.in; used.out = used.out === null || r.out === null ? null : used.out + (r.out || 0); ncalls++; chars += user.length + (doc || '').length + r.text.length; return r.text; };
    try {
      const turns = await c.text.turns(use, 'p'), per = Math.max(1, Math.floor(budget / allow)), notes = [], rel = new Map();
      let answer = null;
      for (let pos = 0; pos < use.length; pos += per) {
        const part = use.slice(pos, pos + per), pid = part.map(d => c.ids[d]);
        label = `Reading interviews ${fmt(pos + 1)} to ${fmt(pos + part.length)} of ${fmt(use.length)}`;
        const doc = `Below are ${part.length} interviews (${picked.note}).\n\n` + part.map(d => `=== INTERVIEW ${c.ids[d]} ===\n${whole(turns.get(d) || [], allow)}`).join('\n\n');
        const ask = `\n\nThat was the last of the ${part.length} interviews. Each began with === INTERVIEW id ===; the lines under each topic are that participant's words.\n\nQuestion: ${q}\n`;
        const tail = '\nAfter your answer, add one last line that starts with RELEVANT: followed by the ids of the interviews you drew on, separated by commas.';
        let r;
        if (pos === 0 && part.length === use.length) { const [a, rr] = relevant(await call(ask + 'Answer in at most 300 words from these interviews, with the interview id in square brackets after each point. Quote participants where it helps, and say roughly how many interviews support each point.' + tail, 1400, doc), pid); answer = a; r = rr; }
        else { const [a, rr] = relevant(await call(ask + 'In at most 200 words, note what these interviews say that bears on the question, with the interview id in square brackets after each point. Quote participants where it helps.' + tail, 700, doc), pid); notes.push(a); r = rr; }
        for (const id of r) rel.set(id, 1);
      }
      if (answer === null) {
        label = 'Writing the answer';
        let nn = notes; while (nn.reduce((a, x) => a + x.length, 0) > budget && nn.length > 1) nn = nn.map(x => x.slice(0, Math.max(200, Math.floor(x.length / 2))));
        answer = (await call(`Question: ${q}\n\nNotes on ${fmt(use.length)} interviews (${picked.note}; ${fmt(picked.rows.length)} such interviews exist), group by group:\n\n${nn.join('\n\n')}\n\nWrite one answer of at most 350 words. Keep the quotes and id citations. Say how common each point is among the interviews read. Close with one sentence on what these interviews cannot show.`, 1400)).replace(/[‐-―]/g, '-');
      }
      const secs = (performance.now() - t0) / 1000, ktok = used.in !== null ? (used.in + (used.out || 0)) / 1000 : chars / 4000;
      if (ktok > 0.5) { try { localStorage.setItem(rateKey(cfg), (secs / ktok).toFixed(3)); } catch (e) { /* no storage */ } }
      P.result = { q, answer, nRead: use.length, nMatch: picked.rows.length, note: picked.note, model: `${cfg.label} · ${cfg.model}`, tok: used, seconds: secs, ids, relevant: [...rel.keys()], rx: picked.rx };
    } catch (e) {
      P.result = null;
      if (e.name !== 'AbortError') { console.error(e); toast(`The model did not answer (${String(e.message).replace(cfg.key || '\u0000', '•••').slice(0, 200)}). Check the key, the model and your connection.`, 7000); }
    }
    clearInterval(tick); job = null; clear(out);
    await paintForm(); show();
  }

  async function show() {
    clear(out);
    const res = P.result; if (!res) return;
    const txt = res.answer.replace(/[‐-―]/g, '-'), known = new Set([...res.ids, ...res.relevant]);
    const cited = [...new Set(txt.match(/[A-Za-z0-9]+-[A-Za-z0-9]{4,}/g) || [])].filter(i => known.has(i)).slice(0, 60);
    // the participants' own words in each cited interview, to check quotes against
    const flat = s => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
    const said = new Map(); const tx = await c.text.texts(cited.map(i => c.rowOf.get(i)));
    for (const i of cited) said.set(i, flat(tx.get(c.rowOf.get(i)) || ''));
    let html = esc(txt).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,;:!?]|$)/gm, '$1<i>$2</i>').replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>');
    html = html.replace(/[“"]([^”"]{12,400})[”"]/g, (m, qq) => `<span class="q" data-q="${qq.replace(/"/g, '&quot;')}">${m}</span>`);
    for (const id of cited) html = html.split(id).join(`<span class="c" data-id="${id}">${id}</span>`);
    const ans = h('div', { class: 'ans', html: '<p>' + html.replace(/\n\s*\n/g, '</p><p>').replace(/\n/g, '<br>') + '</p>' });
    const inIt = (id, quote) => { const parts = flat(quote).split(/\s*(?:\.\.\.|…)\s*/).map(p => p.replace(/^[\s.,;:!?]+|[\s.,;:!?]+$/g, '')).filter(p => p.length >= 10); return parts.length > 0 && parts.every(p => (said.get(id) || '').includes(p)); };
    let nq = 0, nbad = 0;
    ans.querySelectorAll('.q').forEach(qel => {
      let nx = qel.nextElementSibling; while (nx && !nx.classList.contains('c')) nx = nx.nextElementSibling;
      const id = nx ? nx.dataset.id : '', quote = qel.dataset.q, ok = id ? inIt(id, quote) : cited.some(i => inIt(i, quote));
      nq++; if (!ok) { nbad++; qel.classList.add('nf'); qel.title = 'These words were not found in the cited interview. Read them as the model’s paraphrase.'; }
      if (id) qel.addEventListener('click', () => ctx.read(id, { list: cited, quote: ok ? quote : null }));
    });
    ans.querySelectorAll('.c').forEach(el => el.addEventListener('click', () => ctx.read(el.dataset.id, { list: cited })));
    const t = res.tok, bits = [`Read ${fmt(res.nRead)} of ${fmt(res.nMatch)} ${res.note}`, res.model];
    if (t.in !== null) bits.push(`tokens used: ${fmt(t.in + (t.out || 0))}`);
    bits.push(dur(res.seconds));
    out.append(h('div', { class: 'box' }, h('div', { class: 'note' }, res.q), ans,
      nq ? h('div', { class: 'ver' + (nbad ? ' bad' : '') }, nbad ? `${nq - nbad} of ${nq} quoted passages match the cited interview word for word. The ${nbad} marked in red do not; read them as the model’s paraphrase.` : `All ${nq} quoted passages match the cited interview word for word.`) : null,
      cited.length ? h('div', { class: 'note', style: { marginTop: '8px' } }, 'Click an interview id or a quote to read the interview.') : null),
      h('p', { class: 'note' }, bits.join(' · ') + '. Check the cited interviews before relying on a claim.'));
    if (res.relevant.length) {
      const rows = res.relevant.map(i => c.rowOf.get(i)).filter(d => d !== undefined), texts = await c.text.texts(rows), list = h('div');
      const passage = d => excerpt(texts.get(d) || '', res.rx, 600);
      out.append(h('h2', {}, `${fmt(rows.length)} interviews the model marked as relevant`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => { let csv = '﻿' + csvRow(['id', 'language', 'country', 'passage', 'question', 'source']); for (const d of rows) csv += csvRow([c.ids[d], c.lang, c.countries[c.country[d]], passage(d), res.q, 'Handa et al. (2026), What Half a Million People Want from AI, Anthropic Institute, CC BY 4.0']); download('relevant_interviews.csv', new Blob([csv], { type: 'text/csv' })); } }, 'Download this set (CSV)'),
          h('button', { class: 'btn', onclick: () => { ctx.sel.ids = rows.map(d => c.ids[d]); ctx.sel.idsKey = 'ask:' + res.q + rows.length; ctx.sel.terms = ''; ctx.openPage('analyze', { view: 'Interviews' }); } }, 'Open the set in Analyze')), list);
      for (const d of rows.slice(0, 60)) list.append(h('div', { class: 'turn user hit' }, h('div', {}, h('div', { class: 'prov' }, c.ids[d]), h('div', { class: 'tx' }, passage(d))), h('button', { class: 'btn sm', onclick: () => ctx.read(c.ids[d], { list: rows.map(x => c.ids[x]), regexes: res.rx }) }, 'Read')));
      if (rows.length > 60) list.append(h('p', { class: 'note' }, `The first 60 are shown; the download holds all ${fmt(rows.length)}.`));
    }
  }

  paintConn(); await paintForm(); show();
}
