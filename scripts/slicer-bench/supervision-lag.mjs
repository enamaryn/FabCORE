// Serveur HTTP témoin interrogé toutes les 100 ms pendant un tranchage (étude MVP-13b.1).
import http from 'node:http';
// Stand-in for the FabCore server: a small HTTP server doing a little work per request,
// polled every 100 ms, plus event-loop lag sampling.
const server = http.createServer((req, res) => { let s = 0; for (let i = 0; i < 2e5; i++) s += i; res.end(JSON.stringify({ ok: true, s })); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port, dur = Number(process.argv[2] || 15) * 1000;
const lat = [], lag = []; const t0 = Date.now();
let last = performance.now(); const iv = setInterval(() => { const n = performance.now(); lag.push(n - last - 50); last = n; }, 50);
while (Date.now() - t0 < dur) {
  const a = performance.now();
  await new Promise(r => http.get({ port, host: '127.0.0.1', path: '/api/health', agent: false }, res => { res.resume(); res.on('end', r); }));
  lat.push(performance.now() - a);
  await new Promise(r => setTimeout(r, 100));
}
clearInterval(iv); server.close();
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1); };
console.log(JSON.stringify({ label: process.argv[3], requests: lat.length, lat_p50_ms: q(lat, .5), lat_p95_ms: q(lat, .95), lat_max_ms: q(lat, 1), lag_p95_ms: q(lag, .95), lag_max_ms: q(lag, 1) }));
