// 직접 서버를 띄울 때: 정적 파일 + WebSocket 방 서버.
// 실행: npm install && npm start  →  http://localhost:3000
// (GitHub Pages처럼 서버가 없는 곳에서는 브라우저끼리 P2P로 접속한다 — js/net.js 참고)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './shared/room.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// 공개하는 파일만 허용 (server.js, node_modules 등은 제외)
const PUBLIC = ['/index.html', '/style.css', '/js/', '/models/', '/vendor/', '/shared/'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  if (url === '/net-mode') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }); res.end('ws'); return; }
  if (!PUBLIC.some((p) => url === p || (p.endsWith('/') && url.startsWith(p)))) { res.writeHead(404); res.end('not found'); return; }
  const file = path.normalize(path.join(ROOT, url));
  if (!file.startsWith(ROOT)) { res.writeHead(404); res.end('not found'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const rooms = new Map();

wss.on('connection', (ws) => {
  const conn = { send: (m) => ws.send(JSON.stringify(m)), isOpen: () => ws.readyState === 1 };
  let me = null; let room = null;
  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'ping') return conn.send({ t: 'pong', c: msg.c, s: Date.now() });
    if (msg.t === 'join' && !me) {
      const code = String(msg.room || 'MAIN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'MAIN';
      if (!rooms.has(code)) rooms.set(code, new Room(code, () => rooms.delete(code)));
      room = rooms.get(code);
      me = room.join(conn, msg);
      if (!me) room = null;
      return;
    }
    if (me && room) room.message(me, msg);
  });
  ws.on('close', () => { if (me && room) room.disconnect(me); });
});

server.listen(PORT, () => console.log(`party_game server: http://localhost:${PORT}`));
