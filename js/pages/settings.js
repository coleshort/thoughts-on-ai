// settings.js — how to use the app, and the defaults.
import { h, clear, fmt, toggle, segmented, toast } from '../ui.js';

const P = { tab: 'How to use' };

export async function render(root, ctx) {
  const body = h('div');
  root.append(h('h1', {}, 'Settings'), h('div', { style: { margin: '8px 0 14px' } }, segmented(['How to use', 'Defaults'], P.tab, v => { P.tab = v; paint(); })), body);
  const paint = () => { clear(body); ({ 'How to use': help, Defaults: defaults })[P.tab](body, ctx); };
  paint();
}

function help(el, ctx) {
  const c = ctx.corpus;
  el.append(h('div', { class: 'help', html: `
<p><b>Thoughts on AI</b> is an explorer for public interviews about AI. It runs entirely in your browser. Nothing you type is sent anywhere, except a question you choose to send to a language model on the Ask page.</p>
<h2>The map</h2>
<ul>
<li>Every peak is a word people used. Taller peaks are used by more people; words used in the same interviews sit near each other.</li>
<li>The map centers on one term. Click the term at the top left, type another, and press <kbd>Enter</kbd>.</li>
<li>The ten words most tied to your term stand in a ring around it. Each chip gives the share of those interviews that use the word, and how many times as common the word is there.</li>
<li>Click a word once to list the interviews that use it most. Double-click a word to make it the new center.</li>
<li>Drag to turn the view. Scroll or pinch to zoom. <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> slide the map; the arrow keys turn and tilt it.</li>
<li>The gear sets how words are counted. The <b>?</b> button replays the tour.</li>
</ul>
<h2>Search terms</h2>
<ul>
<li><code>hire, hiring, staff</code> — commas mean any of these.</li>
<li><code>founder AND hire*</code> — both must appear. <code>OR</code> and <code>NOT</code> also work, with parentheses.</li>
<li><code>entrepreneur*</code> — a star matches any ending. <code>wom*n</code> and <code>analy?e</code> match letters inside a word.</li>
<li><code>"small business"</code> — an exact phrase. A typed term with a space is read as a phrase.</li>
<li>With <b>Lemmas</b> on, a word matches all its forms (go, went, going). With <b>Wildcards</b> on, a word of four letters or more also matches longer words that start with it.</li>
<li>Phrases are checked against the interview text, so the first phrase search reads many interviews and takes longer.</li>
</ul>
<h2>Analyze</h2>
<ul>
<li><b>Map</b>: the words most tied to your terms, the most-used words as a web, or every interview as a dot.</li>
<li><b>Interviews</b>: every passage that mentions your terms, and the list of matching interviews.</li>
<li><b>Words</b>: the most common words, and the words that set these interviews apart.</li>
<li><b>Sentiment</b>: the tone of sentences that mention your terms, against the same people’s other sentences.</li>
<li><b>Similar</b>: interviews whose wording is closest to a text you write.</li>
<li><b>Compare</b>: answers to each interview question, per-interview measures, and every tag, against the other interviews.</li>
</ul>
<h2>Ask</h2>
<p>Connect a language model (Claude, GPT, Gemini, Grok, or Ollama on your computer) and put a question to it. The app sends the participants’ answers from a sample of the interviews you choose, shows the answer with interview ids, and checks every quote against the interview. Your key stays in this tab’s memory and is gone when you close it.</p>
<h2>Save</h2>
<p>Download the interviews that match a keyword, with full transcripts, as an Excel workbook or CSV files, with a README that carries the source and license.</p>
<h2>The data</h2>
<p>This site focuses on the English-language transcripts: ${fmt(c.n)} interviews. Every count and chart is computed from all of them${c.nCw ? `, except that the ${fmt(c.nCw)} interviews that carry a content warning are left out unless you turn on <b>Sensitive</b> in Analyze` : ''}. Two views work from a subset by design: Sentiment scores a one-in-ten sample of sentences, and Interviews as dots places 6,000 interviews.</p>
<p>The first visit downloads the word index (about 45 MB); your browser keeps it for next time. Interview text is fetched as you read.</p>
<h2>Source</h2>
<p>${ctx.config.cite.replace(/^Data: /, '')} Participants chose to make their interviews public. Please do not try to identify or contact participants.</p>
<p>Interactive tool by <a href="${ctx.config.author.url}" target="_blank" rel="noopener">${ctx.config.author.name}</a>.</p>` }));
}

function defaults(el, ctx) {
  const d = { ...ctx.defaults }, c = ctx.corpus;
  const start = h('input', { class: 'inp', type: 'text', value: d.start, spellcheck: false });
  el.append(h('p', { class: 'subtle' }, 'What the app starts with in this browser.'),
    h('div', { class: 'box', style: { display: 'grid', gap: '14px', maxWidth: '640px' } },
      h('div', {}, h('label', { class: 'fld' }, 'Starting term on the map'), start),
      toggle('Lemmas: count all forms of a word as one (e.g., went, goes and going count as go)', d.lemma, v => { d.lemma = v; }),
      toggle('Wildcards: a typed word also matches longer words that begin with it (e.g., found also finds founder)', d.prefix, v => { d.prefix = v; }),
      toggle('Count stopwords such as the, and, it', d.stop, v => { d.stop = v; }),
      toggle('Hide interviews that carry a content warning', d.cw === 'hide', v => { d.cw = v ? 'hide' : 'show'; }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => {
          d.start = start.value.trim() || ctx.config.startTerm;
          ctx.defaults = d; ctx.opts = { lemma: d.lemma, prefix: d.prefix, stop: d.stop }; ctx.sel.cw = c.nCw ? d.cw : 'hide'; ctx.persist();
          toast('Defaults saved.');
        } }, 'Save defaults'),
        h('button', { class: 'btn', onclick: () => { ctx.defaults = { start: ctx.config.startTerm, lemma: true, prefix: true, stop: false, cw: 'hide' }; ctx.opts = { lemma: true, prefix: true, stop: false }; ctx.sel.cw = 'hide'; ctx.persist(); ctx.openPage('settings'); toast('Defaults restored.'); } }, 'Restore the original defaults'))),
    h('p', { class: 'note' }, 'Defaults are kept in this browser only. The app keeps no record of your searches.'));
}
