// 소각로: 달아오르는 격자 칸에서 곧 화염이 솟는다.
import * as THREE from 'three';
import { localActive, spawnCircle } from './common.js';

const N = 10; const CELL = 2; const WARN = 0.85, BURN = 1.0;

const PATTERNS = [
  (x, z, r) => x % 2 === r % 2,                       // 세로줄
  (x, z, r) => z % 2 === r % 2,                       // 가로줄
  (x, z, r) => (x + z) % 2 === r % 2,                 // 체크
  (x, z) => Math.max(Math.abs(x - 4.5), Math.abs(z - 4.5)) > 2.5, // 바깥 고리
  (x, z) => Math.max(Math.abs(x - 4.5), Math.abs(z - 4.5)) < 2.6, // 안쪽
  (x, z, r) => Math.floor(x / 2) % 2 === r % 2,       // 굵은 세로
  (x, z, r) => ((x + z * 3 + r) % 4) !== 0,           // 거의 전부
  (x, z, r) => Math.abs(x - z) > 1 + (r % 2) && Math.abs(x + z - 9) > 1, // 십자 대각
];

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0b0705, density: 0.035, ambient: 0x3a2618 });
    const half = (N * CELL) / 2;
    this.cells = [];
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const m = mat.grate.clone(); m.emissive = new THREE.Color(0xff4a10); m.emissiveIntensity = 0;
      const x = ix * CELL - half + CELL / 2, z = iz * CELL - half + CELL / 2;
      world.box(x, -0.25, z, CELL - 0.04, 0.5, CELL - 0.04, m, { uv: 0 });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.8, 3, 7), new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.position.set(x, 1.5, z); flame.visible = false; world.root.add(flame);
      this.cells.push({ ix, iz, m, flame });
    }
    for (const [x, z, w, d] of [[0, -half - 0.3, N * CELL + 1.2, 0.6], [0, half + 0.3, N * CELL + 1.2, 0.6], [-half - 0.3, 0, 0.6, N * CELL], [half + 0.3, 0, 0.6, N * CELL]]) world.box(x, 3, z, w, 6, d, mat.rust);
    world.box(0, 6.3, 0, N * CELL + 1.2, 0.6, N * CELL + 1.2, mat.dark, { cast: false });
    this.glow = new THREE.PointLight(0xff5010, 0, 30); this.glow.position.set(0, 2, 0); world.root.add(this.glow);
    world.lamp(0, 5.5, 0, 0xffa060, 15, 25, { flicker: 0.4 });
    this.waves = [];
    for (let t = 2.5; t < ctx.tEnd; t += Math.max(1.5, 2.6 - t * 0.022) + 0.1) {
      this.waves.push({ t, p: Math.floor(rng() * PATTERNS.length), r: Math.floor(rng() * 4) });
    }
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3 }); },

  update(ctx, dt, t) {
    const state = new Array(this.cells.length).fill(0);
    for (const w of this.waves) {
      const a = t - w.t; if (a < 0 || a > WARN + BURN) continue;
      const f = PATTERNS[w.p];
      this.cells.forEach((c, i) => { if (f(c.ix, c.iz, w.r)) state[i] = Math.max(state[i], a < WARN ? 1 : 2); });
      if (a >= WARN && !w.s) { w.s = true; ctx.sfx.fire(0.9); }
    }
    let burning = 0;
    this.cells.forEach((c, i) => {
      c.m.emissiveIntensity = state[i] === 1 ? 0.4 + 0.4 * Math.sin(t * 20) : state[i] === 2 ? 1.5 : 0;
      c.flame.visible = state[i] === 2;
      if (state[i] === 2) { burning++; c.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1); }
    });
    this.glow.intensity = burning * 1.2;
    if (!localActive(ctx)) return;
    const p = ctx.local.pos;
    const ix = Math.floor((p.x + (N * CELL) / 2) / CELL), iz = Math.floor((p.z + (N * CELL) / 2) / CELL);
    const i = ix * N + iz;
    if (ix >= 0 && ix < N && iz >= 0 && iz < N && state[i] === 2 && p.y < 2.5) ctx.kill('소각됨');
  },
};
