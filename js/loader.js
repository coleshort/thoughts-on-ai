// loader.js — a background worker that downloads and unpacks the large data files, so the page stays smooth meanwhile.
// It answers each request {id, url} with progress messages and then the unpacked bytes (handed over, not copied).
self.onmessage = async e => {
  const { id, url } = e.data;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Could not load ${url.split('/').slice(-2).join('/')} (${r.status}).`);
    const total = +r.headers.get('content-length') || 0;
    let buf;
    if (!r.body || !total) buf = await r.arrayBuffer();
    else {
      const reader = r.body.getReader(), parts = []; let got = 0, said = 0;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        parts.push(value); got += value.length;
        if (got - said > 262144 || got === total) { said = got; self.postMessage({ id, got, total }); }
      }
      const out = new Uint8Array(got); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      buf = out.buffer;
    }
    const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (b.length === 2 && b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    self.postMessage({ id, buf }, [buf]);
  } catch (err) { self.postMessage({ id, error: String((err && err.message) || err) }); }
};
