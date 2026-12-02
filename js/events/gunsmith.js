// 조립 공장 (쿼터뷰): 공장에 흩어진 부품을 내 조립 순서대로 하나씩 들어(E) 내 작업대에 가져가 조립(E).
// 5개를 다 조립하면 나팔총 완성 — 바라보는 방향으로 산탄 사격(E·클릭). 재장전이 길다. 최후의 1인.
import * as THREE from 'three';
import { localActive, sign } from './common.js';

const HX = 14, HZ = 10; const RELOAD = 3.2; const RANGE = 9; const CONE = 0.38;
const PARTS = ['총열', '개머리판', '방아쇠', '나팔구', '공이'];
const PCOL = [0x8a8f96, 0x6a4a2a, 0xb08a40, 0xc8a050, 0x5a6a7a];

function partMesh(i, mat) {
  const m = new THREE.MeshStandardMaterial({ color: PCOL[i], metalness: i === 1 ? 0 : 0.6, roughness: 0.5, emissive: PCOL[i], emissiveIntensity: 0.12 });
  const geos = [new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8).rotateZ(Math.PI / 2), new THREE.BoxGeometry(0.5, 0.18, 0.14),
    new THREE.TorusGeometry(0.1, 0.03, 6, 10), new THREE.ConeGeometry(0.2, 0.4, 10, 1, true).rotateZ(Math.PI / 2), new THREE.BoxGeometry(0.2, 0.2, 0.2)];
  const o = new THREE.Mesh(geos[i], m); o.castShadow = true; return o;
}

export default {
  view: 'top', topView: { dist: 17, pitch: -0.95, yaw: 0 },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0b0907, density: 0.025, ambient: 0x30281f });
    world.floor(0, 0, HX * 2, HZ * 2, mat.concrete, 0, 1, { uv: 0.3 });
    for (const [x, z, w, d] of [[0, -HZ - 0.3, HX * 2 + 0.6, 0.6], [0, HZ + 0.3, HX * 2 + 0.6, 0.6], [-HX - 0.3, 0, 0.6, HZ * 2], [HX + 0.3, 0, 0.6, HZ * 2]]) world.box(x, 2, z, w, 4, d, mat.concrete);
    // 바닥 위험 줄무늬, 가운데 큰 작업대, 선반들
    for (const z of [-3.2, 3.2]) world.box(0, 0.01, z, HX * 2 - 2, 0.02, 0.4, mat.hazard, { collide: false });
    world.box(0, 0.5, 0, 6, 1, 2.6, mat.rust);
    for (const [x, z] of [[-9, -6], [-3, -7], [4, -7], [9, -5], [-9, 6], [-2, 7.5], [5, 7], [10, 6]]) world.box(x, 0.6, z, 2.2, 1.2, 0.8, mat.metal);
    for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10), mat.rust); b.position.set(-HX + 1 + rng() * (HX * 2 - 2), 0.45, -HZ + 1 + rng() * (HZ * 2 - 2)); b.castShadow = true; world.root.add(b); }
    world.lamp(-6, 6, 0, 0xffd0a0, 24, 24, { flicker: 0.3, shadow: true });
    world.lamp(6, 6, 0, 0xffd0a0, 24, 24, { flicker: 0.3 });
    // 작업대: 사람마다 벽쪽에 하나
    const n = Math.max(1, ctx.count);
    this.benches = [];
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1; const k = Math.floor(i / 2);
      const x = -HX + 2.5 + k * ((HX * 2 - 5) / Math.max(1, Math.ceil(n / 2) - 1 || 1)), z = side * (HZ - 1.2);
      world.box(x, 0.45, z, 1.8, 0.9, 0.9, mat.rust);
      const slots = new THREE.Group(); slots.position.set(x, 0.92, z); world.root.add(slots);
      this.benches.push({ x, z, slots, done: 0 });
    }
    // 부품: 종류마다 (인원+2)개씩, 가운데 작업대와 선반 위
    this.parts = []; let id = 0;
    const spots = [[0, 1.05, 0, 5.4, 2.2], [-9, 1.25, -6, 2, 0.6], [-3, 1.25, -7, 2, 0.6], [4, 1.25, -7, 2, 0.6], [9, 1.25, -5, 2, 0.6], [-9, 1.25, 6, 2, 0.6], [-2, 1.25, 7.5, 2, 0.6], [5, 1.25, 7, 2, 0.6], [10, 1.25, 6, 2, 0.6]];
    for (let kind = 0; kind < 5; kind++) for (let c = 0; c < n + 2; c++) {
      const [sx, sy, sz, sw, sd] = spots[Math.floor(rng() * spots.length)];
      const m = partMesh(kind, mat); const p = { id: id++, kind, m, x: sx + (rng() - 0.5) * sw, y: sy, z: sz + (rng() - 0.5) * sd, by: null, used: false };
      m.position.set(p.x, p.y, p.z); m.rotation.y = rng() * 3; world.root.add(m); this.parts.push(p);
    }
    // 내 조립 순서(사람마다 다름)
    this.orders = Array.from({ length: n }, () => [0, 1, 2, 3, 4].sort(() => rng() - 0.5));
    this.me = Math.min(ctx.index, n - 1);
    this.carry = null; this.gun = false; this.reload = 0;
  },
  spawn(ctx, i) { const n = Math.max(1, ctx.count); return { pos: [-((Math.min(n, 4) - 1) * 1.5) / 2 + (i % 4) * 1.5, 0.05, i < 4 ? -2 : 2], yaw: 0 }; },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    for (const p of this.parts) {
      if (p.used) continue;
      if (p.by != null) { const q = p.by === ctx.myId ? local.pos : ctx.others.get(p.by)?.pos; if (q) p.m.position.set(q.x, q.y + 1.9, q.z); p.m.rotation.y += dt * 3; }
    }
    if (!localActive(ctx)) return;
    const bench = this.benches[this.me]; const order = this.orders[this.me];
    if (!this.gun) {
      const need = order[bench.done];
      ctx.status(`다음 부품: ${PARTS[need]}  (${bench.done}/5)`, '#c9a13b');
      ctx.meter(`순서: ${order.map((k, i) => (i < bench.done ? '✓' : PARTS[k])).join(' › ')}`, bench.done / 5, '#c9a13b');
      if (input.actionHit) {
        const atBench = Math.hypot(bench.x - local.pos.x, bench.z - local.pos.z) < 1.8;
        if (this.carry != null && atBench) ctx.send({ k: 'use', id: this.carry, b: this.me });
        else if (this.carry != null) ctx.send({ k: 'drop', id: this.carry, x: +local.pos.x.toFixed(2), z: +local.pos.z.toFixed(2) });
        else {
          let best = null, bd = 1.6;
          for (const p of this.parts) { if (p.used || p.by != null) continue; const d = Math.hypot(p.x - local.pos.x, p.z - local.pos.z); if (d < bd) { bd = d; best = p; } }
          if (best) ctx.send({ k: 'pick', id: best.id });
        }
      }
    } else {
      this.reload = Math.max(0, this.reload - dt);
      ctx.status(this.reload > 0 ? `장전 중… ${this.reload.toFixed(1)}초` : '나팔총 완성 — 바라보는 쪽으로 사격(E·클릭)', this.reload > 0 ? '#8d7f63' : '#e0402a');
      if (input.actionHit && this.reload <= 0) this.fire(ctx);
    }
  },

  fire(ctx) {
    const { local } = ctx; this.reload = RELOAD;
    const fwd = new THREE.Vector3(Math.sin(local.yaw), 0, Math.cos(local.yaw));
    const o = local.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    const hits = [];
    for (const r of ctx.aliveRemotes()) {
      const d = r.pos.clone().sub(local.pos); d.y = 0; const dist = d.length();
      if (dist > RANGE || dist < 0.01) continue;
      if (fwd.dot(d.normalize()) < Math.cos(CONE)) continue;
      // 벽에 가렸는지
      const ray = new THREE.Ray(o, r.pos.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(o).normalize()); const h = new THREE.Vector3(); let blocked = false;
      for (const c of ctx.world.colliders) if (c.box.max.y > 1 && ray.intersectBox(c.box, h) && h.distanceTo(o) < dist - 0.4) { blocked = true; break; }
      if (!blocked) hits.push(r.id);
    }
    ctx.send({ k: 'fire', o: o.toArray().map((v) => +v.toFixed(2)), d: [+fwd.x.toFixed(2), +fwd.z.toFixed(2)], hits });
  },

  onNet(ctx, msg) {
    const d = msg.d;
    const p = d.id != null ? this.parts[d.id] : null;
    if (d.k === 'pick' && p && p.by == null && !p.used) { p.by = msg.id; if (msg.id === ctx.myId) { this.carry = p.id; ctx.sfx.tick(); } }
    if (d.k === 'drop' && p && p.by === msg.id) { p.by = null; p.x = d.x; p.z = d.z; p.y = 0.15; p.m.position.set(p.x, p.y, p.z); if (msg.id === ctx.myId) this.carry = null; }
    if (d.k === 'use' && p && p.by === msg.id) {
      const bench = this.benches[d.b]; const order = this.orders[d.b];
      if (order[bench.done] === p.kind) {
        p.used = true; p.by = null; bench.done++;
        p.m.position.set((bench.done - 3) * 0.3, 0.05, 0); p.m.scale.setScalar(0.7); bench.slots.add(p.m);
        ctx.sfx.beep(600 + bench.done * 120, 0.7);
        if (msg.id === ctx.myId) { this.carry = null; if (bench.done >= 5) { this.gun = true; ctx.center('나팔총 완성!', 2.5); ctx.sfx.bolt(); } }
        else if (bench.done >= 5) ctx.feed(`${ctx.others.get(msg.id)?.name || '누군가'}의 나팔총 완성!`, '#e0402a');
      } else if (msg.id === ctx.myId) { ctx.center(`순서가 틀렸다 — ${PARTS[order[bench.done]]} 필요`, 1.5); ctx.sfx.zap(0.4); }
    }
    if (d.k === 'fire') {
      const o = new THREE.Vector3(...d.o); const dir = new THREE.Vector3(d.d[0], 0, d.d[1]);
      for (let i = 0; i < 9; i++) { const a = (Math.random() - 0.5) * CONE * 2; const dd = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a); ctx.fx.tracer(o, o.clone().addScaledVector(dd, RANGE), 0xffd090); }
      ctx.fx.flash(o, 0xffc070, 120); ctx.sfx.gunshot(ctx.vol(o) * 0.8 + 0.2);
      if (d.hits.includes(ctx.myId) && localActive(ctx)) ctx.kill('나팔총에 맞음', msg.id, { gore: 'shot', dir });
    }
  },
};
