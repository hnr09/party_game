// 정적 파일 서버 + WebSocket 방 관리 서버.
// 실행: npm install && npm start  →  http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { EVENTS, EVENT_BY_ID, MAX_PLAYERS, PLAYER_COLORS } from './shared/events.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const STATIC = [
  ['/vendor/three/', path.join(ROOT, 'node_modules/three/build')],
  ['/vendor/three-addons/', path.join(ROOT, 'node_modules/three/examples/jsm')],
  ['/shared/', path.join(ROOT, 'shared')],
  ['/', path.join(ROOT, 'public')],
];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  for (const [prefix, dir] of STATIC) {
    if (!url.startsWith(prefix)) continue;
    const file = path.normalize(path.join(dir, url.slice(prefix.length)));
    if (!file.startsWith(dir)) break;
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

const wss = new WebSocketServer({ server });
const rooms = new Map();
let nextId = 1;

const INTRO_MS = 6000;
const RESULT_MS = 6000;

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcast(room, msg, except) {
  const s = JSON.stringify(msg);
  for (const p of room.players.values()) if (p.ws !== except && p.ws.readyState === 1) p.ws.send(s);
}

function lobbyState(room) {
  return {
    t: 'lobby', host: room.host, state: room.state, roundIdx: room.roundIdx, totalRounds: room.queue.length,
    players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })),
  };
}

function getRoom(code) {
  if (!rooms.has(code)) {
    rooms.set(code, { code, players: new Map(), host: null, state: 'lobby', queue: [], roundIdx: -1, round: null, timers: [] });
  }
  return rooms.get(code);
}

function clearTimers(room) { room.timers.forEach(clearTimeout); room.timers = []; }
function later(room, ms, fn) { room.timers.push(setTimeout(fn, ms)); }

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

function startMatch(room, rounds, picked) {
  let pool = picked && picked.length ? picked.filter((id) => EVENT_BY_ID[id]) : EVENTS.map((e) => e.id);
  pool = shuffle([...pool]);
  // 저격 종목은 매치에 꼭 넣는다(요청 사항).
  if (!picked && !pool.slice(0, rounds).includes('sniper')) {
    pool = pool.filter((id) => id !== 'sniper');
    pool.splice(Math.floor(Math.random() * Math.min(rounds, pool.length)), 0, 'sniper');
  }
  room.queue = pool.slice(0, Math.max(1, Math.min(rounds, pool.length)));
  room.roundIdx = -1;
  for (const p of room.players.values()) p.score = 0;
  nextRound(room);
}

function nextRound(room) {
  clearTimers(room);
  room.roundIdx++;
  if (room.roundIdx >= room.queue.length) return finishMatch(room);
  const meta = EVENT_BY_ID[room.queue[room.roundIdx]];
  const ids = shuffle([...room.players.keys()]);
  const roles = {};
  if (meta.role) {
    const need = meta.role === 'sniper' ? 2 : 3;
    roles[meta.role] = ids.length >= need ? ids[0] : 'BOT';
  }
  const startAt = Date.now() + INTRO_MS;
  const seed = Math.floor(Math.random() * 2 ** 31);
  const status = {};
  for (const id of ids) status[id] = Object.values(roles).includes(id) ? 'special' : 'alive';
  room.state = 'playing';
  room.round = { meta, seed, startAt, roles, status, kills: {}, ended: false, order: ids };
  broadcast(room, {
    t: 'round', idx: room.roundIdx, total: room.queue.length, eventId: meta.id,
    seed, startAt, duration: meta.duration, roles, order: ids,
  });
  broadcast(room, lobbyState(room));
  later(room, INTRO_MS + meta.duration * 1000 + 300, () => endRound(room));
}

function checkEnd(room) {
  const r = room.round;
  if (!r || r.ended) return;
  const anyAlive = Object.values(r.status).some((s) => s === 'alive');
  if (!anyAlive) later(room, 1200, () => endRound(room));
}

function endRound(room) {
  const r = room.round;
  if (!r || r.ended) return;
  r.ended = true;
  clearTimers(room);
  const results = [];
  for (const [id, st] of Object.entries(r.status)) {
    const p = room.players.get(Number(id));
    if (!p) continue;
    let ok = false; let gain = 0;
    if (st === 'special') { gain = r.kills[id] || 0; ok = gain > 0; }
    else if (st === 'done' || (st === 'alive' && r.meta.mode === 'survive')) { ok = true; gain = 1; }
    p.score += gain;
    results.push({ id: p.id, name: p.name, ok, gain, special: st === 'special' });
  }
  room.state = 'result';
  broadcast(room, { t: 'roundEnd', eventId: r.meta.id, results });
  broadcast(room, lobbyState(room));
  later(room, RESULT_MS, () => nextRound(room));
}

function finishMatch(room) {
  clearTimers(room);
  room.state = 'lobby';
  room.round = null;
  const ranking = [...room.players.values()].sort((a, b) => b.score - a.score)
    .map((p) => ({ id: p.id, name: p.name, score: p.score, color: p.color }));
  broadcast(room, { t: 'final', ranking });
  broadcast(room, lobbyState(room));
}

wss.on('connection', (ws) => {
  let me = null; let room = null;

  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'ping') return send(ws, { t: 'pong', c: msg.c, s: Date.now() });

    if (msg.t === 'join' && !me) {
      const code = String(msg.room || 'MAIN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'MAIN';
      room = getRoom(code);
      if (room.players.size >= MAX_PLAYERS) { send(ws, { t: 'error', msg: '방이 가득 찼습니다 (최대 8명).' }); room = null; return; }
      const used = new Set([...room.players.values()].map((p) => p.color));
      const color = PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[0];
      me = { id: nextId++, ws, name: String(msg.name || '무명').slice(0, 14), color, score: 0 };
      room.players.set(me.id, me);
      if (!room.host) room.host = me.id;
      send(ws, { t: 'welcome', id: me.id, room: code, serverTime: Date.now() });
      broadcast(room, lobbyState(room));
      // 진행 중인 라운드에 늦게 들어오면 관전자로 참가
      if (room.state === 'playing' && room.round && !room.round.ended) {
        const r = room.round;
        send(ws, { t: 'round', idx: room.roundIdx, total: room.queue.length, eventId: r.meta.id, seed: r.seed,
          startAt: r.startAt, duration: r.meta.duration, roles: r.roles, order: r.order, spectate: true });
      }
      return;
    }
    if (!me || !room) return;

    switch (msg.t) {
      case 's': // 위치/상태 동기화
        broadcast(room, { t: 's', id: me.id, p: msg.p, y: msg.y, a: msg.a }, ws);
        break;
      case 'ev': // 종목별 이벤트 중계 (서버 시각을 붙여서)
        broadcast(room, { t: 'ev', id: me.id, d: msg.d, st: Date.now() });
        break;
      case 'chat':
        broadcast(room, { t: 'chat', id: me.id, name: me.name, text: String(msg.text || '').slice(0, 120) });
        break;
      case 'start':
        if (room.host === me.id && room.state === 'lobby') {
          startMatch(room, Number(msg.rounds) || 8, Array.isArray(msg.events) ? msg.events : null);
        }
        break;
      case 'dead': {
        const r = room.round;
        if (r && !r.ended && r.status[me.id] === 'alive') {
          r.status[me.id] = 'dead';
          const killer = msg.killer;
          if (killer && r.status[killer] === 'special') r.kills[killer] = (r.kills[killer] || 0) + 1;
          broadcast(room, { t: 'dead', id: me.id, cause: String(msg.cause || ''), killer, g: String(msg.g || '').slice(0, 10), dir: Array.isArray(msg.dir) ? msg.dir.slice(0, 3).map(Number) : null });
          checkEnd(room);
        }
        break;
      }
      case 'finish': {
        const r = room.round;
        if (r && !r.ended && r.status[me.id] === 'alive' && r.meta.mode === 'reach') {
          r.status[me.id] = 'done';
          broadcast(room, { t: 'finish', id: me.id });
          checkEnd(room);
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!me || !room) return;
    room.players.delete(me.id);
    broadcast(room, { t: 'leave', id: me.id });
    if (room.round && room.round.status[me.id]) { delete room.round.status[me.id]; checkEnd(room); }
    if (room.host === me.id) room.host = room.players.size ? room.players.keys().next().value : null;
    if (!room.players.size) { clearTimers(room); rooms.delete(room.code); return; }
    broadcast(room, lobbyState(room));
  });
});

server.listen(PORT, () => console.log(`party_game server: http://localhost:${PORT}`));
