import http from 'http';
import { WebSocketServer } from 'ws';
const server = http.createServer((q, s) => s.end('echo'));
const wss = new WebSocketServer({ server });
wss.on('connection', ws => ws.on('message', d => ws.send(String(d))));
export default server;
