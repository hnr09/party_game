// 등골 거미: 기계 거미가 가장 가까운 사람을 쫓아가 등에 붙는다. 붙은 채로 시간이 다 되면 허리를 꺾는다.
// 붙은 사람은 다른 사람을 밀치면(J/좌클릭) 거미를 넘길 수 있다. 타이머는 이어진다. 거미는 점점 빨라진다.
// 거미의 움직임은 방장 브라우저가 계산해서 모두에게 알린다.
import * as THREE from 'three';
import { room, spawnCircle, localActive, emissiveMat } from './common.js';

const HALF_X = 14, HALF_Z = 10;
const CELL = 0.5; // 길찾기 격자
const LATCH_TIME = 7;   // 붙고 나서 꺾기까지 (함정 시간 기준)
const PASS_CD = 1.0;

export default {
  view: 'top', topView: { dist: 30, pitch: -1.12, yaw: 0, center: [0, 0, 0.8] },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x07080a, density: 0.03, ambient: 0x262a30 });
    room(ctx, { w: HALF_X * 2, d: HALF_Z * 2, h: 4, floor: 'grate', wall: 'metal', ceiling: false });
    // 서버실 미로: 랙 줄(군데군데 틈), 가로 칸막이, 기둥, 케이블 트레이
    const rackMat = mat.dark;
    const rack = (x, z, w, d) => {
      world.box(x, 1.1, z, w, 2.2, d, rackMat);
      const along = w > d;
      const n = Math.floor((along ? w : d) / 0.6);
      for (let i = 0; i < n; i++) {
        const o = -((n - 1) * 0.6) / 2 + i * 0.6;
        const led = emissiveMat(rng() < 0.5 ? 0x30ff50 : rng() < 0.5 ? 0xff3020 : 0x4aa0ff, 1.6);
        if (along) { world.box(x + o, 0.5 + rng() * 1.4, z - d / 2 - 0.01, 0.4, 0.05, 0.02, led, { collide: false }); world.box(x + o, 0.5 + rng() * 1.4, z + d / 2 + 0.01, 0.4, 0.05, 0.02, led, { collide: false }); }
        else { world.box(x - w / 2 - 0.01, 0.5 + rng() * 1.4, z + o, 0.02, 0.05, 0.4, led, { collide: false }); world.box(x + w / 2 + 0.01, 0.5 + rng() * 1.4, z + o, 0.02, 0.05, 0.4, led, { collide: false }); }
      }
    };
    // 가로 랙 줄 4개, 각 줄에 틈 2~3개
    for (const z of [-6.5, -2.2, 2.2, 6.5]) {
      let x = -HALF_X + 1.6;
      while (x < HALF_X - 1.6) {
        const len = 2.4 + rng() * 4.2;
        const end = Math.min(HALF_X - 1.6, x + len);
        if (end - x > 1) rack((x + end) / 2, z, end - x, 0.9);
        x = end + 1.5 + rng() * 0.6; // 지나갈 틈
      }
    }
    // 줄 사이를 막는 세로 칸막이 (막다른 길을 만든다)
    for (let i = 0; i < 7; i++) {
      const z = [-4.35, 4.35, -8.3, 8.3][Math.floor(rng() * 4)]; // 가운데 통로(z=0)는 시작 지점이라 비운다
      const x = -HALF_X + 3 + rng() * (HALF_X * 2 - 6);
      rack(x, z, 0.8, 2.2 + rng() * 1.0);
    }
    // 기둥
    for (const [x, z] of [[-HALF_X + 4, 0], [HALF_X - 4, 0], [0, -HALF_Z + 1.5], [0, HALF_Z - 1.5]]) world.box(x, 2, z, 0.7, 4, 0.7, mat.concrete);
    // 바닥 케이블 트레이(넘어갈 수 있는 낮은 턱)
    for (let i = 0; i < 6; i++) world.box(-HALF_X + 2 + rng() * (HALF_X * 2 - 4), 0.12, -HALF_Z + 1 + rng() * (HALF_Z * 2 - 2), 2 + rng() * 2, 0.24, 0.3, mat.rust);
    // 천장 케이블 다발 장식
    for (let i = 0; i < 10; i++) world.box(-HALF_X + rng() * HALF_X * 2, 3.6, -HALF_Z + rng() * HALF_Z * 2, 0.15, 0.15, 3 + rng() * 6, mat.dark, { collide: false });
    world.lamp(-7, 5, -4, 0xc8d8ff, 18, 22, { flicker: 0.4 });
    world.lamp(7, 5, 4, 0xc8d8ff, 18, 22, { flicker: 0.4 });
    // 길찾기 격자: 키 큰 장애물이 있는 칸은 막힘
    this.GW = Math.ceil((HALF_X * 2) / CELL); this.GH = Math.ceil((HALF_Z * 2) / CELL);
    this.block = new Uint8Array(this.GW * this.GH);
    for (const c of world.colliders) {
      if (c.box.max.y < 1 || c.box.min.y > 1.5) continue; // 바닥, 낮은 턱 제외
      const x0 = Math.floor((c.box.min.x - 0.25 + HALF_X) / CELL), x1 = Math.floor((c.box.max.x + 0.25 + HALF_X) / CELL);
      const z0 = Math.floor((c.box.min.z - 0.25 + HALF_Z) / CELL), z1 = Math.floor((c.box.max.z + 0.25 + HALF_Z) / CELL);
      for (let gx = Math.max(0, x0); gx <= Math.min(this.GW - 1, x1); gx++) for (let gz = Math.max(0, z0); gz <= Math.min(this.GH - 1, z1); gz++) this.block[gz * this.GW + gx] = 1;
    }
    this.flow = null; this.flowT = 0;
    world.lamp(0, 6, 0, 0xc8d8ff, 30, 34, { flicker: 0.3, shadow: true });
    // 거미 모델
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), mat.metal); body.scale.set(1, 0.6, 1.3); g.add(body);
    this.eyeMat = emissiveMat(0xff2010, 2);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), this.eyeMat); eye.position.set(0, 0.08, 0.5); g.add(eye);
    this.legs = [];
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1; const k = i % 4;
      const leg = new THREE.Group(); leg.position.set(side * 0.3, 0, -0.35 + k * 0.25);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.05), mat.rust); seg.position.x = side * 0.36; seg.rotation.z = side * -0.5; leg.add(seg);
      g.add(leg); this.legs.push({ leg, side, k });
    }
    // 시작 자리: 기둥·랙 충돌 칸 안에 생기면 길찾기에서 갇혀 못 움직인다 → 가장 가까운 빈 칸으로
    const [sx, sz] = this.freeSpot(0, -HALF_Z + 2.5);
    g.position.set(sx, 0.45, sz); world.root.add(g);
    this.spider = g;
    this.tick = new THREE.PointLight(0xff2010, 0, 5); g.add(this.tick);
    // 공유 상태 (방장이 계산)
    this.S = { x: sx, z: sz, latch: null, timer: 0, rest: 0.8 };
    this.vis = { x: this.S.x, z: this.S.z };
    this.speed = 3.2; this.passCd = 0; this.beepT = 0; this.sendT = 0;
  },
  spawn(ctx, i, n) { return { pos: [-((n - 1) * 1.3) / 2 + i * 1.3, 0.05, 0], yaw: 0 }; },

  // 방장: 거미 시뮬레이션
  simulate(ctx, dt, t) {
    const S = this.S;
    const players = ctx.livePlayers();
    this.speed = 3.2 + Math.max(0, t) * 0.06;
    this.passCd = Math.max(0, this.passCd - dt);
    if (S.latch != null) {
      const v = players.find((p) => p.id === S.latch);
      if (!v) { S.latch = null; S.rest = 1.5; }
      else {
        S.x = v.pos.x; S.z = v.pos.z; S.timer += dt;
        if (S.timer >= LATCH_TIME) { ctx.send({ k: 'snap', id: S.latch }); S.latch = null; S.timer = 0; S.rest = 1.8; }
      }
    } else if (S.rest > 0) S.rest -= dt;
    else if (players.length) {
      let best = null, bd = 1e9;
      for (const p of players) { const d = Math.hypot(p.pos.x - S.x, p.pos.z - S.z); if (d < bd) { bd = d; best = p; } }
      // 랙 사이 통로를 따라가도록 목표에서 퍼지는 거리장(BFS)을 만들고 내리막으로 이동
      this.flowT -= dt;
      if (!this.flow || this.flowT <= 0 || this.flowTarget !== best.id) { this.flow = this.bfs(best.pos); this.flowT = 0.3; this.flowTarget = best.id; }
      let dir = bd < 1.5 ? new THREE.Vector2(best.pos.x - S.x, best.pos.z - S.z) : this.downhill(S.x, S.z);
      if (dir.lengthSq() < 1e-6) dir = new THREE.Vector2(best.pos.x - S.x, best.pos.z - S.z); // 길찾기가 막혀도 멈추지 않게
      const l = dir.length() || 1;
      S.x += (dir.x / l) * Math.min(bd, this.speed * dt); S.z += (dir.y / l) * Math.min(bd, this.speed * dt);
      if (bd < 0.8) { S.latch = best.id; ctx.send({ k: 'latch', id: best.id }); }
    }
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 0.1; ctx.send({ k: 'sp', x: +S.x.toFixed(2), z: +S.z.toFixed(2), l: S.latch, tm: +S.timer.toFixed(2) }); }
  },

  freeSpot(x, z) {
    const W = this.GW, H = this.GH; const [cx, cz] = this.cellOf(x, z);
    let best = null, bd = Infinity;
    for (let gz = 0; gz < H; gz++) for (let gx = 0; gx < W; gx++) {
      if (this.block[gz * W + gx]) continue;
      // 주변 칸까지 비어 있어야 끼지 않는다
      let ok = true;
      for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) { const nx = gx + dx, nz = gz + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= H || this.block[nz * W + nx]) { ok = false; break; } }
      if (!ok) continue;
      const d = (gx - cx) ** 2 + (gz - cz) ** 2; if (d < bd) { bd = d; best = [gx, gz]; }
    }
    return best ? [(best[0] + 0.5) * CELL - HALF_X, (best[1] + 0.5) * CELL - HALF_Z] : [x, z];
  },
  cellOf(x, z) { return [Math.floor((x + HALF_X) / CELL), Math.floor((z + HALF_Z) / CELL)]; },
  bfs(target) {
    const W = this.GW, H = this.GH; const dist = new Int32Array(W * H).fill(-1);
    let [tx, tz] = this.cellOf(target.x, target.z); tx = THREE.MathUtils.clamp(tx, 0, W - 1); tz = THREE.MathUtils.clamp(tz, 0, H - 1);
    const q = [tz * W + tx]; dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h]; const cx = c % W, cz = (c / W) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const ni = nz * W + nx; if (dist[ni] >= 0 || this.block[ni]) continue;
        dist[ni] = dist[c] + 1; q.push(ni);
      }
    }
    return dist;
  },
  downhill(x, z) {
    const W = this.GW, H = this.GH; const [cx, cz] = this.cellOf(x, z);
    let best = null, bv = Infinity;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx, nz = cz + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const v = this.flow[nz * W + nx]; if (v < 0) continue;
      if (dx && dz && (this.block[cz * W + nx] || this.block[nz * W + cx])) continue; // 모서리 끼임 방지
      if (v < bv) { bv = v; best = [nx, nz]; }
    }
    if (!best) return new THREE.Vector2(0, 0);
    return new THREE.Vector2((best[0] + 0.5) * CELL - HALF_X - x, (best[1] + 0.5) * CELL - HALF_Z - z);
  },

  update(ctx, dt, t) {
    if (ctx.isHost && t >= 0) this.simulate(ctx, dt, t);
    // 표시 (보간)
    const S = this.S;
    let tx = S.x, tz = S.z, ty = 0.45;
    if (S.latch != null) {
      const v = S.latch === ctx.myId ? ctx.local.pos : ctx.others.get(S.latch)?.pos;
      if (v) { tx = v.x; tz = v.z; ty = v.y + 1.35; }
    }
    this.vis.x += (tx - this.vis.x) * Math.min(1, dt * 12); this.vis.z += (tz - this.vis.z) * Math.min(1, dt * 12);
    const g = this.spider;
    const dx = tx - g.position.x, dz = tz - g.position.z;
    if (Math.hypot(dx, dz) > 0.02) g.rotation.y = Math.atan2(dx, dz);
    g.position.set(this.vis.x, g.position.y + (ty - g.position.y) * Math.min(1, dt * 10), this.vis.z);
    for (const L of this.legs) L.leg.rotation.y = Math.sin(t * 14 + L.k * 1.3 + (L.side > 0 ? Math.PI : 0)) * 0.35;
    // 째깍임: 시간이 갈수록 빨라짐
    const frac = S.latch != null ? S.timer / LATCH_TIME : 0;
    this.beepT -= dt;
    if (S.latch != null && this.beepT <= 0) { this.beepT = Math.max(0.06, 0.6 * (1 - frac)); ctx.sfx.beep(900 + frac * 900, ctx.vol(g.position)); this.tick.intensity = 8; }
    this.tick.intensity *= 0.85;
    if (S.latch != null) ctx.status(`${S.latch === ctx.myId ? '내 등에 거미!' : '거미가 붙었다'}  ${Math.max(0, LATCH_TIME - S.timer).toFixed(1)}초 — 밀쳐서 넘겨라`, S.latch === ctx.myId ? '#e0402a' : '#e3b04b');
  },

  // 거미가 붙은 사람이 누군가를 밀치면 거미가 넘어간다 (방장이 처리)
  onPush(ctx, m) {
    if (!ctx.isHost || this.S.latch !== m.id || !m.to || this.passCd > 0) return;
    this.S.latch = m.to; this.passCd = PASS_CD;
    ctx.send({ k: 'latch', id: m.to, pass: true });
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'sp' && !ctx.isHost) { this.S.x = d.x; this.S.z = d.z; this.S.latch = d.l; this.S.timer = d.tm; }
    if (d.k === 'latch') { if (!ctx.isHost) this.S.latch = d.id; ctx.sfx.crush(0.5); if (d.id === ctx.myId) ctx.center(d.pass ? '거미를 넘겨받았다!' : '거미가 등에 붙었다!', 2); }
    if (d.k === 'snap') {
      if (!ctx.isHost) { this.S.latch = null; this.S.timer = 0; }
      if (d.id === ctx.myId && localActive(ctx)) ctx.kill('등골이 꺾임', null, { gore: 'cut' });
    }
  },
};
