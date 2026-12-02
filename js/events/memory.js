// 기억 격자: 잠깐 밝혀진 칸을 기억하라. 불이 꺼진 뒤 나머지 칸은 떨어진다.
import * as THREE from 'three';
import { spawnCircle } from './common.js';

const N = 5; const STEP = 2.9; const SIZE = 2.6;
const DARK = 2.8, DROP = 1.8, RISE = 0.8, REST = 0.8;

export default {
  killY: -8,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x060607, density: 0.04, ambient: 0x22222a });
    this.tiles = [];
    const half = ((N - 1) * STEP) / 2;
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const m = mat.tile.clone(); m.emissive = new THREE.Color(0xd8f0c0); m.emissiveIntensity = 0;
      const mesh = world.box(ix * STEP - half, -0.25, iz * STEP - half, SIZE, 0.5, SIZE, m, { dynamic: true, uv: 0 });
      this.tiles.push({ mesh, m });
    }
    this.rounds = [];
    let t = 2; let k = 0;
    while (t < ctx.tEnd) {
      const show = Math.max(0.9, 2.0 - k * 0.18);
      const safeN = Math.max(2, 7 - k);
      const idx = [...Array(N * N).keys()].sort(() => rng() - 0.5).slice(0, safeN);
      this.rounds.push({ t, show, safe: new Set(idx) });
      t += show + DARK + DROP + RISE + REST; k++;
    }
    world.lamp(0, 9, 0, 0xffc8a0, 30, 30, { flicker: 0.3, shadow: true });
    const pit = new THREE.PointLight(0x601010, 30, 40); pit.position.set(0, -12, 0); world.root.add(pit);
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3, y: 0.2 }); },

  update(ctx, dt, t) {
    let r = null; for (const x of this.rounds) if (x.t <= t) r = x;
    this.tiles.forEach((tile, i) => {
      let glow = 0, drop = 0;
      if (r) {
        const a = t - r.t;
        if (a < r.show && r.safe.has(i)) glow = 1.2;
        const d0 = r.show + DARK;
        if (!r.safe.has(i)) {
          if (a >= d0 && a < d0 + DROP) drop = Math.min(1, (a - d0) / 0.3);
          else if (a >= d0 + DROP && a < d0 + DROP + RISE) drop = 1 - (a - d0 - DROP) / RISE;
        }
        if (a >= d0 - 0.6 && a < d0 && Math.random() < 0.15) glow = 0.05;
        if (a >= d0 && !r.dropped) { r.dropped = true; ctx.sfx.thud(); }
        if (a >= 0 && !r.shown) { r.shown = true; ctx.sfx.beep(1200); }
      }
      tile.m.emissiveIntensity = glow;
      tile.mesh.position.y = -0.25 - drop * 10;
      tile.mesh.userData.collider.enabled = drop < 0.4;
    });
  },
};
