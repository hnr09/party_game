// 천장 붕괴: 붉은 그림자 = 낙하 지점. 떨어진 잔해는 잠시 장애물로 남는다.
import * as THREE from 'three';
import { room, spawnCircle, localActive, warnPlate } from './common.js';

const HALF = 13; const CEIL = 10; const WARN = 0.9, FALL = 0.4, STAY = 6;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0807, density: 0.035, ambient: 0x2e2621 });
    room(ctx, { w: HALF * 2, d: HALF * 2, h: CEIL, floor: 'tile', wall: 'concrete', ceiling: true });
    for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) world.box(x, CEIL / 2, z, 0.9, CEIL, 0.9, mat.concrete);
    this.drops = [];
    for (let t = 1.5; t < ctx.tEnd; t += Math.max(0.12, 0.7 - t * 0.012)) {
      const s = 1.4 + rng() * 1.8;
      const x = (rng() - 0.5) * (HALF * 2 - s), z = (rng() - 0.5) * (HALF * 2 - s);
      const m = world.box(x, CEIL + 3, z, s, s * 0.7, s, rng() < 0.5 ? mat.concrete : mat.rust, { dynamic: true });
      m.rotation.set(rng() * 0.3, rng() * 3, rng() * 0.3);
      m.visible = false; m.userData.collider.enabled = false;
      const plate = warnPlate(ctx, x, 0, z, s, s);
      this.drops.push({ t, x, z, s, m, plate, h: s * 0.7 });
    }
    world.lamp(0, CEIL - 1, 0, 0xffb070, 40, 40, { flicker: 0.5, shadow: true });
    world.lamp(-9, 4, 9, 0xff4020, 10, 14, { flicker: 0.7 });
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 3 }); },

  update(ctx, dt, t) {
    const p = ctx.local.pos;
    for (const d of this.drops) {
      const a = t - d.t;
      if (a < 0 || a > WARN + FALL + STAY + 1) { d.m.visible = false; d.m.userData.collider.enabled = false; d.plate.material.opacity = 0; continue; }
      d.plate.material.opacity = a < WARN + FALL ? 0.15 + 0.5 * (a / (WARN + FALL)) : 0;
      if (a < WARN) { d.m.visible = false; continue; }
      d.m.visible = true;
      if (a < WARN + FALL) {
        const k = (a - WARN) / FALL;
        d.m.position.y = CEIL - (CEIL - d.h / 2) * k * k;
      } else if (a < WARN + FALL + STAY) {
        d.m.position.y = d.h / 2;
        if (!d.landed) {
          d.landed = true;
          ctx.sfx.thud(ctx.vol(d.m.position)); ctx.fx.burst(d.m.position.clone(), { n: 12, color: 0x5a554e, size: 0.15, speed: 5 });
          if (localActive(ctx) && Math.abs(p.x - d.x) < d.s / 2 + 0.2 && Math.abs(p.z - d.z) < d.s / 2 + 0.2 && p.y < d.h) {
            ctx.kill('잔해에 깔림');
          }
          d.m.userData.collider.enabled = true;
        }
      } else {
        d.m.position.y = d.h / 2 - (a - WARN - FALL - STAY) * d.h;
        d.m.userData.collider.enabled = false;
      }
    }
  },
};
