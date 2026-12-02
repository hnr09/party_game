// 방/라운드 진행 로직. Node 서버(WebSocket)와 브라우저 호스트(P2P) 양쪽에서 그대로 쓴다.
// conn: { send(obj), isOpen() } 형태면 무엇이든 된다.
import { EVENTS, EVENT_BY_ID, MAX_PLAYERS, PLAYER_COLORS, DIFF_BY_ID } from './events.js';

const INTRO_MS = 11000; // 룰렛 3.5초 + 룰 설명 4.5초 + 카운트다운 3초
const RESULT_MS = 6000;

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export class Room {
  constructor(code, onEmpty = () => {}) {
    this.code = code; this.onEmpty = onEmpty;
    this.players = new Map(); this.host = null; this.state = 'lobby';
    this.queue = []; this.roundIdx = -1; this.round = null; this.timers = []; this.nextId = 1; this.diff = 'normal';
  }

  send(conn, msg) { if (conn.isOpen()) conn.send(msg); }
  broadcast(msg, exceptConn) { for (const p of this.players.values()) if (p.conn !== exceptConn && p.conn.isOpen()) p.conn.send(msg); }
  clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; }
  later(ms, fn) { this.timers.push(setTimeout(fn, ms)); }

  lobbyState() {
    return {
      t: 'lobby', host: this.host, state: this.state, diff: this.diff, roundIdx: this.roundIdx, totalRounds: this.queue.length,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score })),
    };
  }

  // 새 연결이 join 메시지를 보냈을 때. 성공하면 player 객체를 돌려준다.
  join(conn, msg) {
    if (this.players.size >= MAX_PLAYERS) { this.send(conn, { t: 'error', msg: '방이 가득 찼습니다 (최대 8명).' }); return null; }
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[0];
    const me = { id: this.nextId++, conn, name: String(msg.name || '무명').slice(0, 14), color, score: 0 };
    this.players.set(me.id, me);
    if (!this.host) this.host = me.id;
    this.send(conn, { t: 'welcome', id: me.id, room: this.code, serverTime: Date.now() });
    this.broadcast(this.lobbyState());
    // 진행 중인 라운드에 늦게 들어오면 관전자로 참가
    if (this.state === 'playing' && this.round && !this.round.ended) {
      const r = this.round;
      this.send(conn, { t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: r.meta.id, seed: r.seed,
        startAt: r.startAt, duration: r.meta.duration, roles: r.roles, order: r.order, diff: this.diff, spectate: true });
    }
    return me;
  }

  message(me, msg) {
    if (msg.t === 'ping') return this.send(me.conn, { t: 'pong', c: msg.c, s: Date.now() });
    switch (msg.t) {
      case 's': this.broadcast({ t: 's', id: me.id, p: msg.p, y: msg.y, a: msg.a }, me.conn); break;
      case 'ev': this.broadcast({ t: 'ev', id: me.id, d: msg.d, st: Date.now() }); break;
      case 'push': this.broadcast({ t: 'push', id: me.id, to: Number(msg.to) || null, d: Array.isArray(msg.d) ? msg.d.slice(0, 2).map(Number) : [0, 1] }); break;
      case 'chat': this.broadcast({ t: 'chat', id: me.id, name: me.name, text: String(msg.text || '').slice(0, 120) }); break;
      case 'start':
        if (this.host === me.id && this.state === 'lobby') {
          this.diff = DIFF_BY_ID[msg.diff] ? msg.diff : 'normal';
          this.startMatch(Number(msg.rounds) || 8, Array.isArray(msg.events) ? msg.events : null);
        }
        break;
      case 'dead': {
        const r = this.round;
        if (r && !r.ended && r.status[me.id] === 'alive') {
          r.status[me.id] = 'dead';
          const killer = msg.killer;
          if (killer && r.status[killer] === 'special') r.kills[killer] = (r.kills[killer] || 0) + 1;
          this.broadcast({ t: 'dead', id: me.id, cause: String(msg.cause || ''), killer, g: String(msg.g || '').slice(0, 10),
            dir: Array.isArray(msg.dir) ? msg.dir.slice(0, 3).map(Number) : null });
          this.checkEnd();
        }
        break;
      }
      case 'finish': {
        const r = this.round;
        if (r && !r.ended && r.status[me.id] === 'alive' && r.meta.mode === 'reach') {
          r.status[me.id] = 'done';
          this.broadcast({ t: 'finish', id: me.id });
          this.checkEnd();
        }
        break;
      }
    }
  }

  leave(me) {
    this.players.delete(me.id);
    this.broadcast({ t: 'leave', id: me.id });
    if (this.round && this.round.status[me.id]) { delete this.round.status[me.id]; this.checkEnd(); }
    if (this.host === me.id) this.host = this.players.size ? this.players.keys().next().value : null;
    if (!this.players.size) { this.clearTimers(); this.onEmpty(); return; }
    this.broadcast(this.lobbyState());
  }

  startMatch(rounds, picked) {
    let pool = picked && picked.length ? picked.filter((id) => EVENT_BY_ID[id]) : EVENTS.map((e) => e.id);
    pool = shuffle([...pool]);
    // 저격 종목은 매치에 꼭 넣는다(요청 사항).
    if (!picked && !pool.slice(0, rounds).includes('sniper')) {
      pool = pool.filter((id) => id !== 'sniper');
      pool.splice(Math.floor(Math.random() * Math.min(rounds, pool.length)), 0, 'sniper');
    }
    this.queue = pool.slice(0, Math.max(1, Math.min(rounds, pool.length)));
    this.roundIdx = -1;
    for (const p of this.players.values()) p.score = 0;
    this.nextRound();
  }

  nextRound() {
    this.clearTimers();
    this.roundIdx++;
    if (this.roundIdx >= this.queue.length) return this.finishMatch();
    const meta = EVENT_BY_ID[this.queue[this.roundIdx]];
    const ids = shuffle([...this.players.keys()]);
    const roles = {};
    if (meta.role) {
      const need = meta.role === 'sniper' ? 2 : 3;
      roles[meta.role] = ids.length >= need ? ids[0] : 'BOT';
    }
    const startAt = Date.now() + INTRO_MS;
    const seed = Math.floor(Math.random() * 2 ** 31);
    const status = {};
    for (const id of ids) status[id] = Object.values(roles).includes(id) ? 'special' : 'alive';
    this.state = 'playing';
    this.round = { meta, seed, startAt, roles, status, kills: {}, ended: false, order: ids };
    this.broadcast({ t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: meta.id, seed, startAt, duration: meta.duration, roles, order: ids, diff: this.diff });
    this.broadcast(this.lobbyState());
    this.later(INTRO_MS + meta.duration * 1000 + 300, () => this.endRound());
  }

  checkEnd() {
    const r = this.round;
    if (!r || r.ended) return;
    const alive = Object.values(r.status).filter((s) => s === 'alive').length;
    const racers = Object.values(r.status).filter((s) => s !== 'special').length;
    // 최후의 1인 종목: 한 명만 남으면 끝
    if (alive === 0 || (r.meta.lastStanding && racers > 1 && alive <= 1)) this.later(1200, () => this.endRound());
  }

  endRound() {
    const r = this.round;
    if (!r || r.ended) return;
    r.ended = true;
    this.clearTimers();
    const results = [];
    for (const [id, st] of Object.entries(r.status)) {
      const p = this.players.get(Number(id));
      if (!p) continue;
      let ok = false; let gain = 0;
      if (st === 'special') { gain = r.kills[id] || 0; ok = gain > 0; }
      else if (st === 'done' || (st === 'alive' && r.meta.mode === 'survive')) { ok = true; gain = 1; }
      p.score += gain;
      results.push({ id: p.id, name: p.name, ok, gain, special: st === 'special' });
    }
    this.state = 'result';
    this.broadcast({ t: 'roundEnd', eventId: r.meta.id, results });
    this.broadcast(this.lobbyState());
    this.later(RESULT_MS, () => this.nextRound());
  }

  finishMatch() {
    this.clearTimers();
    this.state = 'lobby';
    this.round = null;
    const ranking = [...this.players.values()].sort((a, b) => b.score - a.score)
      .map((p) => ({ id: p.id, name: p.name, score: p.score, color: p.color }));
    this.broadcast({ t: 'final', ranking });
    this.broadcast(this.lobbyState());
  }
}
