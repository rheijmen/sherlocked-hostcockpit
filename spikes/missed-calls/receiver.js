// Throwaway spike: minimal receiver that logs the SHAPE of a Voys call notification.
// It masks every digit and every name-like value before logging, so a real payload
// never lands in a log in readable form. Keeps nothing on disk.
// Run: PORT=8787 node spikes/missed-calls/receiver.js
// Test: curl -s -XPOST localhost:8787/voys -H 'content-type: application/json' -d @spikes/missed-calls/sample-payload.json
const http = require('http');
const { classify } = require('./missed');

function mask(v, key = '') {
  if (v === null || typeof v !== 'object') {
    if (typeof v !== 'string') return v;
    if (/name/i.test(key) && v) return `<str len=${v.length}>`;
    return v.replace(/\d/g, '9');
  }
  if (Array.isArray(v)) return v.map((x) => mask(x, key));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x, k)]));
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
  req.on('end', () => {
    let parsed = null;
    const ct = req.headers['content-type'] || '';
    try {
      parsed = ct.includes('json') ? JSON.parse(body)
        : Object.fromEntries(new URLSearchParams(body));
    } catch { parsed = { _unparsed_length: body.length }; }
    const h = { ...req.headers };
    for (const k of ['authorization', 'cookie', 'x-api-key']) if (h[k]) h[k] = '<redacted>';
    console.log(JSON.stringify({
      at: new Date().toISOString(), method: req.method, path: req.url,
      headers: h, body: mask(parsed), verdict: classify(parsed),
    }, null, 2));
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok');
  });
}).listen(process.env.PORT || 8787, () => console.log('listening', process.env.PORT || 8787));
