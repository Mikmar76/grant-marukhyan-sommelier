// Detect elements whose content extends past the viewport at narrow widths.
const url = process.argv[2] || 'http://127.0.0.1:8910/index.html';

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch('http://127.0.0.1:9222/json/version'); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('devtools not reachable');
}
const ws = new WebSocket(await getWsUrl());
let id = 0; const pending = new Map();
const send = (m, p = {}, s) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p, sessionId: s })); });
await new Promise(r => (ws.onopen = r));
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } };

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await send('Page.navigate', { url }, sessionId);
await new Promise(r => setTimeout(r, 4500));

const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) return JSON.stringify({ err: r.exceptionDetails.exception?.description });
  return r.result.value;
};

for (const w of [360, 390, 430, 600, 760]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: true }, sessionId);
  await new Promise(r => setTimeout(r, 800));
  // scroll through so lazy content lays out
  await ev(`(async()=>{const h=document.documentElement.scrollHeight;for(let y=0;y<h;y+=600){window.scrollTo(0,y);await new Promise(r=>setTimeout(r,60));}window.scrollTo(0,0);await new Promise(r=>setTimeout(r,400));return 1})()`);
  const out = await ev(`(()=>{
    const vw = document.documentElement.clientWidth;
    const bad = [];
    document.querySelectorAll('body *').forEach(el=>{
      const cs = getComputedStyle(el);
      if(cs.display==='none'||cs.visibility==='hidden'||cs.position==='fixed') return;
      const r = el.getBoundingClientRect();
      if(r.width===0&&r.height===0) return;
      // element box past right edge
      if(r.right > vw + 1.5){
        bad.push({t:'box', tag:el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.split(' ').filter(Boolean).slice(0,2).join('.'):''), right:Math.round(r.right)});
      } else if(el.scrollWidth > el.clientWidth + 2 && cs.overflowX!=='auto' && cs.overflowX!=='scroll' && cs.overflowX!=='hidden'){
        bad.push({t:'text', tag:el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.split(' ').filter(Boolean).slice(0,2).join('.'):''), sw:el.scrollWidth, cw:el.clientWidth});
      }
    });
    const seen = new Set(); const uniq = [];
    for(const b of bad){ const k=b.t+b.tag; if(!seen.has(k)){seen.add(k); uniq.push(b);} }
    return JSON.stringify({vw, count:uniq.length, items:uniq.slice(0,14)});
  })()`);
  const o = JSON.parse(out);
  console.log('--- width ' + w + ' --- overflowing: ' + o.count);
  o.items.forEach(i => console.log('   ' + (i.t === 'box' ? 'box  right=' + i.right : 'text sw=' + i.sw + ' cw=' + i.cw) + '  ' + i.tag));
}
ws.close(); process.exit(0);
