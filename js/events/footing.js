// 흔들리는 발판: 붉게 깜빡이는 발판은 곧 떨어진다.
import * as THREE from 'three';
import { spawnCircle } from './common.js';

const N = 8; const STEP = 2.8; const SIZE = 2.65;
const WARN = 0.95, DROP = 1.8, RISE = 0.7;

export default {
  killY: -8,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080707, density: 0.04, ambient: 0x2c2622 });
    this.tiles = [];
    const half = ((N - 1) * STEP) / 2;
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const m = mat.tile.clone(); m.emissive = new THREE.Color(0xff2010); m.emissiveIntensity = 0;
      const mesh = world.box(ix * STEP - half, -0.25, iz * STEP - half, SIZE, 0.5, SIZE, m, { dynamic: true, uv: 0 });
      this.tiles.push({ mesh, m, base: mesh.position.y });
    }
    // 웨이브 일정
    this.waves = [];
    let t = 3;
    while (t < ctx.tEnd) {
      const frac = 0.4 + 0.4 * Math.min(1, t / 50);
      const set = new Set();
      this.tiles.forEach((_, i) => { if (rng() < frac) set.add(i); });
      this.waves.push({ t, set });
      t += Math.max(1.8, 3.4 - t * 0.03) + WARN + DROP;
    }
    world.lamp(0, 10, 0, 0xffc080, 45, 40, { flicker: 0.25, shadow: true });
    world.lamp(8, 6, -8, 0xff5030, 10, 18, { flicker: 0.7 });
    // 가장자리 철골
    for (const [x, z] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) world.box(x, 2, z, 0.5, 14, 0.5, mat.rust, { collide: false });
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 4, y: 0.2 }); },

  update(ctx, dt, t) {
    const levels = new Array(this.tiles.length).fill(0); const warn = new Array(this.tiles.length).fill(0);
    for (const w of this.waves) {
      const dtw = t - w.t;
      if (dtw < 0 || dtw > WARN + DROP + RISE) continue;
      for (const i of w.set) {
        if (dtw < WARN) warn[i] = Math.sin(dtw * 20) > 0 ? 1 : 0.2;
        else if (dtw < WARN + DROP) levels[i] = Math.min(1, (dtw - WARN) / 0.35);
        else levels[i] = 1 - (dtw - WARN - DROP) / RISE;
      }
      if (dtw - dt < WARN && dtw >= WARN) ctx.sfx.thud(0.5);
    }
    this.tiles.forEach((tile, i) => {
      tile.mesh.position.y = tile.base - levels[i] * 9;
      tile.m.emissiveIntensity = warn[i] * 1.2;
      tile.mesh.userData.collider.enabled = levels[i] < 0.5;
    });
  },
};
