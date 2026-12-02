// 척추 분쇄기: 천장이 내려온다. 노란 경고 = 웅크리기, 붉은 경고 = 바닥 홈 안으로.
import * as THREE from 'three';
import { spawnCircle, localActive } from './common.js';

const N = 10; const CELL = 2; const PIT = 1.2; const UP = 7;
const WARN = 1.4, DOWN = 0.3, HOLD = 1.0, RISEUP = 1.4;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070605, density: 0.04, ambient: 0x2a231e });
    const half = (N * CELL) / 2;
    // 바닥: 칸 단위 박스, 일부는 홈(낮은 바닥)
    const pits = new Set();
    while (pits.size < 10) {
      const i = Math.floor(rng() * N * N);
      const ix = i % N, iz = Math.floor(i / N);
      if (Math.abs(ix - 4.5) < 1.5 && Math.abs(iz - 4.5) < 1.5) continue;
      pits.add(i);
    }
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const x = ix * CELL - half + CELL / 2, z = iz * CELL - half + CELL / 2;
      if (pits.has(iz * N + ix)) {
        world.box(x, -PIT - 0.5, z, CELL, 1, CELL, mat.dark);
        world.box(x, -PIT + 0.02, z, CELL - 0.3, 0.02, CELL - 0.3, mat.hazard, { collide: false });
      } else world.box(x, -0.5, z, CELL, 1, CELL, mat.concrete, { uv: 0.5 });
    }
    for (const [x, z, w, d] of [[0, -half - 0.3, N * CELL + 1.2, 0.6], [0, half + 0.3, N * CELL + 1.2, 0.6], [-half - 0.3, 0, 0.6, N * CELL], [half + 0.3, 0, 0.6, N * CELL]]) {
      world.box(x, UP / 2, z, w, UP + 2, d, mat.concrete);
    }
    // 천장 (충돌 없음, 판정은 코드로)
    this.ceil = new THREE.Mesh(new THREE.BoxGeometry(N * CELL, 1, N * CELL), mat.rust);
    this.ceil.position.y = UP + 0.5; this.ceil.castShadow = true; world.root.add(this.ceil);
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 5), mat.metal);
      s.position.set((rng() - 0.5) * N * CELL, -0.7, (rng() - 0.5) * N * CELL); s.rotation.x = Math.PI; this.ceil.add(s);
    }
    this.lightY = world.lamp(0, 0.8, 0, 0xffc23a, 0, 30, { bulb: false, flicker: 0 });
    this.lightR = world.lamp(0, 0.8, 0, 0xff2010, 0, 30, { bulb: false, flicker: 0 });
    for (const [x, z] of [[-half + 0.5, -half + 0.5], [half - 0.5, half - 0.5]]) world.lamp(x, 3, z, 0xffb070, 10, 16, { flicker: 0.5 });
    this.slams = [];
    for (let t = 3; t < ctx.tEnd; t += WARN + DOWN + HOLD + RISEUP + 0.3 + rng() * 0.9) {
      this.slams.push({ t, red: rng() < 0.55 });
    }
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 2 }); },

  update(ctx, dt, t) {
    let bottom = UP; let wy = 0, wr = 0;
    for (const s of this.slams) {
      const a = t - s.t; if (a < 0 || a > WARN + DOWN + HOLD + RISEUP) continue;
      const low = s.red ? 0.7 : 1.25;
      if (a < WARN) { const f = Math.sin(a * 14) > 0 ? 1 : 0.2; if (s.red) wr = f; else wy = f; if (!s.al) { s.al = true; ctx.sfx.alarm(); } }
      else if (a < WARN + DOWN) bottom = UP - (UP - low) * ((a - WARN) / DOWN);
      else if (a < WARN + DOWN + HOLD) { bottom = low; if (!s.hit) { s.hit = true; ctx.sfx.crush(); } }
      else bottom = low + (UP - low) * ((a - WARN - DOWN - HOLD) / RISEUP);
    }
    this.ceil.position.y = bottom + 0.5;
    this.lightY.intensity = wy * 40; this.lightR.intensity = wr * 50;
    // 붉은 경고 때는 홈 안의 사람만 산다
    if (localActive(ctx) && bottom < ctx.local.pos.y + ctx.local.height - 0.02 && bottom < UP - 0.5) {
      ctx.kill('천장에 짓눌림');
    }
  },
};
