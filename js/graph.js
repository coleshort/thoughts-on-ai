// graph.js — the word graph (Analyze → Map).
export const GRAPH_CSS = `
:host { display:block; }
.gv { position:relative; width:100%; overflow:hidden; border-radius:14px; user-select:none; -webkit-user-select:none;
      font-family: -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; }
.gv svg { width:100%; height:100%; display:block; cursor:grab; touch-action:none; }
.gv svg.dragging { cursor:grabbing; }
.gv .edge { fill:none; stroke-linecap:round; transition: stroke-opacity .25s ease; }
.gv .node { cursor:pointer; }
.gv .node circle { transition: r .25s ease, opacity .25s ease, stroke-width .2s ease; }
.gv .node text { pointer-events:none; paint-order: stroke; stroke-linejoin: round; transition: opacity .25s ease; }
.gv .dim { opacity:.16; }
.gv .tip { position:absolute; pointer-events:none; padding:8px 11px; border-radius:10px; font-size:12.5px; line-height:1.45;
           box-shadow:0 6px 22px rgba(0,0,0,.22); opacity:0; transition:opacity .12s ease; max-width:280px; z-index:3; }
.gv .hub { position:absolute; transform:translate(-50%,-50%); z-index:2; display:flex; align-items:center; gap:6px;
           border-radius:999px; padding:3px 4px 3px 10px; opacity:.94; box-shadow:0 4px 18px rgba(0,0,0,.18); }
.gv .hub input { border:none; outline:none; background:transparent; font: 600 12.5px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif;
                 width: 16ch; text-align:center; }
.gv .hub button { border:none; border-radius:999px; width:20px; height:20px; cursor:pointer; font-size:11px; line-height:20px; padding:0; }
.gv .hint { position:absolute; left:12px; bottom:10px; font-size:11.5px; opacity:.75; pointer-events:none; }
.gv .zoom { position:absolute; right:10px; top:10px; display:flex; flex-direction:column; gap:6px; z-index:2; }
.gv .zoom button { width:30px; height:30px; border-radius:9px; cursor:pointer; font-size:15px; line-height:28px; padding:0; }`;
export default function(component) {
  const { data, setTriggerValue, parentElement } = component;
  if (!data) return;
  const T = data.theme;
  const S = parentElement.__gv || (parentElement.__gv = { k: 1, tx: 0, ty: 0, sig: null });
  let root = parentElement.querySelector('.gv');
  if (!root) { root = document.createElement('div'); root.className = 'gv'; parentElement.appendChild(root); }
  root.innerHTML = '';
  root.style.height = data.height + 'px';
  root.style.background = T.panel;
  root.style.border = '1px solid ' + T.border;

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  root.appendChild(svg);
  const W = () => root.clientWidth || 900, H = () => data.height;
  const g = document.createElementNS(NS, 'g'); svg.appendChild(g);
  const gE = document.createElementNS(NS, 'g'); const gN = document.createElementNS(NS, 'g'); g.appendChild(gE); g.appendChild(gN);
  const tip = document.createElement('div'); tip.className = 'tip'; tip.style.background = T.tipbg; tip.style.color = T.text; tip.style.border = '1px solid ' + T.border; root.appendChild(tip);
  const hint = document.createElement('div'); hint.className = 'hint'; hint.style.color = T.muted; hint.textContent = data.hint || ''; root.appendChild(hint);

  // world → screen: the layout lives in [-1, 1]; fit it to the panel, then apply zoom and pan
  const fit = () => Math.min(W() / 2.5, H() / 2.3);
  const sx = x => W() / 2 + (x * fit()) * S.k + S.tx;
  const sy = y => H() / 2 - (y * fit()) * S.k + S.ty;

  const nodes = data.nodes, byId = {};
  nodes.forEach(n => byId[n.id] = n);
  const fresh = S.sig !== data.sig;
  if (fresh) { S.k = 1; S.tx = 0; S.ty = 0; S.sig = data.sig; }
  let t0 = performance.now(), anim = fresh ? 0 : 1;

  const eEls = data.edges.map(e => {
    const p = document.createElementNS(NS, 'path'); p.setAttribute('class', 'edge');
    p.setAttribute('stroke', T.edge); p.setAttribute('stroke-width', e.w); p.setAttribute('stroke-opacity', e.o); gE.appendChild(p);
    return { e, p };
  });
  const nEls = nodes.filter(n => n.id !== '__hub__').map(n => {
    const el = document.createElementNS(NS, 'g'); el.setAttribute('class', 'node');
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', n.r); c.setAttribute('fill', n.color);
    c.setAttribute('stroke', T.panel); c.setAttribute('stroke-width', 1.5);
    const t = document.createElementNS(NS, 'text'); t.textContent = n.label; t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-size', n.fs); t.setAttribute('fill', T.text); t.setAttribute('stroke', T.panel); t.setAttribute('stroke-width', 3);
    t.setAttribute('font-weight', n.bold ? 600 : 500);
    el.appendChild(c); el.appendChild(t); gN.appendChild(el);
    return { n, el, c, t };
  });
  const nbr = {};
  data.edges.forEach(e => { (nbr[e.s] = nbr[e.s] || new Set()).add(e.t); (nbr[e.t] = nbr[e.t] || new Set()).add(e.s); });

  let hub = null;
  if (data.hub !== null && data.hub !== undefined) {
    hub = document.createElement('div'); hub.className = 'hub';
    hub.style.background = T.ink; hub.style.color = T.onink;
    // The center shows a short name for a long list of terms ("hire +3") so it does not cover the words; click it to see and edit them all.
    const parts = String(data.hub).split(/\s*[,;]\s*|\s+OR\s+/).filter(Boolean);
    const short = parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : (data.hub.length > 20 ? data.hub.slice(0, 18) + '…' : data.hub);
    const fit = () => { inp.style.width = Math.min(34, Math.max(6, inp.value.length + 1)) + 'ch'; };
    const inp = document.createElement('input'); inp.value = short; inp.style.color = T.onink; inp.title = 'Your terms: ' + data.hub + '. Click to edit; press Enter to redraw.';
    inp.addEventListener('focus', () => { inp.value = data.hub; fit(); });
    inp.addEventListener('blur', () => { if (inp.value.trim() === data.hub || !inp.value.trim()) { inp.value = short; fit(); } });
    fit();
    const go = document.createElement('button'); go.textContent = '↵'; go.title = 'Redraw around these terms';
    go.style.background = T.onink; go.style.color = T.ink;
    const submit = () => { const v = inp.value.trim(); if (v && v !== data.hub && v !== short) setTriggerValue('center', v); };
    inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') submit(); });
    inp.addEventListener('input', fit);
    go.addEventListener('click', ev => { ev.stopPropagation(); submit(); });
    ['mousedown', 'dblclick', 'wheel'].forEach(k => hub.addEventListener(k, ev => ev.stopPropagation()));
    hub.appendChild(inp); hub.appendChild(go); root.appendChild(hub);
  }

  const zb = document.createElement('div'); zb.className = 'zoom';
  [['+', 1.25], ['−', 0.8], ['⟲', 0]].forEach(([s, f]) => {
    const b = document.createElement('button'); b.textContent = s; b.style.background = T.panel; b.style.color = T.text; b.style.border = '1px solid ' + T.border;
    b.addEventListener('click', ev => { ev.stopPropagation(); if (f === 0) { S.k = 1; S.tx = 0; S.ty = 0; } else { zoomAt(W() / 2, H() / 2, f); } draw(); });
    zb.appendChild(b);
  });
  root.appendChild(zb);

  const ease = t => 1 - Math.pow(1 - t, 3);
  function pos(n) {
    const a = ease(Math.min(1, anim));
    return [sx(n.x * a), sy(n.y * a)];
  }
  function draw() {
    nEls.forEach(({ n, el }) => { const [x, y] = pos(n); el.setAttribute('transform', `translate(${x},${y})`); });
    nEls.forEach(({ n, t }) => t.setAttribute('y', -(n.r + 5)));
    eEls.forEach(({ e, p }) => {
      const a = byId[e.s], b = byId[e.t]; if (!a || !b) return;
      const [x1, y1] = pos(a), [x2, y2] = pos(b);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
      const bend = e.hub ? 0 : 0.12;                      // gentle arcs between words; straight spokes from the center
      p.setAttribute('d', `M${x1},${y1} Q${mx - dy * bend},${my + dx * bend} ${x2},${y2}`);
    });
    if (hub) { hub.style.left = sx(0) + 'px'; hub.style.top = sy(0) + 'px'; }
  }
  function tick(now) {
    anim = Math.min(1, (now - t0) / 650);
    draw();
    if (anim < 1) requestAnimationFrame(tick);
  }
  draw(); if (anim < 1) requestAnimationFrame(tick);
  const ro = new ResizeObserver(() => draw()); ro.observe(root);

  function zoomAt(px, py, f) {
    const k2 = Math.max(0.4, Math.min(8, S.k * f)); f = k2 / S.k;
    S.tx = (S.tx - (px - W() / 2)) * f + (px - W() / 2);
    S.ty = (S.ty - (py - H() / 2)) * f + (py - H() / 2);
    S.k = k2;
  }
  svg.addEventListener('wheel', ev => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect();
    zoomAt(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0022)));
    draw();
  }, { passive: false });
  let drag = null;
  svg.addEventListener('mousedown', ev => { if (ev.target.closest('.node')) return; drag = [ev.clientX, ev.clientY, S.tx, S.ty]; svg.classList.add('dragging'); });
  const onMove = ev => { if (!drag) return; S.tx = drag[2] + ev.clientX - drag[0]; S.ty = drag[3] + ev.clientY - drag[1]; draw(); };
  const onUp = () => { drag = null; svg.classList.remove('dragging'); };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  svg.addEventListener('dblclick', ev => { if (ev.target.closest('.node')) return; S.k = 1; S.tx = 0; S.ty = 0; draw(); });

  // hover: tooltip and neighborhood highlight
  function focus(id) {
    const keep = id ? new Set([id, ...(nbr[id] || [])]) : null;
    nEls.forEach(({ n, el }) => el.classList.toggle('dim', !!keep && !keep.has(n.id)));
    eEls.forEach(({ e, p }) => p.setAttribute('stroke-opacity', !keep ? e.o : (e.s === id || e.t === id ? Math.min(0.9, e.o * 3 + 0.25) : 0.04)));
  }
  let clickTimer = null;
  nEls.forEach(({ n, el, c }) => {
    el.addEventListener('mouseenter', () => { focus(n.id); c.setAttribute('stroke', T.text); tip.innerHTML = n.tip; tip.style.opacity = 1; });
    el.addEventListener('mousemove', ev => {
      const r = root.getBoundingClientRect(); let x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 12;
      if (x + 290 > r.width) x -= 300; tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    el.addEventListener('mouseleave', () => { focus(null); c.setAttribute('stroke', T.panel); tip.style.opacity = 0; });
    el.addEventListener('click', ev => {
      ev.stopPropagation();
      if (clickTimer) return;
      clickTimer = setTimeout(() => { clickTimer = null; setTriggerValue('open', n.id); }, 260);
    });
    el.addEventListener('dblclick', ev => {
      ev.stopPropagation(); ev.preventDefault();
      if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
      if (data.recenter) setTriggerValue('center', n.id);
    });
  });
  return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); ro.disconnect(); };
}
