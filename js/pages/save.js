// save.js — download the interviews that match a keyword, with full transcripts.
import { h, clear, fmt, ticks, segmented, download, toast } from '../ui.js';
import { toQuery } from '../engine.js';
import { ZipWriter, csvRow, xlsx, xlsxRow, XLSX_ROW_MAX } from '../zip.js';

const P = { format: 'xlsx', keyword: null };
const QN = { 0: 'opening', 10: 'closing' };

export async function render(root, ctx) {
  const c = ctx.corpus;
  if (P.keyword === null) P.keyword = ctx.sel.terms || '';
  const kw = h('input', { class: 'inp', type: 'text', value: P.keyword, spellcheck: false, autocomplete: 'off', placeholder: 'Leave empty for every interview in scope' });
  const count = h('p'), act = h('div'), prog = h('div');
  let cur = null, busy = false;
  const scope = () => c.scope(ctx.scopeSpec());

  async function recount() {
    P.keyword = kw.value.trim();
    const q = toQuery(P.keyword), sc = scope();
    try {
      const bar = ticks('Finding the interviews'); let on = false; const t = setTimeout(() => { on = true; clear(count).append(bar); }, 250);
      const m = q ? await c.match(q, { lemma: ctx.opts.lemma, prefix: ctx.opts.prefix }, sc, (f, tx) => bar.set(f, tx)) : { mask: sc.mask, n: sc.n };
      clearTimeout(t);
      cur = { rows: c.rows(m.mask), q };
      count.innerHTML = `<b>${fmt(cur.rows.length)}</b> of ${fmt(c.n)} interviews match.`;
    } catch (e) { cur = null; clear(count).append(h('span', { class: 'warn' }, e.name === 'ParseError' ? e.message : `The search could not run: ${e.message}`)); }
    paint();
  }
  function paint() {
    clear(act);
    if (!cur) return;
    act.append(h('button', { class: 'btn primary', disabled: !cur.rows.length || busy, onclick: go }, `Download ${fmt(cur.rows.length)} interview${cur.rows.length === 1 ? '' : 's'}`));
  }
  kw.addEventListener('keydown', e => { if (e.key === 'Enter') recount(); });
  kw.addEventListener('blur', () => { if (kw.value.trim() !== P.keyword) recount(); });

  const readme = n => [
    'THOUGHTS ON AI: interviews saved from the web app', '',
    `Saved: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    `Interviews: ${n.toLocaleString('en-US')} of the ${c.n.toLocaleString('en-US')} English-language interviews`,
    `Keyword: ${P.keyword || '(none: every interview in scope)'}`,
    `Matching: lemmas ${ctx.opts.lemma ? 'on' : 'off'}, wildcards ${ctx.opts.prefix ? 'on' : 'off'}; sensitive interviews ${ctx.sel.cw === 'hide' ? 'left out' : 'included'}${ctx.sel.countries.length ? '; countries: ' + ctx.sel.countries.join(', ') : ''}${ctx.sel.ids.length ? '; limited to ' + ctx.sel.ids.length + ' picked interviews' : ''}`, '',
    'HOW TO USE',
    'interviews: one row per interview (id, language, country, number of turns, length, content-warning flag).',
    'turns: the full transcript, one row per turn. role is participant or interviewer; question is the interview question the turn belongs to (1 to 9), opening or closing.',
    'Join the two tables on id. Text is exactly as in the source data' + (P.format === 'xlsx' ? ', except that Excel cells hold at most 32,000 characters: longer turns are cut and end with [CUT FOR EXCEL].' : '.'), '',
    'SOURCE AND LICENSE',
    ctx.config.citePlain,
    'License: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Keep this attribution with the data.',
    'Do not attempt to identify or contact participants.',
    `Interactive tool by ${ctx.config.author.name} (${ctx.config.author.url}).`, ''].join('\r\n');

  async function go() {
    if (busy || !cur || !cur.rows.length) return;
    const rows = cur.rows, nTurns = rows.reduce((a, d) => a + c.turns[d], 0);
    if (P.format === 'xlsx' && nTurns > XLSX_ROW_MAX) { toast('Too many turns for one Excel sheet. Choose CSV, or narrow the keyword.', 5000); return; }
    busy = true; paint();
    const bar = ticks('Reading the interviews'); clear(prog).append(bar);
    try {
      const iv = d => [c.ids[d], c.lang, c.countries[c.country[d]], c.countryName(c.countries[c.country[d]]), c.turns[d], c.chars[d], c.words[d], c.cw[d], 'Handa et al. (2026), Anthropic, CC BY 4.0'];
      const ivHead = ['id', 'language', 'country', 'country_name', 'n_turns', 'participant_chars', 'participant_words', 'content_warning', 'source'], tHead = ['id', 'idx', 'role', 'question', 'text'];
      // turns are read in batches and handed to the writer as they arrive
      const eachTurn = async fn => {
        for (let i = 0; i < rows.length; i += 256) {
          const part = rows.slice(i, i + 256), [p, a] = await Promise.all([c.text.turns(part, 'p'), c.text.turns(part, 'a')]);
          for (const d of part) {
            const all = [...(p.get(d) || []).map(t => [t[0], 'participant', t[1], t[2]]), ...(a.get(d) || []).map(t => [t[0], 'interviewer', t[1], t[2]])].sort((x, y) => x[0] - y[0]);
            for (const t of all) await fn([c.ids[d], t[0], t[1], QN[t[2]] || t[2], t[3]]);
          }
          bar.set(Math.min(0.97, (i + part.length) / rows.length), `Reading interviews: ${fmt(Math.min(rows.length, i + part.length))} of ${fmt(rows.length)}`);
        }
      };
      const stamp = new Date().toISOString().slice(0, 10), base = `thoughts-on-ai_${(P.keyword || 'all').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'all'}_${rows.length}_${stamp}`;
      const z = new ZipWriter();
      await z.file('README.txt', w => w(readme(rows.length)));
      if (P.format === 'xlsx') {
        const book = await xlsx([
          { name: 'interviews', feed: async w => { await w(xlsxRow(1, ivHead)); let r = 2, buf = ''; for (const d of rows) { buf += xlsxRow(r++, iv(d)); if (buf.length > 1 << 18) { await w(buf); buf = ''; } } await w(buf); } },
          { name: 'turns', feed: async w => { await w(xlsxRow(1, tHead)); let r = 2, buf = ''; await eachTurn(async t => { buf += xlsxRow(r++, t); if (buf.length > 1 << 18) { await w(buf); buf = ''; } }); await w(buf); } },
        ]);
        await z.file('interviews.xlsx', async w => w(new Uint8Array(await book.arrayBuffer())));
      } else {
        await z.file('interviews.csv', async w => { let buf = '﻿' + csvRow(ivHead); for (const d of rows) buf += csvRow(iv(d)); await w(buf); });
        await z.file('turns.csv', async w => { let buf = '﻿' + csvRow(tHead); await eachTurn(async t => { buf += csvRow(t); if (buf.length > 1 << 18) { await w(buf); buf = ''; } }); await w(buf); });
      }
      bar.set(1, 'Saving the file');
      download(base + '.zip', z.blob());
      clear(prog).append(h('p', { class: 'note' }, `Saved ${base}.zip to your downloads folder: the ${P.format === 'xlsx' ? 'Excel workbook' : 'two CSV files'} and a README with the source and license.`));
    } catch (e) { console.error(e); clear(prog).append(h('p', { class: 'warn' }, `The download could not be made: ${e.message}`)); }
    busy = false; paint();
  }

  const noteText = () => `Zip file contains: ${P.format === 'xlsx' ? 'Excel file' : 'CSV files'} with relevant interview transcripts and a README with the source and license.`;
  const note = h('p', { class: 'note' }, noteText());
  root.append(h('h1', {}, 'Save'), h('p', { class: 'subtle' }, 'Download the interviews that match a keyword, with their full transcripts.'),
    h('div', { class: 'box' },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { class: 'fld' }, 'Keyword'), kw), h('button', { class: 'btn', onclick: recount }, 'Count')),
      count,
      h('label', { class: 'fld', style: { marginTop: '10px' } }, 'Format'),
      segmented([['xlsx', 'Excel'], ['csv', 'CSV']], P.format, v => { P.format = v; note.textContent = noteText(); }),
      h('div', { style: { marginTop: '14px' } }, act), prog,
      note));
  recount();
}
