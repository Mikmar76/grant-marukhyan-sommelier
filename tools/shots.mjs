// Capture screenshots via CDP with proper device emulation.
const url = process.argv[2] || 'http://127.0.0.1:8910/index.html';
const outDir = process.argv[3];
const fs = await import('node:fs');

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
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);

const shot = async (name, w, h, full) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 }, sessionId);
  await new Promise(r => setTimeout(r, 1200));
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full }, sessionId);
  fs.writeFileSync(`${outDir}\\${name}.png`, Buffer.from(r.data, 'base64'));
  console.log(name, w + 'x' + h, full ? '(full page)' : '(viewport)');
};

await send('Page.navigate', { url }, sessionId);
await new Promise(r => setTimeout(r, 6000));

await shot('cdp-390', 390, 844, false);
await shot('cdp-360', 360, 760, false);
await shot('cdp-768', 768, 900, false);

// open the burger menu and capture it
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, sessionId);
await new Promise(r => setTimeout(r, 700));
await send('Runtime.evaluate', { expression: `document.getElementById('burger').click()` }, sessionId);
await new Promise(r => setTimeout(r, 900));
let r = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
fs.writeFileSync(`${outDir}\\cdp-menu.png`, Buffer.from(r.data, 'base64'));
console.log('cdp-menu 390x844 (burger open)');
await send('Runtime.evaluate', { expression: `document.getElementById('burger').click()` }, sessionId);

// open lightbox on desktop
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
await new Promise(r => setTimeout(r, 700));
await send('Runtime.evaluate', { expression: `document.querySelectorAll('.gal figure')[3].click()` }, sessionId);
await new Promise(r => setTimeout(r, 1400));
r = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
fs.writeFileSync(`${outDir}\\cdp-lightbox.png`, Buffer.from(r.data, 'base64'));
console.log('cdp-lightbox 1440x900');

ws.close(); process.exit(0);
