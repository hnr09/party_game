// 접속 계층
// - js/config.js의 SERVER_URL(또는 ?server=wss://...)이 있으면 그 서버로 WebSocket 접속
// - Node 서버(server.js)에서 열었으면 WebSocket으로 접속
// - GitHub Pages처럼 서버가 없으면 PeerJS(WebRTC) P2P: 방에 처음 들어온 사람의 브라우저가 방장 겸 서버가 된다
import { Room } from '../shared/room.js';
import { SERVER_URL } from './config.js';

const PEER_PREFIX = 'pgzone-hnr09-';
// ?peerhost=호스트&peerport=포트 로 자체 시그널링 서버(PeerServer)를 쓸 수 있다
const qs = new URLSearchParams(location.search);
const PEER_OPTS = qs.get('peerhost')
  ? { host: qs.get('peerhost'), port: Number(qs.get('peerport') || 9000), path: qs.get('peerpath') || '/', secure: location.protocol === 'https:', debug: 0 }
  : { debug: 0 };

async function detectMode() {
  if (qs.get('p2p')) return 'p2p';
  if (qs.get('server')) return 'remote';
  // 이 페이지를 준 곳이 우리 Node 서버면 그대로 사용
  if (!location.hostname.endsWith('github.io')) {
    try {
      const r = await fetch('net-mode', { cache: 'no-store' });
      if (r.ok && (await r.text()).trim() === 'ws') return 'ws';
    } catch { /* 서버 없음 */ }
  }
  return SERVER_URL ? 'remote' : 'p2p';
}

// 무료 서버(Render 등)는 잠들어 있다가 첫 요청에 깨어난다 → HTTP로 먼저 깨운다
async function wake(wsUrl, onStatus) {
  const httpUrl = wsUrl.replace(/^ws/, 'http').replace(/\/$/, '') + '/net-mode';
  const t0 = Date.now();
  while (Date.now() - t0 < 75000) {
    onStatus(`서버 깨우는 중… ${Math.round((Date.now() - t0) / 1000)}초`);
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(httpUrl, { cache: 'no-store', signal: ctl.signal }); clearTimeout(tm);
      if (r.ok) return true;
    } catch { /* 아직 자는 중 */ }
    await new Promise((res) => setTimeout(res, 2000));
  }
  return false;
}

export async function openConnection({ name, room, onMessage, onClose, onStatus = () => {} }) {
  const mode = await detectMode();
  if (mode === 'remote') {
    const url = qs.get('server') || SERVER_URL;
    if (await wake(url, onStatus)) {
      try { return await openWs({ name, room, onMessage, onClose, onStatus, url }); } catch { /* 아래 P2P로 */ }
    }
    onStatus('서버에 연결하지 못해 P2P로 접속합니다…');
  }
  return mode === 'ws' ? openWs({ name, room, onMessage, onClose, onStatus }) : openP2P({ name, room, onMessage, onClose, onStatus });
}

// WebSocket 접속: 끊기면 자동으로 다시 붙고, 토큰으로 같은 자리에 복귀한다
function openWs({ name, room, onMessage, onClose, onStatus = () => {}, url }) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const target = url || `${proto}://${location.host}`;
  const key = `pg_tok_${room}`;
  let token = null; try { token = sessionStorage.getItem(key); } catch { /* */ }
  let ws = null; let tries = 0; let everOpened = false;
  const api = { mode: 'ws', send: (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); } };
  return new Promise((resolve, reject) => {
    const connect = () => {
      ws = new WebSocket(target);
      ws.onopen = () => {
        tries = 0;
        api.send({ t: 'join', name, room, token });
        if (!everOpened) { everOpened = true; resolve(api); } else onStatus('재연결됨');
      };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'welcome' && m.token) { token = m.token; try { sessionStorage.setItem(key, token); } catch { /* */ } }
        onMessage(m);
      };
      ws.onerror = () => { if (!everOpened) reject(new Error('게임 서버에 연결하지 못했습니다')); };
      ws.onclose = () => {
        if (!everOpened) return;
        tries++;
        if (tries > 25) { onClose('서버 연결이 끊어졌습니다 — 새로고침해 주세요'); return; }
        onClose(`연결이 끊겨 다시 연결하는 중… (${tries})`, true);
        setTimeout(connect, Math.min(4000, 600 * tries));
      };
    };
    connect();
  });
}

function openP2P({ name, room, onMessage, onClose, onStatus }) {
  const Peer = window.Peer;
  if (!Peer) return Promise.reject(new Error('PeerJS를 불러오지 못했습니다'));
  const hostId = PEER_PREFIX + room;

  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (api) => { if (!settled) { settled = true; resolve(api); } };

    // 1) 손님으로 먼저 접속해 본다
    const tryGuest = () => {
      onStatus('방을 찾는 중…');
      const peer = new Peer(PEER_OPTS);
      let gaveUp = false;
      peer.on('open', () => {
        const conn = peer.connect(hostId, { reliable: true, serialization: 'json' });
        const timer = setTimeout(() => { if (!conn.open) { gaveUp = true; peer.destroy(); becomeHost(); } }, 6000);
        conn.on('open', () => {
          clearTimeout(timer);
          const api = { mode: 'p2p-guest', send: (m) => { if (conn.open) conn.send(m); } };
          api.send({ t: 'join', name, room });
          done(api);
        });
        conn.on('data', (m) => onMessage(m));
        conn.on('close', () => onClose('방장의 연결이 끊어졌습니다 (방장이 나가면 방이 사라집니다)'));
      });
      peer.on('error', (err) => {
        if (gaveUp) return;
        if (err.type === 'peer-unavailable') { gaveUp = true; peer.destroy(); becomeHost(); }
        else if (!settled) { reject(new Error(`접속 실패: ${err.type}`)); }
      });
    };

    // 2) 방이 없으면 내가 방장이 된다
    const becomeHost = () => {
      onStatus('방을 만드는 중…');
      const peer = new Peer(hostId, PEER_OPTS);
      const roomObj = new Room(room);
      let me = null;
      peer.on('open', () => {
        // 내 브라우저 안의 가상 연결
        const local = { send: (m) => queueMicrotask(() => onMessage(structuredClone(m))), isOpen: () => true };
        me = roomObj.join(local, { name });
        done({ mode: 'p2p-host', send: (m) => roomObj.message(me, m) });
      });
      peer.on('connection', (c) => {
        const conn = { send: (m) => c.send(m), isOpen: () => c.open };
        let p = null;
        c.on('data', (msg) => {
          if (msg.t === 'join' && !p) p = roomObj.join(conn, msg);
          else if (msg.t === 'ping') conn.send({ t: 'pong', c: msg.c, s: Date.now() });
          else if (p) roomObj.message(p, msg);
        });
        c.on('close', () => { if (p) { roomObj.leave(p); p = null; } });
        c.on('error', () => { if (p) { roomObj.leave(p); p = null; } });
      });
      peer.on('error', (err) => {
        // 동시에 누가 먼저 방장이 됐으면 손님으로 다시
        if (err.type === 'unavailable-id' && !settled) { peer.destroy(); setTimeout(tryGuest, 300 + Math.random() * 500); }
        else if (!settled) reject(new Error(`방 생성 실패: ${err.type}`));
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* */ } });
    };

    tryGuest();
  });
}
