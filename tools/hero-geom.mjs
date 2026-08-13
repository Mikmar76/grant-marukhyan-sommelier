// Inspect computed geometry of hero children at a narrow width.
const url = process.argv[2] || 'http://127.0.0.1:8910/index.html';
const W = Number(process.argv[3] || 390);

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
await send('Emulation.setDeviceMetricsOverride', { width: W, height: 844, deviceScaleFactor: 1, mobile: true }, sessionId);
await send('Page.navigate', { url }, sessionId);
await new Promise(r => setTimeout(r, 5000));

const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) return JSON.stringify({ err: r.exceptionDetails.exception?.description });
  return r.result.value;
};

const out = await ev(`(()=>{
  const vw = document.documentElement.clientWidth;
  const pick = sel => {
    const el = document.querySelector(sel);
    if(!el) return {sel, missing:true};
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return {sel, left:Math.round(r.left), right:Math.round(r.right), w:Math.round(r.width),
      sw:el.scrollWidth, cw:el.clientWidth,
      flexDir:cs.flexDirection, flexWrap:cs.flexWrap, maxW:cs.maxWidth, overflowX:cs.overflowX};
  };
  const sels = ['.hero','.hero-inner','.hero-inner > .eyebrow','.hero h1','.hero-foot','.hero-foot p','.hero-cta','.hero-cta .btn','#burger','.nav'];
  const btns = [...document.querySelectorAll('.hero-cta .btn')].map(b=>{
    const r=b.getBoundingClientRect(); return {txt:b.textContent.trim().slice(0,18), left:Math.round(r.left), right:Math.round(r.right), w:Math.round(r.width)};
  });
  const burger = document.getElementById('burger');
  const bcs = getComputedStyle(burger);
  return JSON.stringify({vw, padVar:getComputedStyle(document.documentElement).getPropertyValue('--pad').trim(),
    matched760: matchMedia('(max-width:760px)').matches,
    matched420: matchMedia('(max-width:420px)').matches,
    burgerDisplay:bcs.display, burgerRight:Math.round(burger.getBoundingClientRect().right),
    items:sels.map(pick), btns}, null, 1);
})()`);
console.log(out);
ws.close(); process.exit(0);
