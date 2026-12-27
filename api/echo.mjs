import http from 'http';
import { WebSocketServer } from 'ws';
import store from '../lib-store.js';
const note = x => store.db().rpush('tb:diag', new Date().toISOString().slice(11, 23) + ' ' + x).catch(() => {});
const server = http.createServer(async (q, s) => {
  if (q.url.includes('log')) { const l = await store.db().lrange('tb:diag', -30, -1); await store.db().expire('tb:diag', 3600); return s.end(JSON.stringify({ node: process.version, l }, null, 1)); }
  if (q.url.includes('sse')) { s.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' }); let n = 0; const t = setInterval(() => { s.write('data: ' + (++n) + '\n\n'); if (n === 6) { clearInterval(t); s.end(); } }, 500); return; }
  await note('http ' + q.method + ' upgrade=' + q.headers.upgrade + ' conn=' + q.headers.connection + ' ' + q.url); s.end('echo');
});
server.on('upgrade', q => note('upgrade ' + q.url + ' ' + JSON.stringify(Object.keys(q.headers).filter(k => /sec-web|upgr|conn/.test(k)))));
const wss = new WebSocketServer({ server });
wss.on('connection', ws => { note('connected'); ws.on('close', (c) => note('closed ' + c)); ws.on('message', d => ws.send(String(d))); });
wss.on('wsClientError', e => note('clienterror ' + e.message));
export default server;
