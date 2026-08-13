// Interaction test: scroll reveals, counters, lightbox, form, mobile menu.
const url = process.argv[2] || 'http://127.0.0.1:8910/index.html';

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9222/json/version');
      const j = await r.json();
      if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl;
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('devtools endpoint not reachable');
}

const ws = new WebSocket(await getWsUrl());
let id = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise(res => { const m = ++id; pending.set(m, res); ws.send(JSON.stringify({ id: m, method, params, sessionId })); });

const errs = [];
await new Promise(r => (ws.onopen = r));
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push('console: ' + m.params.args.map(a => a.value).join(' '));
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await send('Page.navigate', { url }, sessionId);
await new Promise(r => setTimeout(r, 5000));

const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
};

const sleep = ms => `new Promise(r=>setTimeout(r,${ms}))`;

// 1. Scroll through the page in steps so IntersectionObserver fires
await ev(`(async()=>{const h=document.documentElement.scrollHeight;for(let y=0;y<h;y+=500){window.scrollTo(0,y);await ${sleep(90)};}window.scrollTo(0,document.documentElement.scrollHeight);await ${sleep(1200)};return 1})()`);

const afterScroll = await ev(`JSON.stringify({
  revealed: document.querySelectorAll('.rv.in').length,
  rvTotal: document.querySelectorAll('.rv').length,
  stats: [...document.querySelectorAll('.stats b')].map(b=>b.textContent),
  navScrolled: document.getElementById('nav').classList.contains('scrolled'),
  toTopShown: document.getElementById('toTop').classList.contains('show'),
  progressWidth: document.getElementById('progress').style.width,
  activeNav: [...document.querySelectorAll('.menu a[aria-current]')].map(a=>a.getAttribute('href'))
})`);
console.log('=== AFTER SCROLL ===');
console.log(JSON.stringify(JSON.parse(afterScroll), null, 2));

// 2. Lightbox open / next / keyboard close
const lb = await ev(`(async()=>{
  document.querySelectorAll('.gal figure')[0].click();
  await ${sleep(350)};
  const open1=document.getElementById('lightbox').classList.contains('open');
  const src1=document.getElementById('lbImg').getAttribute('src');
  const cap1=document.getElementById('lbCap').textContent;
  document.getElementById('lbNext').click();
  await ${sleep(300)};
  const src2=document.getElementById('lbImg').getAttribute('src');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
  await ${sleep(300)};
  const open2=document.getElementById('lightbox').classList.contains('open');
  const locked=document.body.classList.contains('is-locked');
  return JSON.stringify({open1,src1,cap1,src2,advanced:src1!==src2,closedByEsc:!open2,bodyUnlocked:!locked});
})()`);
console.log('=== LIGHTBOX ===');
console.log(JSON.stringify(JSON.parse(lb), null, 2));

// 3. Form validation + submit feedback
const form = await ev(`(async()=>{
  const f=document.getElementById('contactForm');
  const invalidBefore=!f.checkValidity();
  document.getElementById('name').value='Тест';
  document.getElementById('email').value='test@example.com';
  document.getElementById('service').value='tasting';
  const validAfter=f.checkValidity();
  f.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
  await ${sleep(300)};
  return JSON.stringify({blocksEmpty:invalidBefore,validWhenFilled:validAfter,msg:document.getElementById('formMsg').textContent,nameCleared:document.getElementById('name').value===''});
})()`);
console.log('=== FORM ===');
console.log(JSON.stringify(JSON.parse(form), null, 2));

// 4. Mobile menu toggle at narrow width
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sessionId);
await new Promise(r => setTimeout(r, 800));
const mob = await ev(`(async()=>{
  const b=document.getElementById('burger'),m=document.getElementById('menu');
  const visible=getComputedStyle(b).display!=='none';
  b.click(); await ${sleep(500)};
  const opened=m.classList.contains('open'), locked=document.body.classList.contains('is-locked');
  const expanded=b.getAttribute('aria-expanded');
  m.querySelector('a').click(); await ${sleep(500)};
  const closed=!m.classList.contains('open');
  return JSON.stringify({burgerVisible:visible,opened,locked,expanded,closedOnLinkClick:closed,
    heroFits: document.querySelector('.hero').getBoundingClientRect().width<=390,
    hOverflow: document.documentElement.scrollWidth>391 ? document.documentElement.scrollWidth : 'none'});
})()`);
console.log('=== MOBILE ===');
console.log(JSON.stringify(JSON.parse(mob), null, 2));

console.log('=== ERRORS ===');
console.log(errs.length ? errs.join('\n') : 'none');
ws.close();
process.exit(0);
