// terrain.js — the landscape map. The page supplies its data (see app.js).
export default function(component) {
  const { data, setTriggerValue, parentElement } = component;
  if (!data) return;
  let host = document.getElementById('aiint-terrain');
  if (!host) { host = document.createElement('div'); host.id = 'aiint-terrain'; document.body.appendChild(host); host.__w = null; }
  host.__api = { setTriggerValue, data };
  if (!host.__w) host.__w = makeWorld(host);
  host.__w.update(data);
  if (!window.__aiintTerrainMsg) {
    window.__aiintTerrainMsg = true;
    window.addEventListener('message', ev => {
      const m = ev.data || {};
      const h = document.getElementById('aiint-terrain');
      if (m.aiint === 'terrain-open' && h && h.__w) h.__w.open(m.rect);
    });
  }
}

function makeWorld(host) {
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    .ov{position:fixed;z-index:999989;overflow:hidden;opacity:0;pointer-events:none;background:radial-gradient(120% 90% at 50% 0%,#11151a 0%,#07090b 70%);
        color:#ece9e3;font-family:-apple-system,"Helvetica Neue",Helvetica,Arial,sans-serif;
        transition:left .8s cubic-bezier(.2,.8,.2,1),top .8s cubic-bezier(.2,.8,.2,1),width .8s cubic-bezier(.2,.8,.2,1),height .8s cubic-bezier(.2,.8,.2,1),border-radius .8s ease,opacity .45s ease}
    .ov.on{opacity:1;pointer-events:auto}
    .ov.bg.behind{background:transparent}
    .opening{position:fixed;left:50%;top:46%;transform:translate(-50%,-50%) scale(.97);z-index:1000007;width:min(460px,86vw);padding:26px 28px 20px;border-radius:20px;
             opacity:0;pointer-events:none;transition:opacity .3s ease,transform .45s cubic-bezier(.2,.8,.2,1);color:#ece9e3;
             font-family:-apple-system,"Helvetica Neue",Helvetica,Arial,sans-serif;background:rgba(16,18,22,.9);border:1px solid rgba(255,255,255,.1);
             backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 30px 90px rgba(0,0,0,.6)}
    .opening.on{opacity:1;pointer-events:auto;transform:translate(-50%,-50%) scale(1)}
    .opening .ot{font:600 21px "Iowan Old Style",Palatino,Georgia,serif;color:#f3efe7}
    .opening .os{font-size:12.5px;line-height:1.5;color:rgba(236,233,227,.6);margin-top:4px;min-height:19px}
    .opening .ticks{margin:16px 0 14px;width:100%}
    .opening .ox{float:right;border:none;background:transparent;color:rgba(236,233,227,.6);font:500 13px inherit;cursor:pointer;padding:4px 8px;border-radius:8px}
    .opening .ox:hover{color:#f3efe7;background:rgba(255,255,255,.06)}
    .ov.bg{pointer-events:none !important;filter:saturate(.75) brightness(.55) blur(1.5px);transition:filter .6s ease,opacity .45s ease}
    .ov.bg .top,.ov.bg .bottom,.ov.bg .panel,.ov.bg .card,.ov.bg .status{opacity:0 !important;transition:opacity .3s ease}
    .gear{position:relative;z-index:20}
    .gear>button{border:none;background:transparent;color:rgba(236,233,227,.55);font-size:16px;cursor:pointer;padding:4px 6px;border-radius:8px;line-height:1}
    .gear>button:hover{color:#f3efe7;background:rgba(255,255,255,.06)}
    .gearmenu{position:absolute;bottom:40px;right:-6px;width:300px;z-index:20;background:rgba(14,16,19,.94) !important;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:12px 14px;border-radius:14px;display:none;flex-direction:column;gap:8px;font-size:12.5px;line-height:1.45}
    .gearmenu.on{display:flex}
    .gearmenu label{display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;color:#ece9e3}
    .gearmenu small{opacity:.6;display:block;font-size:11px}
    .sw{position:relative;width:30px;height:17px;border-radius:999px;background:rgba(255,255,255,.18);flex:0 0 30px;transition:background .2s ease}
    .sw::after{content:"";position:absolute;left:2px;top:2px;width:13px;height:13px;border-radius:50%;background:#ece9e3;transition:transform .2s ease}
    .sw.on{background:#8fa9c6} .sw.on::after{transform:translateX(13px)}
    .edit{position:absolute;outline:none;border:none;background:transparent;color:#f6d79b;font:600 22px "Iowan Old Style",Palatino,Georgia,serif;
          text-align:center;caret-color:#f6d79b;transform:translate(-50%,-100%);white-space:nowrap;min-width:2ch;text-shadow:0 0 6px rgba(6,8,10,.9);
          border-bottom:1px solid rgba(246,215,155,.45);padding:0 2px 1px}
    .title b{cursor:text;pointer-events:auto;width:fit-content;min-width:1ch;outline:none;caret-color:#f6d79b;-webkit-user-modify:read-write-plaintext-only}
    .shade{position:absolute;left:0;right:0;pointer-events:none}
    .shade.t{top:0;height:240px;background:linear-gradient(180deg,rgba(7,9,11,.88),rgba(7,9,11,0))}
    .shade.b{bottom:0;height:200px;background:linear-gradient(0deg,rgba(7,9,11,.85),rgba(7,9,11,0))}
    canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:none}
    canvas.drag{cursor:grabbing} canvas.hov{cursor:pointer}
    .glass{background:rgba(16,18,22,.72);border:1px solid rgba(255,255,255,.10);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
    .top{position:absolute;left:24px;top:18px;right:24px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;pointer-events:none}
    .title{max-width:min(720px,60%);font-size:13px;line-height:1.5;color:rgba(236,233,227,.66)}
    .title b{display:block;font:600 24px/1.2 "Iowan Old Style",Palatino,Georgia,serif;color:#f3efe7;margin-bottom:3px}
    .exit{pointer-events:auto;border-radius:999px;padding:8px 14px;font:500 13px inherit;color:#ece9e3;cursor:pointer;white-space:nowrap}
    .ov.home .exit{display:none}
    .leftcol{display:flex;flex-direction:column;gap:14px;max-width:min(760px,62%)}
    .menu{display:none;pointer-events:none}
    .menu .brand,.menu .nav button,.menu .stats{pointer-events:auto}
    .ov.home .menu{display:block}
    .brand{display:flex;align-items:center;gap:12px}
    .brand b{font:600 30px/1.1 "Iowan Old Style",Palatino,Georgia,serif;color:#f3efe7;letter-spacing:.01em}
    .stats{font-size:13px;color:rgba(236,233,227,.62);margin:6px 0 10px 56px}
    .nav{display:flex;gap:6px;margin-left:56px}
    .nav button{border:1px solid rgba(255,255,255,.14);background:rgba(16,18,22,.6);color:#ece9e3;border-radius:999px;padding:6px 14px;font:500 13px inherit;cursor:pointer;backdrop-filter:blur(8px)}
    .nav button:hover{background:#ece9e3;color:#121417}
    .title{max-width:100%}
    .ov.home .title{margin-left:56px}
    .opts{display:flex;gap:2px;border-radius:10px;padding:2px;background:rgba(255,255,255,.06)}
    .opts button{border:none;background:transparent;border-radius:8px;padding:5px 9px;font:500 11.5px inherit;cursor:pointer;color:rgba(236,233,227,.75)}
    .opts button.on{background:rgba(236,233,227,.88);color:#121417}
    .credit{font-size:10.5px;opacity:.45;padding-left:4px}
    .exit kbd{font:11px inherit;opacity:.55;margin-left:6px}
    .card{position:absolute;pointer-events:none;padding:9px 12px;border-radius:12px;font-size:12.5px;line-height:1.5;max-width:290px;opacity:0;transition:opacity .12s ease}
    .bottom{position:absolute;left:24px;bottom:16px;display:flex;flex-direction:column;gap:8px;align-items:stretch;transition:right .35s ease}
    .chips{display:flex;flex-wrap:wrap;gap:6px}
    .chip{border-radius:999px;padding:5px 11px;font-size:12.5px;cursor:pointer;color:#ece9e3;transition:transform .15s ease}
    .chip:hover{transform:translateY(-1px)} .chip i{font-style:normal;opacity:.65;margin-left:6px;font-size:11px}
    .bar{position:relative;z-index:5;display:flex;align-items:center;gap:12px;border-radius:16px;padding:9px 10px 9px 16px;flex-wrap:wrap}
    .bar input{flex:1;min-width:160px;border:none;outline:none;background:transparent;font:500 15px inherit;color:#f3efe7}
    .go{border:none;border-radius:10px;padding:7px 13px;font:600 13px inherit;cursor:pointer;background:#ece9e3;color:#121417}
    .modes{display:flex;gap:2px;border-radius:10px;padding:2px;background:rgba(255,255,255,.06)}
    .modes button{border:none;background:transparent;border-radius:8px;padding:5px 11px;font:500 12px inherit;cursor:pointer;color:#ece9e3}
    .modes button.on{background:#ece9e3;color:#121417}
    .legend{display:flex;align-items:center;gap:7px;font-size:11px;white-space:nowrap;color:rgba(236,233,227,.7)}
    .legend .ramp{width:150px;height:8px;border-radius:4px}
    .hint{font-size:11.5px;opacity:.55;padding-left:4px}
    .pad{display:flex;gap:2px;margin-left:auto}
    .pad button,.helpb{border:1px solid rgba(255,255,255,.14);background:transparent;color:rgba(236,233,227,.75);width:26px;height:26px;border-radius:8px;cursor:pointer;font:600 12px inherit;line-height:1;padding:0}
    .pad button:hover,.helpb:hover{background:rgba(255,255,255,.1);color:#fff}
    .helpb{border-radius:50%;font-size:14px;margin-left:6px}
    .askb{pointer-events:auto;border-radius:999px;padding:8px 18px;font:600 13px inherit;color:#121417;background:#ece9e3;border:1px solid #ece9e3;cursor:pointer;white-space:nowrap}
    .askb:hover{opacity:.9} .askb{margin-top:10px}
    .credit{opacity:.7} .credit a{color:#d2b47c;text-decoration:underline;text-underline-offset:3px;pointer-events:auto}
    .credit a:hover{font-weight:700;color:#e8cf9c}
    .brand{cursor:pointer} .tour .tc{cursor:pointer}
    .ov.home{transition:opacity 1.3s ease,filter .6s ease}
    .tour{position:absolute;inset:0;z-index:60;display:none}
    .tour.on{display:block}
    .tour .ring{position:absolute;border:2px solid #f6cd5c;border-radius:14px;box-shadow:0 0 0 4000px rgba(4,6,8,.62);transition:all .35s ease;pointer-events:none}
    .tour .tc{position:absolute;width:min(360px,86vw);padding:16px 18px 12px;border-radius:16px;background:rgba(18,20,24,.97);border:1px solid rgba(255,255,255,.14);box-shadow:0 20px 60px rgba(0,0,0,.6);transition:left .35s ease,top .35s ease}
    .tour .tc h4{margin:0 0 6px;font:600 17px "Iowan Old Style",Palatino,Georgia,serif;color:#f3efe7}
    .tour .tc p{margin:0 0 12px;font-size:13.5px;line-height:1.5;color:rgba(236,233,227,.85)}
    .tour .tn{display:flex;align-items:center;gap:8px;font-size:12px;color:rgba(236,233,227,.55)}
    .tour .tn span{flex:1}
    .tour .tc h4{padding-right:26px}
    .tour .tskip{position:absolute;right:8px;top:6px;border:none;background:transparent;color:rgba(236,233,227,.65);font-size:20px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:8px}
    .tour .tskip:hover{color:#fff;background:rgba(255,255,255,.08)}
    .tour .tback,.tour .tnext{position:absolute;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.2);
        background:rgba(18,20,24,.97);color:#ece9e3;font-size:20px;line-height:1;cursor:pointer;padding:0 0 3px}
    .tour .tback{left:-46px} .tour .tnext{right:-46px;background:#ece9e3;color:#121417;border-color:#ece9e3}
    .tour .tback:hover,.tour .tnext:hover{opacity:.85}
    /* a little larger everywhere, for easy reading */
    .title{font-size:14.5px} .title b{font-size:27px;line-height:1.25;overflow-wrap:anywhere;margin-bottom:5px} .stats{font-size:14px}
    .nav button{font-size:14px} .chip{font-size:13.5px} .bar input{font-size:14.5px} .modes button{font-size:13px} .legend{font-size:12.5px}
    .hint{font-size:12.5px} .credit{font-size:11.5px} .pb{font-size:14.5px} .card{font-size:13.5px} .gearmenu{font-size:13.5px} .gearmenu small{font-size:12px}
    .leftcol{row-gap:16px} .menu{display:none} .ov.home .menu{display:flex;flex-direction:column;gap:8px}
    .panel{position:absolute;top:0;right:0;bottom:0;width:360px;border-left:1px solid rgba(255,255,255,.08);border-radius:0;display:flex;flex-direction:column;
           transform:translateX(0);transition:transform .35s cubic-bezier(.2,.8,.2,1),width .35s cubic-bezier(.2,.8,.2,1)}
    .panel.wide{width:min(720px,60%)}
    .panel.shut{transform:translateX(100%)}
    .tab{position:absolute;left:-34px;top:50%;transform:translateY(-50%);width:34px;height:64px;border-radius:12px 0 0 12px;cursor:pointer;display:flex;
         align-items:center;justify-content:center;color:#ece9e3;font-size:14px;border-right:none}
    .ph{display:flex;align-items:center;gap:8px;padding:16px 16px 10px 18px;border-bottom:1px solid rgba(255,255,255,.07)}
    .ph .w{font:600 20px "Iowan Old Style",Palatino,Georgia,serif;flex:1;color:#f3efe7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ph button{border:1px solid rgba(255,255,255,.14);background:transparent;color:#ece9e3;border-radius:8px;padding:4px 8px;font:500 12px inherit;cursor:pointer}
    .pb{overflow:auto;padding:12px 18px 90px 18px;font-size:13.5px;line-height:1.55}
    .pb .stat{color:rgba(236,233,227,.72);font-size:12.5px;margin-bottom:10px}
    .pb .ex{margin:10px 0;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06);
            font-family:"Iowan Old Style",Palatino,Georgia,serif;font-size:14px}
    .pb .ex .who{font:500 11px -apple-system,"Helvetica Neue",Arial,sans-serif;opacity:.55;margin-top:6px;display:flex;gap:10px;align-items:center}
    .pb .ex .who a{color:#d8b97f;cursor:pointer;text-decoration:none}
    .pb mark{background:transparent;color:#f6d79b;border-bottom:1px solid #d8b97f;padding:0}
    .pb .acts{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}
    .pb .acts button{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#ece9e3;border-radius:999px;padding:6px 12px;font:500 12.5px inherit;cursor:pointer}
    .pb .acts button.pri{background:#ece9e3;color:#121417;border-color:#ece9e3}
    .pb h4{font:600 13px inherit;margin:16px 0 4px;color:#f3efe7}
    .pb .turn{margin:8px 0;padding:8px 10px;border-radius:8px}
    .pb .turn.user{background:rgba(255,255,255,.05);border-left:2px solid #8fa9c6}
    .pb .turn.assistant{opacity:.75;border-left:2px solid rgba(255,255,255,.15)}
    .pb .turn .q{font:600 10.5px inherit;opacity:.55;text-transform:uppercase;letter-spacing:.05em}
    .status{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);text-align:center;font-size:13px;opacity:0;transition:opacity .3s ease;pointer-events:none;
            padding:14px 18px;border-radius:14px}
    .status.on{opacity:1}
    .ticks{margin:10px auto 0;width:240px;height:16px;background-image:repeating-linear-gradient(90deg,#fff 0 1.5px,transparent 1.5px 7px);
           -webkit-mask-image:linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent);mask-image:linear-gradient(90deg,transparent,#000 30%,#000 70%,transparent);
           -webkit-mask-size:200% 100%;mask-size:200% 100%;animation:sweep 1.3s linear infinite}
    @keyframes sweep{from{-webkit-mask-position:100% 0;mask-position:100% 0}to{-webkit-mask-position:-100% 0;mask-position:-100% 0}}
    /* ---- phones (.ov.m): the map fills the screen; a slim header, one row of words, the search bar, and a sheet that rises from the bottom */
    .ov.m .top{left:12px;right:12px;top:calc(8px + env(safe-area-inset-top))}
    .ov.m .leftcol{max-width:100%;width:100%;row-gap:8px}
    .ov.m.home .menu{flex-direction:row;align-items:center;justify-content:space-between;gap:8px}
    .ov.m .brand{gap:7px} .ov.m .brand svg{width:26px;height:24px} .ov.m .brand b{font-size:17px;white-space:nowrap}
    .ov.m .nav button[data-nav="save"],.ov.m .stats,.ov.m .askb,.ov.m .exit,.ov.m .card,.ov.m .legend,.ov.m .pad,.ov.m .helpb,.ov.m .hint,.ov.m .ph .wide{display:none}
    .ov.m .nav{margin-left:0;gap:5px} .ov.m .nav button{padding:6px 10px;font-size:12.5px}
    .ov.m.home .title{margin-left:2px} .ov.m .title{font-size:12.5px} .ov.m .title b{font-size:21px;margin-bottom:1px}
    .ov.m .shade.t{height:150px} .ov.m .shade.b{height:170px}
    .ov.m .bottom{left:10px;right:10px;bottom:calc(30px + env(safe-area-inset-bottom));gap:7px}
    .ov.m .chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -10px;padding:0 10px}
    .ov.m .chips::-webkit-scrollbar{display:none} .ov.m .chip{flex:0 0 auto;font-size:12.5px;padding:6px 11px}
    .ov.m .bar{gap:8px;padding:7px 8px 7px 14px;border-radius:14px}
    .ov.m .bar input{font-size:16px;min-width:0;flex:1 1 55%} .ov.m .modes{margin-left:0} .ov.m .gear{margin-left:auto}
    .ov.m .credit{font-size:9.5px;opacity:.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ov.m .panel{top:auto;left:0;right:0;bottom:0;width:100%;height:56%;border-left:none;border-top:1px solid rgba(255,255,255,.12);border-radius:18px 18px 0 0;z-index:20;
                 background:rgba(14,16,20,.93);transition:transform .35s cubic-bezier(.2,.8,.2,1),height .35s cubic-bezier(.2,.8,.2,1)}
    .ov.m .panel.wide{width:100%;height:88%}
    .ov.m .panel.shut{transform:translateY(100%)}
    .ov.m .tab{left:50%;top:-26px;transform:translateX(-50%);width:76px;height:26px;border-radius:12px 12px 0 0;border:1px solid rgba(255,255,255,.12);border-bottom:none;font-size:12px}
    .ov.m .ph{padding:12px 16px 8px} .ov.m .ph .w{font-size:18px} .ov.m .pb{padding:10px 16px 40px;font-size:14.5px}
    .ov.m .status{width:max-content;max-width:86vw} .ov.m .status.tip .ticks{display:none}
    .ov.m .gearmenu{right:0;left:auto;max-width:86vw}
  </style>
  <div class="opening" role="dialog" aria-live="polite"><div class="ot">Opening Analyze</div><div class="os">The map waits behind it.</div><div class="ticks"></div><button class="ox">Cancel  <span style="opacity:.5">Esc</span></button></div>
  <div class="ov">
    <canvas></canvas><div class="shade t"></div><div class="shade b"></div>
    <div class="top"><div class="leftcol">
        <div class="menu"><div class="brand"><svg viewBox="0 0 44 40" width="44" height="40"><path d="M3 34 L15 13 L21 22 L28 6 L41 34 Z" stroke="#e7e5e0" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M15 13 L19 34 M28 6 L25 34 M21 22 L25 34 M33 18 L25 34" stroke="#e7e5e0" stroke-width=".8" opacity=".5"/><circle cx="28" cy="6" r="2" fill="#d2b47c"/></svg><b>Thoughts on AI</b></div>
          <div class="stats"></div>
          <div class="nav"><button data-nav="analyze">Analyze</button><button data-nav="save">Save</button><button data-nav="settings">Settings</button></div></div>
        <div class="title"></div></div>
      <button class="askb" title="Ask a language model about these interviews">Ask</button>
      <button class="exit glass">← Back to the page<kbd>Esc</kbd></button></div>
    <div class="card glass"></div>
    <div class="tour"><div class="ring"></div><div class="tc"><button class="tskip" title="Close the tour">×</button><button class="tback" title="Back">‹</button><button class="tnext" title="Next">›</button><h4></h4><p></p><div class="tn"><span></span></div></div></div>
    <div class="status glass"><div class="msg"></div><div class="ticks"></div></div>
    <div class="bottom">
      <div class="chips"></div>
      <div class="bar glass">
        <input placeholder="Travel to a term… (e.g. customers, hiring, trust, loneliness)" spellcheck="false">
        <button class="go">Go ↵</button>
        <div class="modes"><button data-m="heat">Connection</button><button data-m="sent">Sentiment</button></div>
        <div class="gear"><button title="How words are counted and matched">⚙</button>
          <div class="gearmenu glass">
            <label data-o="lemma"><span>Lemmas<small>Count all forms of a word as one: went → go</small></span><i class="sw"></i></label>
            <label data-o="prefix"><span>Wildcards<small>A typed word also matches longer words: found → founder</small></span><i class="sw"></i></label>
            <label data-o="stop"><span>Stopwords<small>Count words such as the, and, it</small></span><i class="sw"></i></label>
            <label data-l="thick"><span>Line width shows strength<small>Thicker line: the word is more tied to your term</small></span><i class="sw"></i></label>
            <label data-l="tone"><span>Line color shows tone<small>Green: sentences with the word sound positive; red: negative</small></span><i class="sw"></i></label>
          </div></div>
        <div class="legend"></div>
        <div class="pad" title="Turn the view (or use the arrow keys)"><button data-k="ArrowLeft">←</button><button data-k="ArrowUp">↑</button><button data-k="ArrowDown">↓</button><button data-k="ArrowRight">→</button></div>
        <button class="helpb" title="How to use the map">?</button>
      </div>
      <div class="hint"></div>
      <div class="credit">Data: Handa et al. (2026), What Half a Million People Want from AI, Anthropic Institute, CC BY 4.0 · Interactive tool by <a href="https://sites.google.com/view/coleshort/" target="_blank" rel="noopener">Cole Short</a></div>
    </div>
    <div class="panel glass shut"><div class="tab glass" title="Show or hide the reading panel">‹</div>
      <div class="ph"><div class="w">Hover a peak</div><button class="wide" title="Wider">⤢</button></div>
      <div class="pb"><div class="stat">Sentences that use the word appear here as you hover. Double-click a peak for the conversations that use it most.</div></div>
    </div>
  </div>`;
  const $ = s => root.querySelector(s);
  const ov = $('.ov'), cv = $('canvas'), ctx = cv.getContext('2d'), card = $('.card'), status = $('.status'), chips = $('.chips'), input = $('input');
  const panel = $('.panel'), pb = $('.pb'), pw = $('.ph .w'), bottom = $('.bottom');
  const M = document.documentElement.classList.contains('m');      // a phone: compact layout, touch only (the page sets the class)
  if (M) { ov.classList.add('m'); $('.tab').textContent = '▴'; pw.textContent = 'Tap a word'; pb.innerHTML = '<div class="stat">Tap a word on the map to read the conversations that use it most.</div>'; }
  const W = { open: false, closing: false, mode: 'heat', peaks: [], byWord: {}, focus: null, cam: { tx: 0, tz: 0, dist: 6, yaw: 0.4, pitch: 0.3 },
              fly: null, pending: null, hover: null, pinned: null, labels: [], t: 0, idle: 0, cache: new Map(), cacheKey: '', closeSeq: null,
              panelSeq: -1, lastData: null, box: null, sentMid: 0.12 };

  // ---------------------------------------------------------------- color
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const HEATS = [[36, 58, 112], [42, 108, 160], [62, 160, 170], [150, 200, 130], [246, 205, 92], [242, 140, 64], [222, 72, 58]];
  function HEAT(v) { v = Math.max(0, Math.min(1, v)) * (HEATS.length - 1); const i = Math.min(HEATS.length - 2, Math.floor(v)); return lerp(HEATS[i], HEATS[i + 1], v - i); }
  function SENT(v) { const r = [224, 84, 72], m = [130, 134, 140], g = [88, 196, 118]; v = Math.max(-1, Math.min(1, v)); return v < 0 ? lerp(m, r, -v) : lerp(m, g, v); }
  function legend() {
    root.querySelectorAll('.modes button').forEach(b => b.classList.toggle('on', b.dataset.m === W.mode));
    const lg = $('.legend');
    if (W.mode === 'sent') lg.innerHTML = `<span>more negative</span><span class="ramp" style="background:linear-gradient(90deg,${rgb(SENT(-1))},${rgb(SENT(0))},${rgb(SENT(1))})"></span><span>more positive</span>`;
    else lg.innerHTML = `<span>${W.focus ? 'weaker tie' : 'type a term'}</span><span class="ramp" style="background:linear-gradient(90deg,${HEATS.map(rgb).join(',')})"></span><span>${W.focus ? 'stronger tie to “' + esc(W.focus.term) + '”' : 'to color by its ties'}</span>`;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------- terrain
  function base(x, z) {   // static gentle ground, so nothing wiggles while you move
    return 0.035 * Math.sin(0.9 * x + 0.5 * z) + 0.03 * Math.sin(1.7 * x - 1.3 * z + 1.1) + 0.016 * Math.sin(3.9 * x + 2.7 * z);
  }
  const grid = new Map();   // peaks bucketed by 2×2 cells for fast lookup
  function index() { grid.clear(); for (const p of W.peaks) { const k = `${Math.floor(p.x / 2)},${Math.floor(p.z / 2)}`; (grid.get(k) || grid.set(k, []).get(k)).push(p); } }
  function nearPeaks(x, z) { const out = []; const gx = Math.floor(x / 2), gz = Math.floor(z / 2); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get(`${gx + a},${gz + b}`); if (l) out.push(...l); } return out; }
  function heatOf(p) { return W.focus ? (p.focus ? 1 : (W.focus.heat[p.word] || 0)) : 0; }
  function sentOf(p) { const v = W.focus && W.focus.sent_map[p.word] !== undefined ? W.focus.sent_map[p.word] : p.sent; return v === null || v === undefined ? null : v; }
  function field(x, z) {
    const key = `${Math.round(x * 1000)},${Math.round(z * 1000)}`;
    let f = W.cache.get(key); if (f) return f;
    let h = base(x, z), wh = 0, hh = 0, ws = 0, ss = 0;
    for (const p of nearPeaks(x, z)) {
      const dx = x - p.x, dz = z - p.z, d2 = (dx * dx + dz * dz) / (p.w * p.w);
      if (d2 > 9) continue;
      const b = p.h * Math.exp(-d2);
      h += b; wh += b; hh += b * heatOf(p);
      const s = sentOf(p); if (s !== null) { ws += b; ss += b * s; }
    }
    const rough = 1 + 0.12 * Math.sin(6.1 * x + 2.3 * z) + 0.07 * Math.sin(13.7 * x - 9.1 * z);
    h += wh * (rough - 1);
    f = [h, wh > 1e-4 ? hh / wh : 0, Math.min(1, wh / 0.1), ws > 1e-4 ? ss / ws : null, Math.min(1, ws / 0.1)];
    W.cache.set(key, f);
    if (W.cache.size > 160000) W.cache.clear();
    return f;
  }

  function setGlobe(g) {
    W.peaks = g.words.map(w => ({ word: w.w, x: w.x, z: w.z, x0: w.x, z0: w.z, h: 0.14 + 0.62 * w.h, h0: 0.14 + 0.62 * w.h, w: 0.34 + 0.12 * w.h, n: w.n, share: w.share, sent: w.sent, sent_n: w.sent_n }));
    W.byWord = {}; W.peaks.forEach(p => W.byWord[p.word] = p);
    W.n_all = g.n_all;
    const ss = W.peaks.map(p => p.sent).filter(v => v !== null && v !== undefined).sort((a, b) => a - b);
    if (ss.length) W.sentMid = ss[Math.floor(ss.length / 2)];
    index(); W.cache.clear();
  }
  function setFocus(f) {
    const before = new Map(W.peaks.map(q => [q, [q.x, q.z, q.h]])), animate = W.open && !W.bg && !!W.focus;
    setFocusNow(f);
    if (!animate) return;
    const items = [];
    for (const q of W.peaks) {
      const o = before.get(q) || [q.x, q.z, 0];                 // a new peak rises from the ground
      if (Math.abs(o[0] - q.x) + Math.abs(o[1] - q.z) + Math.abs(o[2] - q.h) < 1e-4) continue;
      items.push([q, o[0], o[1], o[2], q.x, q.z, q.h]); q.x = o[0]; q.z = o[1]; q.h = o[2];
    }
    if (items.length) { W.morph = { t0: W.t, dur: 1.5, items }; index(); W.cache.clear(); }
  }
  function morphStep() {
    const m = W.morph; if (!m) return;
    const u = Math.min(1, (W.t - m.t0) / m.dur), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    for (const [q, x0, z0, h0, x1, z1, h1] of m.items) { q.x = x0 + (x1 - x0) * e; q.z = z0 + (z1 - z0) * e; q.h = h0 + (h1 - h0) * e; }
    index(); W.cache.clear();
    if (u >= 1) W.morph = null;
  }
  function setFocusNow(f) {
    if (W.morph) { for (const [q, , , , x1, z1, h1] of W.morph.items) { q.x = x1; q.z = z1; q.h = h1; } W.morph = null; }
    W.focus = f;
    W.peaks.filter(p => p.extra).forEach(p => { if (W.byWord[p.word] === p) delete W.byWord[p.word]; });
    W.peaks = W.peaks.filter(p => !p.extra);
    let p = W.byWord[f.term.toLowerCase().replace(/\*$/, '')] || f.words.map(w => W.byWord[w]).find(Boolean);
    if (!p) {   // a term not on the map gets its own summit among the words it is tied to
      let sx = 0, sz = 0, sw = 0;
      f.related.forEach((r, i) => { const q = W.byWord[r.w]; if (q) { const wt = 1 / (i + 1); sx += q.x * wt; sz += q.z * wt; sw += wt; } });
      const x = sw ? sx / sw + 0.6 : W.cam.tx + 2, z = sw ? sz / sw + 0.4 : W.cam.tz;
      p = { word: f.term, x, z, h: 0.5, w: 0.4, n: f.n, share: f.share, sent: f.sent, extra: true };
      W.peaks.push(p);
    }
    W.peaks.forEach(q => { q.focus = false; if (q.x0 !== undefined) { q.x = q.x0; q.z = q.z0; q.h = q.h0; } });
    p.focus = true; p.n = f.n; p.h = Math.max(p.h, 0.92);
    W.focusPeak = p;
    // The ten tied words stand in a ring right around the term, tall enough to read: the strongest nearest and tallest.
    // Each keeps its compass direction from the term where it can. Other peaks nearby sink so the ring is clear.
    const rel = f.related.map((r, i) => {
      let q = W.byWord[r.w];
      if (!q) { q = { word: r.w, x: p.x + Math.cos(i * 2.4), z: p.z + Math.sin(i * 2.4), h: 0.5, w: 0.36, n: r.n, share: null, sent: r.sent, sent_n: r.sent_n, extra: true }; W.peaks.push(q); W.byWord[r.w] = q; }
      return { r, q, i, a: Math.atan2(q.z - p.z, q.x - p.x) };
    }).filter(o => o.q !== p);
    const N = rel.length, order = rel.slice().sort((u, v) => u.a - v.a);
    const base = N ? order[0].a : 0;
    order.forEach((o, k) => {
      const ang = base + k * 2 * Math.PI / N, rad = 1.05 + 0.95 * (o.i / Math.max(1, N - 1)) + (k % 2 ? 0.18 : 0);
      o.q.x = p.x + Math.cos(ang) * rad; o.q.z = p.z + Math.sin(ang) * rad;
      o.q.h = 0.78 - 0.3 * (o.i / Math.max(1, N - 1));
    });
    const inRing = new Set(rel.map(o => o.q));
    W.peaks.forEach(q => { if (q === p || inRing.has(q)) return; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 2.6) q.h = (q.h0 || q.h) * (0.25 + 0.3 * d / 2.6); });
    W.related = new Set(f.related.map(r => r.w));
    W.relInfo = {}; f.related.forEach(r => W.relInfo[r.w] = r);
    const lf = f.related.map(r => r.lift); W.liftLo = Math.max(0.05, Math.min(...lf)); W.liftHi = Math.max(...lf, W.liftLo * 1.05);
    input.value = f.term;
    const moved = W.shownFor && W.shownFor !== f.term;
    const kept = moved && W.keepFor && W.keepFor.toLowerCase() === f.term.toLowerCase();   // the word was double-clicked: its interviews stay in the panel
    if (moved) { W.pinned = null; panel.classList.remove('wide'); if (!kept) { W.panelLock = false; W.top = null; } }   // otherwise the old reading gives way
    W.keepFor = null;
    W.shownFor = f.term;
    index(); W.cache.clear(); legend(); renderChips(); setTitle();
    if (kept) { if (!(W.top && W.top.word.toLowerCase() === f.term.toLowerCase())) requestTop(f.term); }
    else if (moved) hoverPanel(p);
    if (moved) layoutBottom();                                          // the panel stays open or shut as it was, and now describes the new center
  }

  // ---------------------------------------------------------------- camera
  const HS = 1.5;
  function camVecs() {
    const c = W.cam, cp = Math.cos(c.pitch), ty = 0.5;
    const ex = c.tx + Math.sin(c.yaw) * c.dist * cp, ez = c.tz + Math.cos(c.yaw) * c.dist * cp, ey = ty + Math.sin(c.pitch) * c.dist;
    let fx = c.tx - ex, fy = ty - ey, fz = c.tz - ez; const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    return { ex, ey, ez, fx, fy, fz, rx, rz, ux: -rz * fy, uy: rz * fx - rx * fz, uz: rx * fy };
  }
  let V = null, CW = 0, CH = 0, F = 0;
  function proj(x, y, z) {
    const dx = x - V.ex, dy = y * HS - V.ey, dz = z - V.ez;
    const zc = dx * V.fx + dy * V.fy + dz * V.fz;
    if (zc < 0.1) return null;
    const xc = dx * V.rx + dz * V.rz, yc = dx * V.ux + dy * V.uy + dz * V.uz;
    return [CW / 2 + F * xc / zc, CH * 0.55 - F * yc / zc, zc];
  }

  // ---------------------------------------------------------------- drawing
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    CW = ov.clientWidth; CH = ov.clientHeight;
    if (cv.width !== Math.round(CW * dpr) || cv.height !== Math.round(CH * dpr)) { cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    F = Math.min(CW, CH * 1.7) * 0.85;
  }
  function frame() {
    if ((!W.open && !W.closing) || (W.bg && --W.bgFrames < 0)) { W.raf = null; return; }
    W.raf = requestAnimationFrame(frame);
    const now = performance.now() / 1000, dt = Math.min(0.05, now - (W.lastT || now)); W.lastT = now; W.t += dt;
    resize();
    if (W.fly) {
      const f = W.fly, u = Math.min(1, (W.t - f.t0) / f.dur), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      W.cam.tx = f.x0 + (f.x1 - f.x0) * e; W.cam.tz = f.z0 + (f.z1 - f.z0) * e;
      W.cam.dist = f.d0 + (f.d1 - f.d0) * e + f.lift * Math.sin(Math.PI * u);
      W.cam.pitch = f.p0 + (f.p1 - f.p0) * e + 0.12 * Math.sin(Math.PI * u) * Math.min(1, f.lift);
      if (u >= 1) W.fly = null;
    } else if (W.t - W.idle > 10) W.cam.yaw += dt * 0.01;
    if (Math.abs(W.spin) > 1e-5) { W.cam.yaw += W.spin; W.spin *= 0.86; }
    keyMotion(dt); morphStep();   // turns glide to a stop instead of snapping
    V = camVecs();
    const c = W.cam;
    ctx.clearRect(0, 0, CW, CH);
    // a world-fixed grid: vertices never slide, so the mesh stays still as you move
    const g = c.dist < 3.2 ? 0.07 : c.dist < 5.5 ? 0.1 : c.dist < 8 ? 0.14 : 0.2;
    const R = Math.max(3.2, Math.min(10, c.dist * 1.7));
    const fx = V.fx / (Math.hypot(V.fx, V.fz) || 1), fz = V.fz / (Math.hypot(V.fx, V.fz) || 1);
    const cx0 = c.tx + fx * R * 0.35, cz0 = c.tz + fz * R * 0.35;
    const i0 = Math.floor((cx0 - R) / g), i1 = Math.ceil((cx0 + R) / g), j0 = Math.floor((cz0 - R) / g), j1 = Math.ceil((cz0 + R) / g);
    const NI = i1 - i0 + 1, NJ = j1 - j0 + 1;
    const P = new Array(NI * NJ);
    for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
      const x = (i0 + i) * g, z = (j0 + j) * g, f = field(x, z), pr = proj(x, f[0], z);
      P[j * NI + i] = pr ? [pr[0], pr[1], pr[2], f, null] : null;
    }
    const colorOf = (f, depth) => {
      let col;
      if (W.mode === 'sent') col = f[3] === null ? [92, 96, 104] : lerp([92, 96, 104], SENT((f[3] - W.sentMid) / 0.22), Math.min(1, 0.25 + f[4]));
      else col = W.focus ? HEAT(f[1] * Math.min(1, 0.35 + f[2])) : lerp([58, 66, 82], [150, 156, 166], Math.min(1, f[2]));
      const near = Math.min(1, Math.max(0.12, (depth - 0.6) / 1.4));
      const far = Math.max(0, Math.min(1, 1.2 - depth / (c.dist * 2.4)));
      const a = (0.12 + 0.62 * far) * near;
      const q = v => Math.round(v / 16) * 16;
      return `rgba(${q(col[0])},${q(col[1])},${q(col[2])},${(Math.round(a * 12) / 12).toFixed(2)})`;
    };
    const buckets = new Map();
    const seg = (a, b) => {
      if (!a || !b) return;
      if ((a[0] < -60 && b[0] < -60) || (a[0] > CW + 60 && b[0] > CW + 60) || (a[1] > CH + 60 && b[1] > CH + 60) || (a[1] < -60 && b[1] < -60)) return;
      const key = a[4] || (a[4] = colorOf(a[3], a[2]));
      let arr = buckets.get(key); if (!arr) buckets.set(key, arr = []);
      arr.push(a[0], a[1], b[0], b[1]);
    };
    for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) { const a = P[j * NI + i]; if (i < NI - 1) seg(a, P[j * NI + i + 1]); if (j < NJ - 1) seg(a, P[(j + 1) * NI + i]); }
    ctx.lineWidth = 0.75;
    for (const [key, arr] of buckets) { ctx.strokeStyle = key; ctx.beginPath(); for (let k = 0; k < arr.length; k += 4) { ctx.moveTo(arr[k], arr[k + 1]); ctx.lineTo(arr[k + 2], arr[k + 3]); } ctx.stroke(); }
    drawMarks();
  }
  function summit(p) { const f = field(p.x, p.z); return proj(p.x, f[0] + 0.02, p.z); }
  function drawMarks() {
    const c = W.cam;
    // ties from the term's summit to its ten words: thin arcs that make the connections plain
    const fp = W.focusPeak && W.focus ? summit(W.focusPeak) : null;
    if (fp && W.focus) {
      for (const r of W.focus.related) {
        const q = W.byWord[r.w]; if (!q) continue; const s = summit(q); if (!s) continue;
        const mx = (fp[0] + s[0]) / 2, my = Math.min(fp[1], s[1]) - 16 - 0.05 * Math.hypot(s[0] - fp[0], s[1] - fp[1]);
        const heat = W.focus.heat[r.w] || 0.5;
        const toneCol = (W.lines.tone && r.sent !== null && r.sent !== undefined) ? SENT((r.sent - W.sentMid) / 0.22) : null;
        ctx.strokeStyle = rgb(toneCol || (W.lines.tone ? [150, 150, 150] : HEAT(Math.max(0.55, heat))));
        ctx.globalAlpha = 0.7; ctx.lineWidth = W.lines.thick ? 0.9 + 4.1 * (Math.log(Math.max(r.lift, 1e-3) / W.liftLo) / Math.max(0.01, Math.log(W.liftHi / W.liftLo))) : 1.4;
        ctx.beginPath(); ctx.moveTo(fp[0], fp[1]); ctx.quadraticCurveTo(mx, my, s[0], s[1]); ctx.stroke();
      }
      // a beacon above the term's summit
      const gr = ctx.createLinearGradient(0, fp[1] - 120, 0, fp[1]); gr.addColorStop(0, 'rgba(246,205,92,0)'); gr.addColorStop(1, 'rgba(246,205,92,.85)');
      ctx.globalAlpha = 1; ctx.strokeStyle = gr; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fp[0], fp[1] - 120); ctx.lineTo(fp[0], fp[1]); ctx.stroke();
      const pulse = 6 + 4 * (0.5 + 0.5 * Math.sin(W.t * 2.4));
      ctx.strokeStyle = 'rgba(246,205,92,.8)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(fp[0], fp[1], pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // labels: the term, its ten words, then as many others as fit without overlapping
    W.labels = [];
    const placed = [];
    const o0 = ov.getBoundingClientRect();
    for (const sel of ['.leftcol', '.bottom']) { const e = $(sel).getBoundingClientRect(); if (e.width) placed.push([e.left - o0.left - 6, e.top - o0.top - 6, e.right - o0.left + 6, e.bottom - o0.top + 6]); }
    const cand = W.peaks.map(p => { const s = summit(p); if (!s) return null; const pri = p.focus ? 3 : W.related && W.related.has(p.word) ? 2 : (p === W.hover || p === W.pinned) ? 2.5 : 1; return { p, s, pri }; })
                        .filter(o => o && o.s[0] > -60 && o.s[0] < CW + 60 && o.s[1] > -30 && o.s[1] < CH + 30 && o.s[2] < c.dist * 3.2)
                        .sort((a, b) => b.pri - a.pri || b.p.h - a.p.h);
    let small = 0;
    for (const { p, s, pri } of cand) {
      if (p.focus && W.hideFocusLabel) continue;
      const [x, y, depth] = s;
      const scale = Math.max(0.6, Math.min(1.3, 4.5 / depth));
      const fs = (pri >= 3 ? 22 : pri >= 2 ? 14.5 : 11.5) * scale;
      ctx.font = `${pri >= 3 ? 600 : pri >= 2 ? 600 : 500} ${fs}px ${pri >= 3 ? '"Iowan Old Style",Palatino,Georgia,serif' : '-apple-system,"Helvetica Neue",Helvetica,Arial,sans-serif'}`;
      const label = pri >= 3 ? shortTerm(p.word) : pri >= 2 && W.relInfo && W.relInfo[p.word] ? `${p.word}  ${(100 * W.relInfo[p.word].share).toFixed(0)}%` : p.word;
      const w = ctx.measureText(label).width;
      const box = [x - w / 2 - 4, y - 8 - fs, x + w / 2 + 4, y + 4];
      if (pri < 2) { if (small > 60 || placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue; small++; }
      placed.push(box);
      const alpha = pri >= 2 ? 1 : Math.max(0.35, Math.min(0.85, 1.25 - depth / (c.dist * 2.2)));
      let dot = pri >= 3 ? '#f6cd5c' : '#e8e4dc';
      if (W.mode === 'sent') { const v = sentOf(p); if (v !== null) dot = rgb(SENT((v - W.sentMid) / 0.22)); }
      else if (W.focus && pri < 3) dot = rgb(HEAT(heatOf(p)));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = dot; ctx.beginPath(); ctx.arc(x, y, pri >= 3 ? 4.5 : pri >= 2 ? 3.4 : 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(6,8,10,.82)'; ctx.strokeText(label, x, y - 7);
      ctx.fillStyle = pri >= 3 ? '#f6d79b' : (p === W.hover ? '#f6d79b' : pri >= 2 ? '#f3efe7' : '#d9d5cd'); ctx.fillText(label, x, y - 7);
      W.labels.push({ p, x0: box[0], x1: box[2], y0: box[1], y1: box[3] + 6 });
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- panel (right)
  const f2 = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
  function mark(text, word) { const rx = new RegExp('\\b(' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')\\b', 'gi'); return esc(text).replace(rx, '<mark>$1</mark>'); }
  function showPanel(open) { panel.classList.toggle('shut', !open); $('.tab').textContent = M ? (open ? '▾' : '▴') : (open ? '›' : '‹'); layoutBottom(); }
  // The panel opens by itself only until the visitor has shut it with the tab; after that, only the tab opens it.
  function offerPanel() { if (!W.userShut && panel.classList.contains('shut')) showPanel(true); }
  function layoutBottom() { if (M) return; const shut = panel.classList.contains('shut'), rt = (shut ? 24 : panel.getBoundingClientRect().width + 24) + 'px'; bottom.style.right = rt; $('.top').style.right = shut ? '56px' : rt; }
  function shortTerm(t) {       // "hire, hiring, employee*, staff" reads as "hire +3" on the map; the title keeps the full list
    const parts = String(t).split(/\s*[,;]\s*|\s+OR\s+/).filter(Boolean);
    if (parts.length > 1) return `${parts[0]} +${parts.length - 1}`;
    return t.length > 26 ? t.slice(0, 24) + '…' : t;
  }
  function statLine(p) {
    const f = W.focus, r = W.relInfo && W.relInfo[p.word];
    // "more" or "less" positive is said only when the difference from the usual tone is statistically significant (5% level)
    const tone = (v, sig) => (v === null || v === undefined) ? '' : ` Sentences with it sound ${sig > 0 ? 'more positive than usual' : sig < 0 ? 'more negative than usual' : 'about as positive as usual'} (tone ${f2(v)}, on a scale from −1 to +1).`;
    if (p.focus && f) return `Your term. <b>${f.n.toLocaleString()}</b> of ${f.n_all.toLocaleString()} interviews mention it (${(100 * f.share).toFixed(1)}%).` + tone(f.sent, f.sent_sig);
    if (r) return `<b>${(100 * r.share).toFixed(0)}%</b> of the interviews that mention your term also use this word. Among all other interviews, ${(100 * r.share_else).toFixed(1)}% do. The word is <b>${r.lift.toFixed(1)} times as common</b> alongside your term (the first share divided by the second).` + tone(r.sent, r.sent_sig);
    const base = `${p.n.toLocaleString()} interviews use this word` + (p.share !== null && p.share !== undefined ? ` (${(100 * p.share).toFixed(1)}%).` : '.');
    if (f) { const h = f.heat[p.word] || 0; return base + ` Its tie to your term is ${h > 0.66 ? 'strong' : h > 0.33 ? 'moderate' : h > 0.05 ? 'weak' : 'negligible'}: color shows how much more common the word is in interviews that mention your term.`; }
    return base;
  }
  function hoverPanel(p) {
    if (W.panelLock) return;
    pw.textContent = p.word;
    const ex = (W.focus && W.focus.excerpts && W.focus.excerpts[p.word]) || [];
    pb.innerHTML = `<div class="stat">${statLine(p)}</div>
      <div class="acts"><button class="pri" data-a="top">Conversations that use it most</button><button data-a="go">Travel here</button><button data-a="analyze">All ${p.n ? p.n.toLocaleString() : ''} on Analyze →</button></div>
      ${ex.length ? `<h4>${W.focus ? 'In interviews that mention “' + esc(W.focus.term) + '”' : 'Sentences'}</h4>` : '<div class="stat" style="margin-top:14px">Double-click the peak (or press the first button) to read the conversations that use it most.</div>'}
      ${ex.map(e => `<div class="ex">“${mark(e.s, p.word)}”<div class="who">interview ${esc(e.id)} <a data-read="${esc(e.id)}">read interview</a></div></div>`).join('')}`;
    wireActs(p.word);
  }
  function wireActs(word) {
    pb.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'top') requestTop(word);
      if (a === 'go') { const p = W.byWord[word]; if (p) travel(p); else request(word); }
      if (a === 'analyze') { opening('Analyze'); trigger('analyze', word); }
    }));
    pb.querySelectorAll('[data-read]').forEach(a => a.addEventListener('click', () => { W.panelLock = true; pw.textContent = 'Interview ' + a.dataset.read; pb.innerHTML = '<div class="stat">Opening the interview …</div>'; trigger('read', a.dataset.read); }));
  }
  function requestTop(word) {
    W.panelLock = true; offerPanel(); W.top = null;
    pw.textContent = word; pb.innerHTML = `<div class="stat">Finding the conversations that use “${esc(word)}” most …</div>`;
    trigger('top', word);
  }
  // One interview in the list: its sentences with the word, and a link to read it in full.
  function topItem(t, word) {
    const el = document.createElement('div'); el.className = 'ex';
    el.innerHTML = `${t.ex.map(s => '“' + mark(s, word) + '”').join('<br><br>')}<div class="who">${t.n}× · ${esc(t.country || '')} · interview ${esc(t.id)} <a data-read="${esc(t.id)}">read interview</a></div>`;
    el.querySelector('[data-read]').addEventListener('click', () => { W.panelLock = true; W.top = null; pw.textContent = 'Interview ' + t.id; pb.innerHTML = '<div class="stat">Opening the interview …</div>'; trigger('read', t.id); });
    return el;
  }
  function topFoot() {
    const T = W.top, ft = pb.querySelector('.more'); if (!T || !ft) return;
    ft.textContent = T.busy ? 'Loading more …' : T.more ? 'Scroll for more' : (T.loaded > 10 ? `All ${T.loaded.toLocaleString()} shown.` : '');
  }
  // The list grows ten interviews at a time as the reader nears its end.
  function topMore() {
    const T = W.top;
    if (!T || !T.more || T.busy || panel.classList.contains('shut')) return;
    if (pb.scrollTop + pb.clientHeight < pb.scrollHeight - 260) return;
    T.busy = true; topFoot(); trigger('more', { word: T.word, offset: T.loaded });
  }
  pb.addEventListener('scroll', topMore, { passive: true });
  function renderPanel(d) {
    if (!d) return;
    if (d.kind === 'more') {                                  // the next ten for the list on show
      const T = W.top, list = pb.querySelector('.list');
      if (!T || !list || d.word !== T.word || d.offset !== T.loaded) return;
      d.top.forEach(t => list.appendChild(topItem(t, d.word)));
      T.loaded += d.top.length; T.more = !!d.more && d.top.length > 0; T.busy = false; topFoot();
      setTimeout(topMore, 60);
      return;
    }
    W.panelLock = true; offerPanel(); W.top = null;
    if (d.kind === 'top' && !d.total) {
      pw.textContent = d.word;
      pb.innerHTML = `<div class="stat">No interview in this selection uses “${esc(d.word)}”.</div><div class="acts"><button data-a="free">Back to hovering</button></div>`;
      const fr0 = pb.querySelector('[data-a=free]'); if (fr0) fr0.addEventListener('click', () => { W.panelLock = false; });
    } else if (d.kind === 'top') {
      pw.textContent = d.word;
      pb.innerHTML = `<div class="stat">${d.total.toLocaleString()} interviews use “${esc(d.word)}”. Listed from most mentions to fewest.</div>
        <div class="acts"><button class="pri" data-a="analyze">Read all ${d.total.toLocaleString()} on Analyze →</button><button data-a="go">Travel here</button><button data-a="free">Back to hovering</button></div>
        <div class="list"></div><div class="more stat" style="text-align:center;margin:14px 0 0"></div>`;
      const list = pb.querySelector('.list'); d.top.forEach(t => list.appendChild(topItem(t, d.word)));
      wireActs(d.word);
      const fr = pb.querySelector('[data-a=free]'); if (fr) fr.addEventListener('click', () => { W.panelLock = false; W.top = null; });
      W.top = { word: d.word, total: d.total, loaded: d.top.length, more: !!d.more, busy: false }; topFoot();
      setTimeout(topMore, 400);                                // a tall panel may show the end of the first ten at once
    } else if (d.kind === 'read') {
      panel.classList.add('wide'); layoutBottom();
      const w = W.pinned ? W.pinned.word : (W.focus ? W.focus.term : '');
      pw.textContent = `Interview ${d.id}`;
      pb.innerHTML = `<div class="stat">${esc(d.country || '')} · ${d.turns.length} turns</div>
        <div class="acts"><button data-a="free">Back to hovering</button></div>` +
        d.turns.map(t => `<div class="turn ${t.r === 'user' ? 'user' : 'assistant'}"><div class="q">${t.r === 'user' ? 'Participant' : 'Interviewer'}${t.q >= 1 && t.q <= 9 ? ' · Q' + t.q : ''}</div>${w ? mark(t.t, w.replace(/\*$/, '')) : esc(t.t)}</div>`).join('');
      const fr = pb.querySelector('[data-a=free]'); if (fr) fr.addEventListener('click', () => { W.panelLock = false; panel.classList.remove('wide'); layoutBottom(); });
    }
    if (M) pb.querySelectorAll('[data-a=free]').forEach(b => { if (d.kind === 'read') b.textContent = 'Close'; else b.remove(); });      // a phone has no hovering to go back to
    pb.scrollTop = 0;
  }
  $('.tab').addEventListener('click', () => { const opening = panel.classList.contains('shut'); W.userShut = !opening; showPanel(opening); });
  $('.ph .wide').addEventListener('click', () => { panel.classList.toggle('wide'); layoutBottom(); });

  // ---------------------------------------------------------------- chips and title
  function renderChips() {
    chips.innerHTML = '';
    if (!W.focus) return;
    W.focus.related.forEach(r => {
      const b = document.createElement('span'); b.className = 'chip glass';
      let extra = `${(100 * r.share).toFixed(0)}% · ${r.lift.toFixed(1)}×`, col = HEAT(W.focus.heat[r.w] || 0.5);
      if (W.mode === 'sent') { extra = r.sent === null ? 'n/a' : f2(r.sent); col = r.sent === null ? [120, 120, 120] : SENT((r.sent - W.sentMid) / 0.22); }
      b.style.borderColor = rgb(col);
      b.innerHTML = `${esc(r.w)}<i>${extra}</i>`;
      b.title = `In ${(100 * r.share).toFixed(0)}% of interviews that mention “${W.focus.term}” (${r.lift.toFixed(1)}× as likely as elsewhere)`;
      b.addEventListener('mouseenter', () => { const p = W.byWord[r.w]; if (p) { W.hover = p; hoverPanel(p); offerPanel(); } });
      let ct = null;
      b.addEventListener('click', () => { if (ct) return; ct = setTimeout(() => { ct = null; const p = W.byWord[r.w]; if (p) visit(p); else requestTop(r.w); }, 250); });
      b.addEventListener('dblclick', () => { clearTimeout(ct); ct = null; const p = W.byWord[r.w]; if (p) travel(p); else request(r.w); });
      chips.appendChild(b);
    });
  }
  function setTitle() {
    if (W.editing) return;                   // never rewrite the title under the caret
    const f = W.focus, t = $('.title');
    if (!f) t.innerHTML = `<b>The landscape of the interviews</b>${W.n_all ? W.n_all.toLocaleString() + ' interviews · ' : ''}every peak is a word; taller peaks are used by more people; neighbors are used together`;
    else t.innerHTML = `<b>${esc(f.term)}</b>Mentioned in ${f.n.toLocaleString()} interviews`;
    wireTitle(t.querySelector('b'));
  }
  // The term in the title is text you can edit in place: one click puts a caret in it; Enter travels, Esc puts it back.
  function wireTitle(b) {
    try { b.contentEditable = 'plaintext-only'; } catch (e) { b.contentEditable = 'true'; }
    if (b.contentEditable !== 'plaintext-only') b.contentEditable = 'true';
    b.spellcheck = false; b.setAttribute('role', 'textbox'); b.setAttribute('aria-label', 'Term');
    let original = '';
    b.addEventListener('focus', () => {
      W.editing = true; original = b.textContent;
      if (!W.focus) { const sel = root.getSelection ? root.getSelection() : window.getSelection(); const rg = document.createRange(); rg.selectNodeContents(b); sel.removeAllRanges(); sel.addRange(rg); }
    });
    b.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); b.blur(); }
      else if (e.key === 'Escape') { e.preventDefault(); b.textContent = original; b.blur(); }
    });
    b.addEventListener('paste', e => { e.preventDefault(); const tx = (e.clipboardData || window.clipboardData).getData('text').replace(/\s+/g, ' '); document.execCommand('insertText', false, tx); });
    b.addEventListener('mousedown', e => e.stopPropagation());
    b.addEventListener('blur', () => {
      W.editing = false;
      const v = b.textContent.replace(/\s+/g, ' ').trim();
      if (v && v !== original.trim() && (W.focus || v !== 'The landscape of the interviews')) request(v);
      else { b.textContent = original; setTitle(); }
    });
  }
  // double-click the term (on the map or in the title) and type over it: no box, the word itself becomes editable
  function finishEdit(el, v, original) {
    W.editing = false; v = (v || '').trim();
    if (v && v !== original) request(v);
  }
  function editAt(x, y) {
    if (!W.focus) return;
    W.editing = true;
    const ed = document.createElement('span'); ed.className = 'edit'; ed.contentEditable = 'true'; ed.spellcheck = false;
    ed.textContent = W.focus.term; ed.style.left = x + 'px'; ed.style.top = y + 'px';
    ov.appendChild(ed); ed.focus();
    const sel = root.getSelection ? root.getSelection() : window.getSelection(); const rg = document.createRange(); rg.selectNodeContents(ed); sel.removeAllRanges(); sel.addRange(rg);
    W.hideFocusLabel = true;
    let ended = false;
    const done = keep => { if (ended) return; ended = true; const v = ed.textContent; ed.remove(); W.hideFocusLabel = false; if (keep) finishEdit(ed, v, W.focus.term); else W.editing = false; };
    ed.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } if (e.key === 'Escape') done(false); });
    ed.addEventListener('blur', () => done(true));
  }

  // ---------------------------------------------------------------- interaction
  function trigger(k, v) { const api = host.__api; if (api) api.setTriggerValue(k, v); }
  function request(term) {
    W.pending = term; input.value = term;
    status.querySelector('.msg').textContent = `Traveling to “${term}” …`; status.classList.add('on');
    trigger('go', term);
    clearTimeout(W.pendT);          // never leave the notice up: if no answer comes, say so and give the map back
    W.pendT = setTimeout(() => {
      if (W.pending !== term) return;
      W.pending = null; status.querySelector('.msg').textContent = `No answer for “${term}”. Try again.`; setTitle();
      setTimeout(() => { if (!W.pending) status.classList.remove('on'); }, 2600);
    }, 25000);
  }
  function flyTo(x, z, d1, p1) {
    const dist = Math.hypot(x - W.cam.tx, z - W.cam.tz);
    W.fly = { t0: W.t, dur: 1.3 + Math.min(1.9, dist * 0.22), x0: W.cam.tx, z0: W.cam.tz, x1: x, z1: z, d0: W.cam.dist, d1: d1 || 6, p0: W.cam.pitch, p1: p1 || 0.3,
              lift: Math.min(4, dist * 0.35) };
    W.idle = W.t;
  }
  function visit(p) {          // one click: go to the word and list the interviews that use it most
    W.pinned = p; flyTo(p.x, p.z, 3.4, 0.27); requestTop(p.word);
  }
  function travel(p) { flyTo(p.x, p.z, 6, 0.3); if (!W.focus || W.focus.term !== p.word) { W.keepFor = p.word; request(p.word); } }
  function hit(mx, my) {     // the label under the pointer, or the nearest one within a few pixels (small labels are hard to hit)
    const ex = W.labels.slice().reverse().find(l => mx >= l.x0 && mx <= l.x1 && my >= l.y0 && my <= l.y1);
    if (ex) return ex;
    let best = null, bd = 18;
    for (const l of W.labels) { const dx = Math.max(l.x0 - mx, 0, mx - l.x1), dy = Math.max(l.y0 - my, 0, my - l.y1), d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = l; } }
    return best;
  }
  let drag = null, clickT = null;
  cv.addEventListener('mousedown', ev => { drag = { x: ev.clientX, y: ev.clientY, moved: 0, rot: !(ev.shiftKey || ev.button === 2) }; cv.classList.add('drag'); W.fly = null; W.idle = W.t; });
  cv.addEventListener('contextmenu', ev => ev.preventDefault());
  const onMove = ev => {
    if (!W.open || W.bg) return;
    if (drag) {
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y; drag.x = ev.clientX; drag.y = ev.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.rot) { W.cam.yaw -= dx * 0.0045; W.cam.pitch = Math.max(0.08, Math.min(1.1, W.cam.pitch + dy * 0.003)); }
      else { const k = W.cam.dist / Math.max(400, F) * 1.3, v = camVecs(), fl = Math.hypot(v.fx, v.fz) || 1; W.cam.tx += (-v.rx * dx + v.fx / fl * dy) * k; W.cam.tz += (-v.rz * dx + v.fz / fl * dy) * k; }
      W.idle = W.t; return;
    }
    const r = ov.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    if ((ev.composedPath ? ev.composedPath()[0] : ev.target) !== cv) return;   // events from inside the shadow root reach window retargeted to the host
    const h = hit(mx, my);
    const p = h ? h.p : null;
    if (p !== W.hover) { W.hover = p; if (p) { hoverPanel(p); offerPanel(); } }
    cv.classList.toggle('hov', !!p);
    if (p) { card.innerHTML = `<b>${esc(p.word)}</b><br>${statLine(p)}`; card.style.opacity = 1; let x = mx + 16, y = my + 14; if (x + 300 > CW) x -= 320; if (y + 120 > CH) y -= 130; card.style.left = x + 'px'; card.style.top = y + 'px'; }
    else card.style.opacity = 0;
  };
  const onUp = ev => {
    if (!drag) return;
    const wasClick = drag.moved < 5; drag = null; cv.classList.remove('drag');
    const r0 = ov.getBoundingClientRect(), h0 = wasClick && ev ? hit(ev.clientX - r0.left, ev.clientY - r0.top) : null;
    if (wasClick && (h0 || W.hover) && W.open && !W.bg) {
      const p = h0 ? h0.p : W.hover;
      if (clickT) return;
      clickT = setTimeout(() => { clickT = null; visit(p); }, 250);
    }
  };
  window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
  cv.addEventListener('dblclick', ev => {
    if (clickT) { clearTimeout(clickT); clickT = null; }
    const r = ov.getBoundingClientRect(), h = hit(ev.clientX - r.left, ev.clientY - r.top);
    if (h && h.p.focus) { editAt((h.x0 + h.x1) / 2, h.y1 - 6); return; }
    if (h) { W.pinned = null; travel(h.p); }          // two clicks: the word becomes the center; its ties are worked out
  });
  function zoom(f) {
    const d = W.cam.dist * f;
    if (d > 13) { W.outPush = (W.outPush || 0) + (d - 13); if (W.outPush > 4) { close(); return; } } else W.outPush = 0;
    W.cam.dist = Math.max(1.4, Math.min(13, d)); W.idle = W.t; W.fly = null;
  }
  // every wheel and gesture over the layer stays inside it, so the page itself never zooms or scrolls underneath
  ov.addEventListener('wheel', ev => {
    if (ev.target.closest && ev.target.closest('.pb')) return;           // let the reading panel scroll
    ev.preventDefault();
    if (ev.ctrlKey) { zoom(Math.exp(ev.deltaY * 0.012)); return; }       // trackpad pinch
    if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) { W.spin += Math.max(-0.02, Math.min(0.02, ev.deltaX * 0.0006)); W.idle = W.t; W.fly = null; }   // swipe sideways to turn
    else zoom(Math.exp(ev.deltaY * 0.0015));
  }, { passive: false });
  let g0 = 1, r0 = 0;
  ov.addEventListener('gesturestart', ev => { ev.preventDefault(); g0 = 1; r0 = 0; });
  ov.addEventListener('gesturechange', ev => {        // Safari / trackpad: two fingers pinch to zoom, pivot around each other to turn
    ev.preventDefault();
    if (Math.abs(ev.scale - g0) > 0.004) zoom(g0 / ev.scale); g0 = ev.scale;
    let dr = ev.rotation - r0; r0 = ev.rotation;
    if (Math.abs(dr) > 0.15) { W.spin += -dr * Math.PI / 180 * 0.13; W.idle = W.t; W.fly = null; }   // gentle: about half the finger turn, eased
  });
  // Touch: one finger turns the view, a tap selects a word, a second tap on it travels there; two fingers zoom and turn.
  let t2 = null, t1 = null, lastTap = null;
  cv.addEventListener('touchstart', ev => {
    ev.preventDefault();                                   // the touch is handled here; no mouse events are made up from it
    if (ev.touches.length === 2) { const [a, b] = ev.touches; drag = null; t1 = null; t2 = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), a: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) }; }
    else if (ev.touches.length === 1) { const t = ev.touches[0]; t1 = { x: t.clientX, y: t.clientY }; drag = { x: t.clientX, y: t.clientY, moved: 0, rot: true }; W.fly = null; W.idle = W.t; }
  }, { passive: false });
  cv.addEventListener('touchmove', ev => {
    ev.preventDefault();
    if (t2 && ev.touches.length === 2) {
      const [a, b] = ev.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), an = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
      zoom(t2.d / d); W.spin += -(an - t2.a) * 0.09; t2 = { d, a: an };
    } else if (drag && ev.touches.length === 1) { const t = ev.touches[0]; t1 = { x: t.clientX, y: t.clientY }; onMove({ clientX: t.clientX, clientY: t.clientY }); }
  }, { passive: false });
  cv.addEventListener('touchend', ev => {
    if (ev.touches.length) { t2 = null; drag = null; return; }
    t2 = null;
    const d = drag, pt = t1; drag = null; t1 = null;
    if (!d || d.moved >= 8 || !pt || !W.open || W.bg) return;          // a drag, not a tap
    const r = ov.getBoundingClientRect(), h = hit(pt.x - r.left, pt.y - r.top), now = performance.now();
    if (!h) { lastTap = null; return; }
    if (lastTap && lastTap.p === h.p && now - lastTap.t < 380) {       // second tap on the same word: it becomes the center
      if (clickT) { clearTimeout(clickT); clickT = null; }
      lastTap = null; if (!h.p.focus) { W.pinned = null; travel(h.p); }
      return;
    }
    lastTap = { p: h.p, t: now };
    if (clickT) clearTimeout(clickT);
    clickT = setTimeout(() => { clickT = null; visit(h.p); }, 300);
  });
  cv.addEventListener('touchcancel', () => { t2 = null; drag = null; t1 = null; });
  // W A S D slide the map; the arrow keys (and Q / E) turn and tilt the view. Held keys ease in and out, frame by frame.
  const MOVE = { w: [0, 1], s: [0, -1], a: [-1, 0], d: [1, 0] }, TURN = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], q: [1, 0], e: [-1, 0] };
  W.keys = new Set(); W.vel = [0, 0, 0, 0];
  window.addEventListener('keyup', ev => { const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key; W.keys.delete(k); });
  window.addEventListener('blur', () => W.keys.clear());
  function keyMotion(dt) {
    let mx = 0, mz = 0, ty = 0, tp = 0;
    if (!W.bg && !W.editing) W.keys.forEach(k => { if (MOVE[k]) { mx += MOVE[k][0]; mz += MOVE[k][1]; } if (TURN[k]) { ty += TURN[k][0]; tp += TURN[k][1]; } });
    const ease = 1 - Math.exp(-dt * 9), tgt = [mx, mz, ty, tp];
    for (let i = 0; i < 4; i++) W.vel[i] += (tgt[i] - W.vel[i]) * ease;
    if (Math.abs(W.vel[0]) + Math.abs(W.vel[1]) > 0.002) {
      const v = camVecs(), fl = Math.hypot(v.fx, v.fz) || 1, sp = W.cam.dist * 0.55 * dt;
      W.cam.tx += (v.rx * W.vel[0] + v.fx / fl * W.vel[1]) * sp; W.cam.tz += (v.rz * W.vel[0] + v.fz / fl * W.vel[1]) * sp; W.idle = W.t;
    }
    if (Math.abs(W.vel[2]) + Math.abs(W.vel[3]) > 0.002) {
      W.cam.yaw += W.vel[2] * 1.1 * dt; W.cam.pitch = Math.max(0.08, Math.min(1.1, W.cam.pitch + W.vel[3] * 0.6 * dt)); W.idle = W.t;
    }
  }
  root.querySelectorAll('.pad button').forEach(b => {
    const on = e => { e.preventDefault(); W.keys.add(b.dataset.k); W.fly = null; }, off = () => W.keys.delete(b.dataset.k);
    b.addEventListener('mousedown', on); b.addEventListener('touchstart', on, { passive: false });
    ['mouseup', 'mouseleave', 'touchend', 'touchcancel'].forEach(n => b.addEventListener(n, off));
  });
  $('.askb').addEventListener('click', () => { opening('Ask'); trigger('nav', 'ask'); });
  $('.brand').addEventListener('click', () => { hide(); trigger('nav', 'cover'); });
  $('.brand').title = 'Back to the cover page';
  window.addEventListener('keydown', ev => {
    if (tourEl.classList.contains('on')) {
      if (ev.key === 'Escape') tourEnd();
      else if (ev.key === 'ArrowRight' || ev.key === 'Enter' || ev.key === ' ') tourNext();
      else if (ev.key === 'ArrowLeft') tourBack();
      else return;
      ev.preventDefault(); return;
    }
    if (ev.key === 'Escape' && op.classList.contains('on')) { cancelOpening(); return; }
    if (!W.open || W.bg || W.editing) return;
    if (ev.key === 'Escape') { close(); return; }
    if (ev.target === input) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (MOVE[k] || TURN[k]) { W.keys.add(k); W.idle = W.t; W.fly = null; ev.preventDefault(); if (!W.raf) { W.lastT = null; W.raf = requestAnimationFrame(frame); } }
    if (ev.key === '+' || ev.key === '=') zoom(0.85); if (ev.key === '-') zoom(1.18);
  });
  $('.exit').addEventListener('click', () => close());
  const submit = () => { const v = input.value.trim(); if (v) request(v); };
  input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') submit(); if (ev.key === 'Escape') { input.blur(); close(); } });
  $('.go').addEventListener('click', submit);
  root.querySelectorAll('.modes button').forEach(b => b.addEventListener('click', () => { W.mode = b.dataset.m; legend(); renderChips(); W.cache.clear(); }));
  W.lines = { thick: true, tone: true };
  try { const sv = JSON.parse(localStorage.getItem('aiint-lines') || 'null'); if (sv) W.lines = { thick: !!sv.thick, tone: !!sv.tone }; } catch (e) {}
  function paintOpts() {
    root.querySelectorAll('.gearmenu label[data-o]').forEach(b => b.querySelector('.sw').classList.toggle('on', !!(W.opts || {})[b.dataset.o]));
    root.querySelectorAll('.gearmenu label[data-l]').forEach(b => b.querySelector('.sw').classList.toggle('on', !!W.lines[b.dataset.l]));
    $('.hint').textContent = 'Lines from your term: ' + [W.lines.thick ? 'thicker = more strongly tied' : '', W.lines.tone ? 'green = positive tone, red = negative' : ''].filter(Boolean).join(' · ') || '';
    if (!W.lines.thick && !W.lines.tone) $('.hint').textContent = '';
  }
  root.querySelectorAll('.gearmenu label[data-l]').forEach(b => b.addEventListener('click', () => {
    W.lines[b.dataset.l] = !W.lines[b.dataset.l]; paintOpts();
    try { localStorage.setItem('aiint-lines', JSON.stringify(W.lines)); } catch (e) {}
  }));
  $('.gear>button').addEventListener('click', ev => { ev.stopPropagation(); $('.gearmenu').classList.toggle('on'); });
  ov.addEventListener('mousedown', ev => { if (!ev.target.closest('.gear')) $('.gearmenu').classList.remove('on'); });
  root.querySelectorAll('.gearmenu label[data-o]').forEach(b => b.addEventListener('click', () => {
    W.opts = { ...(W.opts || {}), [b.dataset.o]: !(W.opts || {})[b.dataset.o] }; paintOpts();
    status.querySelector('.msg').textContent = 'Recounting the landscape …'; status.classList.add('on'); W.pending = '__opts__';
    trigger('opts', W.opts);
  }));
  root.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => { opening(b.textContent); trigger('nav', b.dataset.nav); }));

  // ---------------------------------------------------------------- open / close
  function box() { return { left: 0, top: 0, width: innerWidth, height: innerHeight }; }   // always the whole window
  function heroRect() {
    const f = document.querySelector('iframe[srcdoc*="aiint-hero"]');
    if (f) { const r = f.getBoundingClientRect(); if (r.width > 10 && r.bottom > 0) return { left: r.left, top: r.top, width: r.width, height: r.height }; }
    return { left: innerWidth * 0.3, top: 120, width: innerWidth * 0.6, height: 380 };
  }
  function setBox(r, radius) { ov.style.left = r.left + 'px'; ov.style.top = r.top + 'px'; ov.style.width = r.width + 'px'; ov.style.height = r.height + 'px'; ov.style.borderRadius = radius + 'px'; }
  function open(rect) {
    if (W.open) return;
    ov.classList.toggle('home', !!W.home);
    ov.style.zIndex = W.home ? '1000005' : '999989';
    ov.style.transition = 'none'; setBox(W.home ? box() : (rect || heroRect()), W.home ? 0 : 22); ov.offsetHeight; ov.style.transition = '';
    W.open = true; W.closing = false; ov.classList.add('on');
    requestAnimationFrame(() => { setBox(box(), 0); setTimeout(layoutBottom, 850); });
    const fp = W.focusPeak;
    const tx = fp ? fp.x : 0, tz = fp ? fp.z : 0;
    W.cam = { tx, tz, dist: 12, yaw: W.cam.yaw, pitch: 0.75 };
    W.fly = { t0: W.t, dur: 2.2, x0: tx, z0: tz, x1: tx, z1: tz, d0: 12, d1: 6.2, p0: 0.75, p1: 0.3, lift: 0 };
    W.idle = W.t;
    if (!W.raf) { W.lastT = null; W.raf = requestAnimationFrame(frame); }
    const api = host.__api;
    if (!W.focus && api && api.data && !W.pending) request(api.data.start);
    legend(); setTitle();
  }
  const op = $('.opening');
  function pageStyles(on) {     // let the page show the map through it while a sheet is open
    const set = (el, v) => { if (!el) return; if (on) el.style.setProperty('background', v, 'important'); else el.style.removeProperty('background'); };
    set(document.documentElement, '#07090b'); set(document.body, 'transparent');
    document.querySelectorAll('.stApp,[data-testid="stApp"],[data-testid="stAppViewContainer"],[data-testid="stMain"],[data-testid="stHeader"],[data-testid="stBottom"]').forEach(e => set(e, 'transparent'));
  }
  function dim() {              // faded, still, untouchable; the UI on top of it hides
    W.bg = true; W.bgFrames = 30; card.style.opacity = 0; $('.gearmenu').classList.remove('on');
    if (document.activeElement && root.activeElement) root.activeElement.blur();
    ov.classList.add('bg');
    if (!W.raf) { W.lastT = null; W.raf = requestAnimationFrame(frame); }
  }
  function opening(label) {     // the page is on its way: a small dialog with ticks, over the faded map; Cancel returns to the map
    if (!W.open) return;
    W.navAt = performance.now(); W.cancelNav = false;
    dim(); ov.style.zIndex = '1000005';
    op.querySelector('.ot').textContent = `Opening ${label}`;
    op.querySelector('.os').textContent = 'The map waits behind it, as you left it.';
    op.classList.add('on');
    clearTimeout(W.stallT);
    W.stallT = setTimeout(() => { op.querySelector('.os').textContent = 'Still working.'; }, 5000);
  }
  function cancelOpening() { W.cancelNav = true; foreground(); }
  op.querySelector('.ox').addEventListener('click', cancelOpening);
  function background(frames) { // behind a sheet (Analyze, Save, Settings)
    if (!W.open) return;
    clearTimeout(W.stallT); op.classList.remove('on'); W.navAt = 0;
    dim(); if (frames) W.bgFrames = frames;
    ov.classList.add('behind'); ov.style.zIndex = '-1'; pageStyles(true);
  }
  function foreground() {      // back in front, exactly where you left it
    clearTimeout(W.stallT); op.classList.remove('on'); W.navAt = 0;
    pageStyles(false);
    if (!W.open) { open(null); return; }
    W.bg = false; ov.classList.remove('bg', 'behind'); ov.style.zIndex = '1000005'; setBox(box(), 0);
    if (!W.raf) { W.lastT = null; W.raf = requestAnimationFrame(frame); }
  }
  function hide() {            // back to the cover page: the map steps aside and keeps its place
    clearTimeout(W.stallT); op.classList.remove('on'); W.navAt = 0; pageStyles(false);
    W.bg = false; ov.classList.remove('bg', 'behind', 'on'); W.open = false; W.closing = false;
  }
  function takeCancel() { const c = !!W.cancelNav; W.cancelNav = false; return c; }
  const isBehind = () => W.bg && ov.classList.contains('behind');
  function close(instant) {
    if (!W.open) return;
    if (W.home && !instant) return;          // Home is the landscape; leave it by the menu
    W.open = false; W.closing = !instant; card.style.opacity = 0; status.classList.remove('on');
    if (!instant) setBox(heroRect(), 22);
    ov.classList.remove('on');
    setTimeout(() => { W.closing = false; }, 850);
  }
  const reBox = () => { if (W.open) { setBox(box(), 0); layoutBottom(); } };
  window.addEventListener('resize', reBox);

  // ---------------------------------------------------------------- data from Python
  function update(d) {
    W.home = !!d.home;
    if (d.stats) $('.stats').textContent = d.stats;
    if (d.opts) { W.opts = d.opts; paintOpts(); if (W.pending === '__opts__') { W.pending = null; status.classList.remove('on'); W.cache.clear(); } }
    const gsig = d.globe ? d.globe.n_all + ':' + d.globe.words.length + ':' + (d.globe.words[0] || {}).w : null;
    if (gsig && gsig !== W.globeSig) { W.globeSig = gsig; setGlobe(d.globe); if (W.focus) setFocus(W.focus); setTitle(); }
    if (d.close !== undefined && d.close !== null) {
      if (W.closeSeq === null) W.closeSeq = d.close;
      if (d.close !== W.closeSeq) { W.closeSeq = d.close; close(); }
    }
    if (d.error) { status.querySelector('.msg').textContent = d.error; status.classList.add('on'); W.errUntil = performance.now() + 3200; setTimeout(() => { if (!W.pending) status.classList.remove('on'); }, 3200); W.pending = null; setTitle(); if (W.focus) input.value = W.focus.term; }
    if (d.focus && (!W.focus || d.focus.term !== W.focus.term || d.focus.sig !== W.focus.sig)) {
      setFocus(d.focus);
      if (W.pending && W.pending.toLowerCase() === d.focus.term.toLowerCase()) { W.pending = null; status.classList.remove('on'); }
      if (W.open && W.focusPeak) flyTo(W.focusPeak.x, W.focusPeak.z, 6, 0.3);
    }
    if (d.panel && d.panel_seq !== W.panelSeq) { W.panelSeq = d.panel_seq; renderPanel(d.panel); }
    if (W.home && d.globe && d.focus && !W.bg && !M) setTimeout(() => { if (W.open && !W.bg && W.focus) W.tourFirst(); }, 2600);
    if (M && W.home && d.globe && d.focus && !W.bg && !W.tipped) {      // on a phone, one short line in place of the tour
      W.tipped = true;
      setTimeout(() => { if (!W.open || W.bg || W.pending) return; status.classList.add('tip', 'on'); status.querySelector('.msg').textContent = 'Drag to turn · pinch to zoom · tap a word';
        setTimeout(() => { status.classList.remove('tip'); if (!W.pending) status.classList.remove('on'); }, 3800); }, 1500);
    }
    const navigating = W.navAt && performance.now() - W.navAt < 15000;   // a page is on its way: stay faded
    if (W.home && d.globe && !navigating) foreground();
    if (!d.globe && W.open && d.home) { status.querySelector('.msg').textContent = 'Loading the landscape …'; status.classList.add('on'); }
    else if (d.globe && !W.pending && !(W.errUntil && performance.now() < W.errUntil)) status.classList.remove('on');
  }
  W.spin = 0;
  // A short guided tour: each step rings one part of the screen and says what it does.
  const tourEl = $('.tour'), ringEl = $('.tour .ring'), tc = $('.tour .tc');
  const TOUR = [
    [null, 'The landscape', 'Every peak is a word people used in the interviews. Taller peaks are used by more people.'],
    ['.title', 'Your term', 'The map is centered on one term. Click it, type another, and press Enter. Use commas or OR for alternatives and AND for words that must appear together. A star stands for any ending: entrepreneur* finds entrepreneurs and entrepreneurship.'],
    ['.chips', 'The ten most tied words', 'These words appear far more often in interviews that mention your term, and they stand in a ring around it on the map. The percentage is the share of those interviews that use the word; the × is how many times as common that is compared with all other interviews. A thicker line to a word means a stronger tie; the line\u2019s color shows tone (green positive, red negative).'],
    [null, 'Click a word', 'One click on a word moves to it and lists, on the right, the interviews that use it most; any of them can be read in full. A double-click makes the word the new center.'],
    ['.modes', 'Color', 'This button toggles the map\u2019s colors between connection (warmer = more tied to your term) and sentiment (green = positive, red = negative).'],
    ['.gear', 'Options', 'Adjust how words are counted and what the lines show.'],
    ['.pad', 'Navigation', 'Drag to turn the view. Scroll or pinch to zoom. W A S D slide the map; the arrow keys, or these buttons, turn and tilt it.'],
    ['.nav', 'Go deeper', 'Explore in depth (e.g., sentiment, the words that set interviews apart, and other comparisons). Save and export results.'],
    ['.askb', 'Ask', 'Connect a language model of your choice to prompt about the interview data.'],
    ['.helpb', 'That is all', 'Open this tour again any time with the ? button.'],
  ];
  let ti = 0;
  function tourShow() {
    const [sel, h, tx] = TOUR[ti], el = sel ? $(sel) : null, r0 = ov.getBoundingClientRect();
    tc.querySelector('h4').textContent = h; tc.querySelector('p').textContent = tx;
    tc.querySelector('.tn span').textContent = `${ti + 1} of ${TOUR.length}`;
    tc.querySelector('.tback').style.visibility = ti ? 'visible' : 'hidden';
    tc.querySelector('.tnext').textContent = ti === TOUR.length - 1 ? '✓' : '›';
    let box = el ? el.getBoundingClientRect() : null;
    if (box && box.width < 2) box = null;
    if (box) { ringEl.style.display = 'block'; ringEl.style.left = (box.left - r0.left - 8) + 'px'; ringEl.style.top = (box.top - r0.top - 6) + 'px'; ringEl.style.width = (box.width + 16) + 'px'; ringEl.style.height = (box.height + 12) + 'px'; }
    else { ringEl.style.display = 'block'; ringEl.style.left = (CW / 2) + 'px'; ringEl.style.top = (CH / 2) + 'px'; ringEl.style.width = '0px'; ringEl.style.height = '0px'; }
    const cw = Math.min(360, CW * 0.86), chh = tc.offsetHeight || 170;
    let x = box ? box.left - r0.left : CW / 2 - cw / 2, y = box ? box.bottom - r0.top + 18 : CH / 2 - chh / 2;
    if (box && y + chh > CH - 12) y = box.top - r0.top - chh - 18;
    x = Math.max(58, Math.min(CW - cw - 58, x)); y = Math.max(12, Math.min(CH - chh - 12, y));
    tc.style.left = x + 'px'; tc.style.top = y + 'px';
  }
  function tourStart() { ti = 0; $('.gearmenu').classList.remove('on'); tourEl.classList.add('on'); tourShow(); requestAnimationFrame(tourShow); }
  function tourEnd() { tourEl.classList.remove('on'); try { localStorage.setItem('aiint-tour', String(Date.now())); } catch (e) {} }
  function tourNext() { if (ti >= TOUR.length - 1) tourEnd(); else { ti++; tourShow(); } }
  function tourBack() { if (ti) { ti--; tourShow(); } }
  tc.querySelector('.tnext').addEventListener('click', ev => { ev.stopPropagation(); tourNext(); });
  tc.querySelector('.tback').addEventListener('click', ev => { ev.stopPropagation(); tourBack(); });
  tc.querySelector('.tskip').addEventListener('click', ev => { ev.stopPropagation(); tourEnd(); });
  tc.addEventListener('click', tourNext);                  // a click anywhere on the card moves on
  $('.helpb').addEventListener('click', tourStart);
  W.tourFirst = () => {         // shown by default, unless it was seen in the last two weeks
    let last = 0; try { last = +localStorage.getItem('aiint-tour') || 0; } catch (e) { last = Date.now(); }
    if (Date.now() - last > 14 * 864e5 && !tourEl.classList.contains('on')) tourStart();
  };
  legend(); paintOpts();
  return { cam: () => W.cam, labels: () => W.labels,      // for the tests
    update, open, close, background, foreground, takeCancel, isBehind, hide };
}
