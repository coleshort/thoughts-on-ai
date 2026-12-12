// store.js — how the data files are fetched and read.

export async function gunzipMaybe(buf) {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b.length < 2 || b[0] !== 0x1f || b[1] !== 0x8b) return buf;      // a server may already have unpacked it
  return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const TYPES = { uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array, int16: Int16Array, int32: Int32Array, float32: Float32Array, float64: Float64Array };

// The container written by webbuild.py: 'AIW1', header length, JSON header, typed arrays at 8-byte-aligned offsets.
export function parseBin(buf) {
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'AIW1') throw new Error('Not a data file of this app.');
  const H = dv.getUint32(4, true), base = 8 + H;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, H)));
  const arrays = {}, strings = {};
  for (const [k, a] of Object.entries(head.arrays)) arrays[k] = new TYPES[a.dtype](buf, base + a.offset, a.length);
  for (const [k, s] of Object.entries(head.strings || {})) {
    const t = new TextDecoder().decode(new Uint8Array(buf, base + s.offset, s.length));
    strings[k] = s.n ? t.split('\n') : [];
  }
  return { arrays, strings, meta: head.meta || {} };
}

export class HttpSource {
  constructor(base) { this.base = base.endsWith('/') ? base : base + '/'; this.kind = 'http'; }
  async get(path, onProgress) {
    const r = await fetch(this.base + path);
    if (!r.ok) throw new Error(`Could not load ${path} (${r.status}).`);
    const total = +r.headers.get('content-length') || 0;
    if (!onProgress || !r.body || !total) return await r.arrayBuffer();
    const reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress(Math.min(1, got / total), got); }
    const out = new Uint8Array(got); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }
  // A large file, downloaded and unpacked off the page's own thread (loader.js). Falls back to this thread.
  async getUnpacked(path, onProgress) {
    if (typeof Worker === 'undefined') return gunzipMaybe(await this.get(path, onProgress));
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./loader.js' + new URL(import.meta.url).search, import.meta.url));      // same version tag as this file
        this.jobs = new Map(); this.seq = 0;
        this.worker.onmessage = e => {
          const m = e.data, j = this.jobs.get(m.id); if (!j) return;
          if (m.buf) { this.jobs.delete(m.id); j.resolve(m.buf); }
          else if (m.error) { this.jobs.delete(m.id); j.reject(new Error(m.error)); }
          else if (j.onProgress) j.onProgress(Math.min(1, m.got / m.total), m.got);
        };
        this.worker.onerror = e => { for (const j of this.jobs.values()) j.reject(new Error('The data files could not be read in the background.')); this.jobs.clear(); };
      }
    } catch (e) { this.worker = null; return gunzipMaybe(await this.get(path, onProgress)); }
    return new Promise((resolve, reject) => { const id = ++this.seq; this.jobs.set(id, { resolve, reject, onProgress }); this.worker.postMessage({ id, url: this.base + path }); });
  }
  // The worker is only needed while the site opens.
  release() { if (this.worker) { this.worker.terminate(); this.worker = null; } }
  async exists(path) { try { const r = await fetch(this.base + path, { method: 'HEAD' }); return r.ok; } catch (e) { return false; } }
}

export async function getJSON(source, path) { return JSON.parse(new TextDecoder().decode(await gunzipMaybe(await source.get(path)))); }
export async function getBin(source, path, onProgress) { return parseBin(await gunzipMaybe(await source.get(path, onProgress))); }
// Unpacked, not yet read (see parseBin).
export async function getRaw(source, path, onProgress) { return source.getUnpacked ? await source.getUnpacked(path, onProgress) : await gunzipMaybe(await source.get(path, onProgress)); }

// Interview text, in chunks, fetched when needed and kept for a while.
export class TextStore {
  constructor(source, lang, info) { this.source = source; this.lang = lang; this.chunk = info.chunk; this.cache = new Map(); this.max = 260; this.loaded = 0; }
  _key(kind, c) { return kind + c; }
  async chunkOf(kind, c) {
    const k = this._key(kind, c);
    let p = this.cache.get(k);
    if (p) { this.cache.delete(k); this.cache.set(k, p); return p; }
    p = getJSON(this.source, `${this.lang}/${kind}/${String(c).padStart(5, '0')}.bin`);
    this.cache.set(k, p);
    p.catch(() => this.cache.delete(k));
    if (this.cache.size > this.max) this.cache.delete(this.cache.keys().next().value);
    return p;
  }
  // rows: interview row numbers. kind: 'p' participant turns, 'a' interviewer turns. Returns Map(row → [[idx, question, text], …]).
  async turns(rows, kind = 'p', onProgress) {
    const by = new Map();
    for (const r of rows) { const c = Math.floor(r / this.chunk); if (!by.has(c)) by.set(c, []); by.get(c).push(r); }
    const out = new Map(), todo = [...by.keys()]; let done = 0;
    const worker = async () => {
      while (todo.length) {
        const c = todo.shift(), data = await this.chunkOf(kind, c);
        for (const r of by.get(c)) out.set(r, data[r - c * this.chunk] || []);
        done++; if (onProgress) onProgress(done / by.size, done, by.size);
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, todo.length) }, worker));
    return out;
  }
  // The participant's text as searches read it: their turns joined by a line break.
  async texts(rows, onProgress) {
    const t = await this.turns(rows, 'p', onProgress), out = new Map();
    for (const [r, turns] of t) out.set(r, turns.map(x => x[2]).join('\n'));
    return out;
  }
  async transcript(row) {
    const [p, a] = await Promise.all([this.turns([row], 'p'), this.turns([row], 'a')]);
    const all = [...p.get(row).map(x => ({ r: 'user', i: x[0], q: x[1], t: x[2] })), ...a.get(row).map(x => ({ r: 'assistant', i: x[0], q: x[1], t: x[2] }))];
    return all.sort((x, y) => x.i - y.i);
  }
}
