// Minimal CDP client: collects console errors, page exceptions, failed requests.
const url = process.argv[2] || 'http://127.0.0.1:8910/index.html';
const WAIT_MS = Number(process.argv[3] || 9000);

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

const wsUrl = await getWsUrl();
const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise(res => {
    const msgId = ++id;
    pending.set(msgId, res);
    ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
  });

const consoleErrors = [];
const exceptions = [];
const failed = [];
const requests = new Map();

await new Promise(r => (ws.onopen = r));

ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
  const s = m.sessionId;
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    consoleErrors.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description ?? a.type).join(' '));
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    exceptions.push((d.exception?.description || d.text) + ' @line ' + d.lineNumber);
  }
  if (m.method === 'Network.requestWillBeSent') requests.set(m.params.requestId, m.params.request.url);
  if (m.method === 'Network.loadingFailed') {
    failed.push({ url: requests.get(m.params.requestId) || '?', reason: m.params.errorText });
  }
  if (m.method === 'Network.responseReceived') {
    const st = m.params.response.status;
    if (st >= 400) failed.push({ url: m.params.response.url, reason: 'HTTP ' + st });
  }
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Network.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await send('Page.navigate', { url }, sessionId);
await new Promise(r => setTimeout(r, WAIT_MS));

// Probe runtime state of key interactive pieces
const probe = `(() => {
  const q = s => document.querySelector(s);
  const hv = q('#heroVideo'), pv = q('#processVideo');
  const imgs = [...document.images];
  return JSON.stringify({
    heroSrc: hv && hv.currentSrc,
    heroReady: hv && hv.readyState,
    heroPlaying: hv ? !hv.paused : null,
    procSrc: pv && pv.currentSrc,
    procReady: pv && pv.readyState,
    imgTotal: imgs.length,
    imgBroken: imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')),
    revealed: document.querySelectorAll('.rv.in').length,
    rvTotal: document.querySelectorAll('.rv').length,
    galFigs: document.querySelectorAll('.gal figure').length,
    statText: [...document.querySelectorAll('.stats b')].map(b => b.textContent),
    scrollH: document.documentElement.scrollHeight,
    fonts: document.fonts ? document.fonts.status : 'n/a'
  });
})()`;
const res = await send('Runtime.evaluate', { expression: probe, returnByValue: true }, sessionId);

console.log('=== RUNTIME STATE ===');
console.log(JSON.stringify(JSON.parse(res.result.value), null, 2));
console.log('=== CONSOLE (error/warning) ===');
console.log(consoleErrors.length ? consoleErrors.join('\n') : 'none');
console.log('=== EXCEPTIONS ===');
console.log(exceptions.length ? exceptions.join('\n') : 'none');
console.log('=== FAILED REQUESTS ===');
console.log(failed.length ? failed.map(f => f.reason + '  ' + f.url).join('\n') : 'none');
ws.close();
process.exit(0);
