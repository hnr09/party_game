// 누전 수조: 물이 깜빡이면 곧 전류가 흐른다. 떠다니는 절연판 위로 피하라. 판은 점점 가라앉는다.
import * as THREE from 'three';
import { room, spawnCircle, localActive } from './common.js';

const HALF = 12; const WATER = 0; const FLOOR = -0.7;
const WARN = 1.0, LIVE = 2.2;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x05070a, density: 0.035, ambient: 0x1e2630 });
    room(ctx, { w: HALF * 2, d: HALF * 2, h: 8, floor: 'tile', wall: 'concrete', floorTop: FLOOR, ceiling: true });
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85, emissive: 0x3a90ff, emissiveIntensity: 0 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), this.waterMat);
    water.rotation.x = -Math.PI / 2; water.position.y = WATER; world.root.add(water);
    // 절연판(고무 뗏목)
    this.rafts = [];
    const rubber = new THREE.MeshStandardMaterial({ color: 0x2a2015, roughness: 1 });
    for (let i = 0; i < 9; i++) {
      const s = 2 + rng() * 0.8;
      const m = world.box(0, 0.05, 0, s, 0.4, s, rubber, { dynamic: true });
      this.rafts.push({ m, s, ax: 4 + rng() * 6, az: 4 + rng() * 6, fx: 0.08 + rng() * 0.12, fz: 0.08 + rng() * 0.12, px: rng() * 6, pz: rng() * 6,
        sinkAt: i < 3 ? 999 : 8 + rng() * 30 });
    }
    this.light = new THREE.PointLight(0x5aa0ff, 0, 40); this.light.position.set(0, 4, 0); world.root.add(this.light);
    world.lamp(-8, 6, -8, 0xffd0a0, 18, 20, { flicker: 0.5 });
    world.lamp(8, 6, 8, 0xffd0a0, 18, 20, { flicker: 0.5 });
    // 전류 일정
    this.cycles = [];
    for (let t = 4; t < ctx.tEnd; t += WARN + LIVE + 1.4 + rng() * 1.8) this.cycles.push(t);
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3, y: FLOOR + 0.1 }); },

  update(ctx, dt, t) {
    const tt = Math.max(0, t);
    for (const r of this.rafts) {
      const x = Math.sin(tt * r.fx + r.px) * Math.min(r.ax, HALF - r.s / 2 - 0.3);
      const z = Math.sin(tt * r.fz + r.pz) * Math.min(r.az, HALF - r.s / 2 - 0.3);
      const sink = Math.max(0, tt - r.sinkAt);
      r.m.position.set(x, 0.05 - Math.min(2, sink * 0.6), z);
      r.m.rotation.z = Math.sin(tt * 1.3 + r.px) * 0.03;
    }
    let st = 0;
    for (const c of this.cycles) { const a = t - c; if (a >= 0 && a < WARN) st = 1; else if (a >= WARN && a < WARN + LIVE) st = 2; }
    if (st === 2 && this.prev !== 2) ctx.sfx.zap();
    if (st === 1 && this.prev !== 1) ctx.sfx.alarm();
    this.prev = st;
    this.waterMat.emissiveIntensity = st === 1 ? (Math.random() < 0.3 ? 0.5 : 0) : st === 2 ? 0.6 + Math.random() * 0.8 : 0;
    this.light.intensity = st === 2 ? 30 + Math.random() * 40 : 0;
    if (!localActive(ctx)) return;
    // 물에 닿아 있으면(발이 수면 아래) 감전
    if (st === 2 && ctx.local.pos.y < WATER - 0.05) { ctx.fx.sparks(ctx.local.pos.clone().setY(0.2)); ctx.kill('감전'); }
  },
};
