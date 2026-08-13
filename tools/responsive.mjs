// Responsive audit: horizontal overflow + nav layout across widths.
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
  if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description };
  return r.result.value;
};

const widths = [360, 390, 480, 600, 700, 761, 800, 900, 1024, 1280, 1440, 1920];
console.log('width | overflow | navFits | menuMode | cardCols | bottleCols | galCols');
for (const w of widths) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 800 }, sessionId);
  await new Promise(r => setTimeout(r, 700));
  const out = await ev(`(()=>{
    const de=document.documentElement;
    const over = de.scrollWidth > de.clientWidth + 1 ? (de.scrollWidth+'>'+de.clientWidth) : 'ok';
    const nav=document.getElementById('nav'), brand=nav.querySelector('.brand'),
      menu=document.getElementById('menu'), cta=nav.querySelector(':scope > .btn'), burger=document.getElementById('burger');
    const burgerOn = getComputedStyle(burger).display !== 'none';
    let navFits='ok';
    const ctaShown = getComputedStyle(cta).display !== 'none';
    if(!burgerOn && ctaShown){
      const b=brand.getBoundingClientRect(), m=menu.getBoundingClientRect(), c=cta.getBoundingClientRect();
      if(m.left < b.right+4) navFits='menu overlaps brand';
      else if(c.left < m.right+4) navFits='cta overlaps menu';
      else if(c.right > de.clientWidth+1) navFits='cta clipped';
    }
    const cols = el => el ? getComputedStyle(el).gridTemplateColumns.split(' ').length : 0;
    const galCols = getComputedStyle(document.querySelector('.gal')).columnCount;
    return JSON.stringify({over,navFits,mode:(burgerOn?'burger':'inline')+(ctaShown?'+cta':''),
      cardCols:cols(document.querySelector('.cards')),
      bottleCols:cols(document.querySelector('.bottles')),
      galCols});
  })()`);
  const o = JSON.parse(out);
  console.log([String(w).padStart(5), o.over.padEnd(12), o.navFits.padEnd(20), o.mode.padEnd(7), o.cardCols, o.bottleCols, o.galCols].join(' | '));
}

// Confirm bottom-of-page reveals settle after images finish loading
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
await ev(`(async()=>{for(let i=0;i<3;i++){window.scrollTo(0,document.documentElement.scrollHeight);await new Promise(r=>setTimeout(r,900));}return 1})()`);
const tail = await ev(`JSON.stringify({
  revealed: document.querySelectorAll('.rv.in').length,
  rvTotal: document.querySelectorAll('.rv').length,
  notRevealed: [...document.querySelectorAll('.rv:not(.in)')].map(e=>e.className),
  progress: document.getElementById('progress').style.width,
  activeNav: [...document.querySelectorAll('.menu a[aria-current]')].map(a=>a.getAttribute('href'))
})`);
console.log('=== BOTTOM STATE ===');
console.log(JSON.stringify(JSON.parse(tail), null, 2));
ws.close(); process.exit(0);
