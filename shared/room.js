// 방/라운드 진행 로직. Node 서버(WebSocket)와 브라우저 호스트(P2P) 양쪽에서 그대로 쓴다.
// conn: { send(obj), isOpen() } 형태면 무엇이든 된다.
import { EVENTS, EVENT_BY_ID, MAX_PLAYERS, PLAYER_COLORS, DIFF_BY_ID } from './events.js';

const INTRO_MS = 11000; // 룰렛 3.5초 + 룰 설명 4.5초 + 카운트다운 3초
const RESULT_MS = 8500; // 점수판 보여주는 시간

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

const cleanHat = (h) => (typeof h === 'string' && /^[a-z]{2,12}$/.test(h) ? h : 'none');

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
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, dc: !!p.dc, hat: p.hat || 'none' })),
    };
  }

  // 새 연결이 join 메시지를 보냈을 때. 성공하면 player 객체를 돌려준다.
  join(conn, msg) {
    // 끊겼다가 다시 들어온 사람: 같은 자리(id, 점수, 색)로 복귀
    const back = msg.token && [...this.players.values()].find((p) => p.token === msg.token && p.dc);
    if (back) {
      clearTimeout(back.dcTimer); back.dc = false; back.conn = conn;
      if (!this.host || !this.players.get(this.host) || this.players.get(this.host).dc) this.host = back.id;
      this.send(conn, { t: 'welcome', id: back.id, room: this.code, serverTime: Date.now(), token: back.token, resumed: true });
      this.broadcast(this.lobbyState());
      if (this.state === 'playing' && this.round && !this.round.ended) {
        const r = this.round;
        this.send(conn, { t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: r.meta.id, seed: r.seed,
          startAt: r.startAt, duration: this.rot ? this.rot.dur : r.meta.duration, roles: r.roles, order: r.order, diff: this.diff, spectate: true, turn: this.rot ? this.rot.k + 1 : undefined, turns: this.rot ? this.rot.turns.length : undefined });
      }
      return back;
    }
    if (this.players.size >= MAX_PLAYERS) { this.send(conn, { t: 'error', msg: '방이 가득 찼습니다 (최대 8명).' }); return null; }
    const used = new Set([...this.players.values()].map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[0];
    const me = { id: this.nextId++, conn, name: String(msg.name || '무명').slice(0, 14), color, score: 0, hat: cleanHat(msg.hat), token: Math.random().toString(36).slice(2) + Date.now().toString(36) };
    this.players.set(me.id, me);
    // 방장이 없거나 끊긴 상태면 새로 온 사람이 방장
    if (!this.host || !this.players.get(this.host) || this.players.get(this.host).dc) this.host = me.id;
    this.send(conn, { t: 'welcome', id: me.id, room: this.code, serverTime: Date.now(), token: me.token });
    this.broadcast(this.lobbyState());
    // 진행 중인 라운드에 늦게 들어오면 관전자로 참가
    if (this.state === 'playing' && this.round && !this.round.ended) {
      const r = this.round;
      this.send(conn, { t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: r.meta.id, seed: r.seed,
        startAt: r.startAt, duration: this.rot ? this.rot.dur : r.meta.duration, roles: r.roles, order: r.order, diff: this.diff, spectate: true, turn: this.rot ? this.rot.k + 1 : undefined, turns: this.rot ? this.rot.turns.length : undefined });
    }
    return me;
  }

  message(me, msg) {
    if (msg.t === 'ping') return this.send(me.conn, { t: 'pong', c: msg.c, s: Date.now() });
    switch (msg.t) {
      case 's': this.broadcast({ t: 's', id: me.id, p: msg.p, y: msg.y, a: msg.a }, me.conn); break;
      case 'ev': this.broadcast({ t: 'ev', id: me.id, d: msg.d, st: Date.now() }); break;
      case 'push': this.broadcast({ t: 'push', id: me.id, to: Number(msg.to) || null, d: Array.isArray(msg.d) ? msg.d.slice(0, 2).map(Number) : [0, 1] }); break;
      case 'skin': me.hat = cleanHat(msg.hat); if (PLAYER_COLORS.includes(msg.color) && ![...this.players.values()].some((p) => p !== me && p.color === msg.color)) me.color = msg.color; this.broadcast(this.lobbyState()); break;
      case 'emote': this.broadcast({ t: 'emote', id: me.id, e: String(msg.e || '').slice(0, 12) }); break;
      case 'chat': this.broadcast({ t: 'chat', id: me.id, name: me.name, text: String(msg.text || '').slice(0, 120) }); break;
      case 'start':
        if (this.host === me.id && this.state === 'lobby') {
          this.diff = DIFF_BY_ID[msg.diff] ? msg.diff : 'normal';
          this.startMatch(Number(msg.rounds) || 8, Array.isArray(msg.events) ? msg.events : null);
        }
        break;
      case 'endEarly': {
        // 저격수가 탄을 다 쏨 → 잠깐 결과를 보여 주고 턴 종료 (BOT 저격수면 방장이 알림)
        const r = this.round;
        if (r && !r.ended && !r.early && r.meta.earlyEnd && (r.status[me.id] === 'special' || (me.id === this.host && Object.values(r.roles).includes('BOT')))) {
          r.early = true; this.later(2500, () => this.endRound());
        }
        break;
      }
      case 'dead': {
        const r = this.round;
        if (r && !r.ended && r.status[me.id] === 'alive') {
          r.status[me.id] = 'dead';
          r.deaths.push(me.id); r.causes[me.id] = String(msg.cause || '').slice(0, 30);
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
          r.finishes.push(me.id);
          this.broadcast({ t: 'finish', id: me.id });
          this.checkEnd();
        }
        break;
      }
    }
  }

  // 연결이 끊김: 30초 동안 자리를 남겨 두고, 그 안에 돌아오면 복귀
  disconnect(me) {
    if (!this.players.has(me.id) || me.dc) return;
    me.dc = true; me.conn = { send() {}, isOpen: () => false };
    const r = this.round;
    if (r && !r.ended && r.status[me.id] === 'alive') {
      r.status[me.id] = 'dead';
      r.deaths.push(me.id); r.causes[me.id] = '연결 끊김';
      this.broadcast({ t: 'dead', id: me.id, cause: '연결 끊김', g: 'generic' });
      this.checkEnd();
    }
    if (this.host === me.id) { const next = [...this.players.values()].find((p) => !p.dc); this.host = next ? next.id : this.host; }
    this.broadcast(this.lobbyState());
    me.dcTimer = setTimeout(() => this.leave(me), 30000);
    if (![...this.players.values()].some((p) => !p.dc)) { /* 모두 끊김: 30초 뒤 정리 */ }
  }

  leave(me) {
    clearTimeout(me.dcTimer);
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
    // 돌아가며 맡는 특수 역할(감시탑): 모두가 한 번씩 저격수, 턴 점수를 합산
    this.rot = null;
    if (meta.rotate && ids.length >= 2) {
      const n = ids.length;
      this.rot = { meta, order: ids, turns: shuffle([...ids]), k: 0, acc: {}, kills: {}, dur: meta.turnDur || Math.max(36, Math.min(60, 68 - 4 * n)) };
      return this.startTurn();
    }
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
    this.round = { meta, seed, startAt, roles, status, kills: {}, ended: false, order: ids, deaths: [], finishes: [], causes: {} };
    this.broadcast({ t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: meta.id, seed, startAt, duration: meta.duration, roles, order: ids, diff: this.diff });
    this.broadcast(this.lobbyState());
    this.later(INTRO_MS + meta.duration * 1000 + 300, () => this.endRound());
  }

  startTurn() {
    const R = this.rot; const meta = R.meta;
    const sniper = R.turns[R.k];
    const ids = R.order.filter((id) => this.players.has(id));
    const roles = { [meta.role]: sniper };
    const intro = R.k === 0 ? INTRO_MS : 5500;
    const startAt = Date.now() + intro;
    const seed = Math.floor(Math.random() * 2 ** 31);
    const status = {};
    for (const id of ids) status[id] = id === sniper ? 'special' : 'alive';
    this.state = 'playing';
    this.round = { meta, seed, startAt, roles, status, kills: {}, ended: false, order: ids, deaths: [], finishes: [], causes: {} };
    this.broadcast({ t: 'round', idx: this.roundIdx, total: this.queue.length, eventId: meta.id, seed, startAt, duration: R.dur, roles, order: ids, diff: this.diff, turn: R.k + 1, turns: R.turns.length });
    this.broadcast(this.lobbyState());
    this.later(intro + R.dur * 1000 + 300, () => this.endRound());
  }

  checkEnd() {
    const r = this.round;
    if (!r || r.ended) return;
    const alive = Object.values(r.status).filter((s) => s === 'alive').length;
    const racers = Object.values(r.status).filter((s) => s !== 'special').length;
    // 최후의 1인 종목: 한 명만 남으면 끝
    if (alive === 0 || (r.meta.lastStanding && racers > 1 && alive <= 1)) this.later(1200, () => this.endRound());
  }

  // 순위 점수: 생존자가 위(도착 종목은 먼저 도착한 순), 죽은 사람은 늦게 죽을수록 위
  // 점수 = 인원 - 순위 (+2 생존 보너스), 저격수/통제자는 처치당 2점
  endRound() {
    const r = this.round;
    if (!r || r.ended) return;
    r.ended = true;
    this.clearTimers();
    const results = this.computeResults(r);
    // 돌아가며 저격: 턴 점수를 쌓아 두고 다음 턴으로
    if (this.rot) {
      const R = this.rot;
      for (const x of results) { R.acc[x.id] = (R.acc[x.id] || 0) + x.gain; if (x.special) R.kills[x.id] = (R.kills[x.id] || 0) + (r.kills[x.id] || 0); }
      R.k++;
      const live = R.turns.slice(R.k).filter((id) => this.players.has(id));
      if (live.length && this.players.size >= 2) {
        R.turns = [...R.turns.slice(0, R.k), ...live];
        this.state = 'result';
        this.broadcast({ t: 'turnEnd', results, turn: R.k, turns: R.turns.length, next: R.turns[R.k] });
        return this.later(4000, () => this.startTurn());
      }
      // 마지막 턴: 합계로 순위를 매겨 점수판으로
      const ids = Object.keys(R.acc).map(Number).filter((id) => this.players.has(id)).sort((a, b) => R.acc[b] - R.acc[a]);
      const merged = []; let place = 0; let prev = null;
      ids.forEach((id, i) => {
        if (R.acc[id] !== prev) { place = i + 1; prev = R.acc[id]; }
        const p = this.players.get(id);
        merged.push({ id, name: p.name, color: p.color, place, ok: R.acc[id] > 0, gain: R.acc[id], cause: `턴 합계 · 저격 처치 ${R.kills[id] || 0}`, special: false, sum: true });
      });
      this.rot = null;
      return this.applyResults(r, merged);
    }
    this.applyResults(r, results);
  }

  // 한 판(또는 한 턴)의 순위와 점수 계산 — 점수는 아직 더하지 않는다
  computeResults(r) {
    const racers = Object.keys(r.status).map(Number).filter((id) => r.status[id] !== 'special' && this.players.has(id));
    const N = racers.length;
    const survive = r.meta.mode === 'survive';
    const groups = []; // 같은 그룹 = 공동 순위
    if (survive) groups.push(racers.filter((id) => r.status[id] === 'alive'));
    else {
      for (const id of r.finishes) if (racers.includes(id)) groups.push([id]);
      groups.push(racers.filter((id) => r.status[id] === 'alive')); // 시간 안에 도착 못 함
    }
    for (const id of [...r.deaths].reverse()) if (racers.includes(id)) groups.push([id]);
    const results = [];
    let place = 1;
    for (const g of groups) {
      if (!g.length) continue;
      for (const id of g) {
        const p = this.players.get(id);
        const ok = r.status[id] === 'done' || (survive && r.status[id] === 'alive');
        const gain = Math.max(0, N - place) + (ok ? 2 : 0);
        results.push({ id, name: p.name, color: p.color, place, ok, gain, cause: ok ? '' : (r.causes[id] || '시간 초과'), special: false });
      }
      place += g.length;
    }
    for (const id of Object.keys(r.status).map(Number)) {
      if (r.status[id] !== 'special') continue;
      const p = this.players.get(id); if (!p) continue;
      const gain = (r.kills[id] || 0) * 2;
      results.push({ id, name: p.name, color: p.color, place: 0, ok: gain > 0, gain, cause: `처치 ${r.kills[id] || 0}`, special: true });
    }
    return results;
  }

  applyResults(r, results) {
    const before = this.rankMap();
    for (const x of results) { const p = this.players.get(x.id); if (p) p.score += x.gain; }
    const after = this.rankMap();
    for (const x of results) { x.total = this.players.get(x.id)?.score ?? 0; x.prevRank = before[x.id]; x.newRank = after[x.id]; }
    this.state = 'result';
    this.broadcast({ t: 'roundEnd', eventId: r.meta.id, results, idx: this.roundIdx, total: this.queue.length,
      board: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, prevRank: before[p.id], newRank: after[p.id] })) });
    this.broadcast(this.lobbyState());
    this.later(RESULT_MS, () => this.nextRound());
  }

  rankMap() {
    const list = [...this.players.values()].sort((a, b) => b.score - a.score || a.id - b.id);
    const m = {}; list.forEach((p, i) => { m[p.id] = i + 1; }); return m;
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
