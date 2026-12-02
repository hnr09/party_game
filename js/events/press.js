// 유압 프레스: 경고등이 켜진 칸에 프레스가 떨어진다.
import * as THREE from 'three';
import { room, spawnCircle, localActive, warnPlate } from './common.js';

const N = 6; const CELL = 4; const TOP = 8;
const WARN = 0.95, SLAM = 0.15, HOLD = 0.6, RISE = 1.0;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080605, density: 0.035, ambient: 0x2d2520 });
    room(ctx, { w: N * CELL, d: N * CELL, h: TOP + 2, floor: 'metal', wall: 'concrete' });
    this.cells = [];
    const half = (N * CELL) / 2 - CELL / 2;
    for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
      const x = ix * CELL - half, z = iz * CELL - half;
      const head = new THREE.Mesh(new THREE.BoxGeometry(CELL - 0.15, 1.2, CELL - 0.15), mat.rust);
      head.position.set(x, TOP, z); head.castShadow = true; world.root.add(head);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 8), mat.metal); rod.position.y = 4.4; head.add(rod);
      const plate = warnPlate(ctx, x, 0, z, CELL - 0.3, CELL - 0.3);
      this.cells.push({ x, z, head, plate });
    }
    this.hits = [];
    for (let t = 2.5; t < ctx.tEnd; t += Math.max(1.1, 2.4 - t * 0.03)) {
      const count = 5 + Math.floor(t / 4);
      for (let k = 0; k < count; k++) this.hits.push({ t, i: Math.floor(rng() * this.cells.length) });
    }
    world.lamp(0, TOP + 1.2, 0, 0xffb070, 40, 40, { flicker: 0.3, shadow: true, bulb: false });
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 4 }); },

  update(ctx, dt, t) {
    const y = new Array(this.cells.length).fill(TOP); const w = new Array(this.cells.length).fill(0);
    for (const h of this.hits) {
      const a = t - h.t; if (a < 0 || a > WARN + SLAM + HOLD + RISE) continue;
      let yy = TOP;
      if (a < WARN) { yy = TOP - a * 0.3; w[h.i] = Math.max(w[h.i], 0.25 + 0.45 * (Math.sin(a * 18) > 0 ? 1 : 0)); }
      else if (a < WARN + SLAM) yy = TOP - (TOP - 0.6) * ((a - WARN) / SLAM);
      else if (a < WARN + SLAM + HOLD) { yy = 0.6; if (!h.boom) { h.boom = true; ctx.sfx.crush(ctx.vol(this.cells[h.i].head.position)); } }
      else yy = 0.6 + (TOP - 0.6) * ((a - WARN - SLAM - HOLD) / RISE);
      y[h.i] = Math.min(y[h.i], yy);
    }
    const p = ctx.local.pos;
    this.cells.forEach((c, i) => {
      c.head.position.y = y[i]; c.plate.material.opacity = w[i];
      if (localActive(ctx) && y[i] - 0.6 < p.y + ctx.local.height && Math.abs(p.x - c.x) < CELL / 2 && Math.abs(p.z - c.z) < CELL / 2 && y[i] < TOP - 1) {
        ctx.kill('압착됨');
      }
    });
  },
};
