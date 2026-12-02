// 상자 쟁탈 (탑다운): 가운데 상자를 들어(E) 내 기지로 옮겨 내려놓아라(E). 남의 기지에서 훔쳐도 된다.
// 밀치면 들고 있던 상자를 떨어뜨린다. 끝났을 때 상자가 가장 적은 사람이 제거된다(모두 같으면 무승부).
import * as THREE from 'three';
import { localActive } from './common.js';

const HALF = 13; const BASE = 4.2;
const COLORS = [0x40c040, 0xd04030, 0x4080e0, 0xd0b030, 0xa050c0, 0xd07020, 0x30b0a0, 0xa0a0a0];

function countSprite() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  s.rotation.x = -Math.PI / 2;
  s.userData.draw = (n, color) => { const g = c.getContext('2d'); g.clearRect(0, 0, 128, 64); g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(0, 0, 128, 64); g.fillStyle = color; g.font = 'bold 44px Courier New'; g.textAlign = 'center'; g.fillText(String(n).padStart(2, '0'), 64, 48); tex.needsUpdate = true; };
  return s;
}

export default {
  view: 'top', topView: { dist: 32, pitch: -1.15, yaw: 0, center: [0, 0, 0.8] },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x08090a, density: 0.025, ambient: 0x2a2c30 });
    world.floor(0, 0, HALF * 2, HALF * 2, mat.grate, 0, 1, { uv: 0.4 });
    for (const [x, z, w, d] of [[0, -HALF - 0.3, HALF * 2 + 1.2, 0.6], [0, HALF + 0.3, HALF * 2 + 1.2, 0.6], [-HALF - 0.3, 0, 0.6, HALF * 2], [HALF + 0.3, 0, 0.6, HALF * 2]]) world.box(x, 1.5, z, w, 3, d, mat.metal);
    // 기지: 네 모서리 + 네 변 가운데
    const spots = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
    const n = Math.max(2, ctx.count);
    this.bases = [];
    for (let i = 0; i < n; i++) {
      const [sx, sz] = spots[i];
      const x = sx * (HALF - BASE / 2 - 0.4), z = sz * (HALF - BASE / 2 - 0.4);
      const col = COLORS[i];
      const frame = new THREE.Mesh(new THREE.RingGeometry(BASE * 0.66, BASE * 0.71, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: col }));
      frame.rotation.x = -Math.PI / 2; frame.position.set(x, 0.03, z); world.root.add(frame);
      const floorTint = new THREE.Mesh(new THREE.PlaneGeometry(BASE, BASE), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08 }));
      floorTint.rotation.x = -Math.PI / 2; floorTint.position.set(x, 0.02, z); world.root.add(floorTint);
      const label = countSprite(); label.position.set(x + (sx || 1) * -0.2, 0.05, z + (sz >= 0 ? -BASE / 2 - 0.6 : BASE / 2 + 0.6)); world.root.add(label);
      const light = new THREE.PointLight(col, 6, 7); light.position.set(x, 2.5, z); world.root.add(light);
      this.bases.push({ x, z, col, label, cnt: -1 });
    }
    world.lamp(0, 9, 0, 0xffe0c0, 40, 40, { flicker: 0.2, shadow: true });
    // 가운데 상자 무더기
    this.crates = [];
    const total = n * 3 + 2;
    for (let i = 0; i < total; i++) {
      const a = rng() * Math.PI * 2, r = rng() * 2.6;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat.rust); m.castShadow = true; world.root.add(m);
      this.crates.push({ id: i, m, x: Math.cos(a) * r, z: Math.sin(a) * r, by: null });
    }
    this.carry = null;
  },
  spawn(ctx, i) {
    const spots = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
    const [sx, sz] = spots[Math.min(i, 7)];
    return { pos: [sx * (HALF - BASE / 2 - 0.4), 0.05, sz * (HALF - BASE / 2 - 0.4)], yaw: Math.atan2(-sx, -sz) };
  },
  baseOf(x, z) { return this.bases.findIndex((b) => Math.abs(x - b.x) < BASE / 2 && Math.abs(z - b.z) < BASE / 2); },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    const counts = this.bases.map(() => 0);
    for (const c of this.crates) {
      if (c.by != null) {
        const p = c.by === ctx.myId ? local.pos : ctx.others.get(c.by)?.pos;
        if (p) { c.x = p.x; c.z = p.z; c.m.position.set(p.x, p.y + 1.15, p.z); }
      } else {
        c.m.position.set(c.x, 0.4, c.z);
        const b = this.baseOf(c.x, c.z); if (b >= 0) counts[b]++;
      }
    }
    this.bases.forEach((b, i) => { if (b.cnt !== counts[i]) { b.cnt = counts[i]; b.label.userData.draw(counts[i], '#' + b.col.toString(16).padStart(6, '0')); } });
    this.counts = counts;
    const myBase = Math.min(ctx.index, this.bases.length - 1);
    if (t >= 0) ctx.status(`내 기지 ${counts[myBase]}개 · 최소 ${Math.min(...counts)}개 — 끝날 때 꼴찌 제거`, '#c9a13b');
    if (!localActive(ctx)) return;
    ctx.meter(this.carry != null ? 'E: 내려놓기' : 'E: 상자 들기 (남의 기지에서도)', 0.5, '#c9a13b');
    if (input.hit('KeyE') || input.hit('Enter') || input.hit('Fire')) {
      if (this.carry != null) this.drop(ctx);
      else {
        let best = null, bd = 1.5;
        for (const c of this.crates) { if (c.by != null) continue; const d = Math.hypot(c.x - local.pos.x, c.z - local.pos.z); if (d < bd) { bd = d; best = c; } }
        if (best) ctx.send({ k: 'pick', id: best.id });
      }
    }
    // 종료 직전 판정: 꼴찌(모두 같으면 무승부)
    if (t >= (ctx.duration - 0.8) * ctx.k && !this.judged) {
      this.judged = true;
      const active = this.bases.slice(0, Math.max(1, ctx.count)).map((_, i) => counts[i]);
      const min = Math.min(...active), max = Math.max(...active);
      if (ctx.count > 1 && min !== max && counts[myBase] === min) ctx.kill('상자 꼴찌 — 제거됨', null, { gore: 'shot' });
    }
  },

  drop(ctx) {
    if (this.carry == null) return;
    const l = ctx.local.pos; const fwd = new THREE.Vector3(Math.sin(ctx.local.yaw), 0, Math.cos(ctx.local.yaw));
    const x = THREE.MathUtils.clamp(l.x + fwd.x * 0.9, -HALF + 0.5, HALF - 0.5), z = THREE.MathUtils.clamp(l.z + fwd.z * 0.9, -HALF + 0.5, HALF - 0.5);
    ctx.send({ k: 'drop', id: this.carry, x: +x.toFixed(2), z: +z.toFixed(2) });
    this.carry = null; ctx.local.speedMul = 1;
  },
  onPush(ctx, m) { if (m.to === ctx.myId) this.drop(ctx); },
  onNet(ctx, msg) {
    const d = msg.d; const c = this.crates[d.id]; if (!c) return;
    if (d.k === 'pick' && c.by == null) { c.by = msg.id; if (msg.id === ctx.myId) { this.carry = c.id; ctx.local.speedMul = 0.78; ctx.sfx.tick(); } }
    if (d.k === 'drop' && c.by === msg.id) { c.by = null; c.x = d.x; c.z = d.z; ctx.sfx.thud(0.4); }
  },
};
