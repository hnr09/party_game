// 탐조등: 빛에 오래 잡히면 사격당한다. 엄폐물 그림자를 따라 철문까지.
import * as THREE from 'three';
import { spawnRow, localActive, sign } from './common.js';

const LEN = 80; const W = 40; const CATCH = 0.35;

export default {
  view: 'top', topView: { dist: 24, pitch: -1.36, yaw: 0 },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x05060a, density: 0.02, ambient: 0x1c2230, ambientI: 0.4, hemi: 0x1a2030 });
    world.floor(0, LEN / 2, W, LEN + 10, mat.dirt, 0, 1, { uv: 0.12 });
    world.box(-W / 2 - 0.5, 3, LEN / 2, 1, 6, LEN + 10, mat.concrete, { uv: 0.15 });
    world.box(W / 2 + 0.5, 3, LEN / 2, 1, 6, LEN + 10, mat.concrete, { uv: 0.15 });
    world.box(0, 3, -4.5, W, 6, 1, mat.concrete);
    // 철조망 담 + 철문
    world.box(-12, 2, LEN + 4, 16, 4, 0.3, mat.rust);
    world.box(12, 2, LEN + 4, 16, 4, 0.3, mat.rust);
    sign(ctx, '철문', 0, 3.6, LEN + 3.8, Math.PI, { w: 2, h: 0.6, color: '#6aa05a' });
    world.lamp(0, 3, LEN + 3, 0x6aff7a, 6, 8, { flicker: 0.2 });
    // 엄폐물
    this.covers = [];
    for (let i = 0; i < 46; i++) {
      const x = (rng() - 0.5) * (W - 4), z = 6 + rng() * (LEN - 10);
      const h = 1.2 + rng() * 1.6;
      world.box(x, h / 2, z, 1.2 + rng() * 2.5, h, 1 + rng() * 2, rng() < 0.5 ? mat.concrete : mat.rust);
    }
    // 탐조등 탑 3개
    this.lights = [];
    for (const [k, x] of [[0, -16], [1, 0], [2, 16]]) {
      const z = LEN + 8;
      world.box(x, 5, z, 1.5, 10, 1.5, mat.rust);
      const s = world.spot(x, 11, z, x, 0, 40, 0xf4f0e0, 500, 0.12, 140, true);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      cone.position.set(x, 11, z); world.root.add(cone);
      this.lights.push({ s, cone, x, z, ph: rng() * 10, sp: 0.4 + rng() * 0.25, k });
    }
    this.exposure = 0;
  },
  spawn(ctx, i, n) { return spawnRow(i, n, { z: -2, spacing: 1.4 }); },

  target(L, t) {
    return new THREE.Vector3(Math.sin(t * L.sp + L.ph) * 17, 0, 40 + Math.sin(t * L.sp * 0.7 + L.ph * 2) * 34);
  },

  update(ctx, dt, t) {
    let lit = false;
    const p = ctx.local.pos;
    const chest = p.clone(); chest.y += 1;
    for (const L of this.lights) {
      const tg = this.target(L, Math.max(0, t));
      L.s.target.position.copy(tg);
      const from = L.s.position;
      const d = tg.clone().sub(from); const len = d.length();
      // 원뿔: 꼭짓점이 원점, 밑면이 +Z. lookAt은 +Z를 목표로 향하게 한다
      L.cone.scale.set(len * Math.tan(0.12), len * Math.tan(0.12), len);
      L.cone.lookAt(tg);
      // 판정: 빛 반경 안 + 시야 차단 없음
      if (Math.hypot(p.x - tg.x, p.z - tg.z) < 3.8) {
        const dir = chest.clone().sub(from); const dl = dir.length(); dir.normalize();
        const ray = new THREE.Ray(from, dir); const hit = new THREE.Vector3(); let block = false;
        for (const c of ctx.world.colliders) if (ray.intersectBox(c.box, hit) && hit.distanceTo(from) < dl - 0.5) { block = true; break; }
        if (!block) lit = true;
      }
    }
    if (!localActive(ctx)) return;
    this.exposure = lit ? this.exposure + dt : Math.max(0, this.exposure - dt * 0.6);
    if (lit && Math.random() < dt * 6) ctx.sfx.beep(2000, 0.5);
    ctx.meter('발각', this.exposure / CATCH, this.exposure > 0 ? '#b3392f' : '#6aa05a');
    if (this.exposure >= CATCH) {
      ctx.sfx.gunshot(); ctx.fx.tracer(new THREE.Vector3(0, 11, LEN + 8), chest);
      ctx.kill('탐조등에 발각 — 사살');
    }
    if (p.z > LEN + 2) ctx.finish();
  },
};
