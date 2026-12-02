// 필터: 구멍 뚫린 벽이 밀려온다. 구멍 안에 몸을 맞춰야 한다. 낮은 구멍은 웅크린다.
import * as THREE from 'three';
import { spawnRow, localActive, playerBox } from './common.js';

const W = 12; const H = 4; const START = 60; const END = -6;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x07070a, density: 0.035, ambient: 0x262630 });
    world.floor(0, 25, W, 70, mat.concrete, 0, 1, { uv: 0.25 });
    world.box(-W / 2 - 0.4, 2.5, 25, 0.8, 5, 70, mat.hazard, { uv: 0.5 });
    world.box(W / 2 + 0.4, 2.5, 25, 0.8, 5, 70, mat.hazard, { uv: 0.5 });
    for (let z = 0; z < 50; z += 12) world.lamp(0, 6, z, 0xd8e0ff, 16, 20, { flicker: 0.3 });
    this.walls = [];
    let t = 3;
    while (t < ctx.tEnd) {
      const sp = 6.5 + t * 0.1;
      const holes = [];
      const n = 1 + Math.floor(rng() * 3);
      const slots = [...Array(7).keys()].sort(() => rng() - 0.5).slice(0, n).sort((a, b) => a - b);
      for (const s of slots) {
        const crouch = rng() < 0.5 + t * 0.005;
        holes.push({ x0: -W / 2 + 0.3 + s * 1.65, x1: -W / 2 + 0.3 + s * 1.65 + 1.35, h: crouch ? 1.25 : 2.1 });
      }
      // 벽 메시: 구멍 주위를 막는 조각들
      const g = new THREE.Group(); world.root.add(g);
      const wm = mat.rust;
      let x = -W / 2;
      for (const hole of holes) {
        if (hole.x0 > x) { const m = new THREE.Mesh(new THREE.BoxGeometry(hole.x0 - x, H, 0.5), wm); m.position.set((x + hole.x0) / 2, H / 2, 0); g.add(m); }
        const top = new THREE.Mesh(new THREE.BoxGeometry(hole.x1 - hole.x0, H - hole.h, 0.5), wm);
        top.position.set((hole.x0 + hole.x1) / 2, hole.h + (H - hole.h) / 2, 0); g.add(top);
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(hole.x1 - hole.x0, 0.05), hole.h < 2 ? mat.glowYellow : mat.glowWhite);
        glow.position.set((hole.x0 + hole.x1) / 2, hole.h - 0.03, -0.26); glow.rotation.y = Math.PI; g.add(glow);
        x = hole.x1;
      }
      if (x < W / 2) { const m = new THREE.Mesh(new THREE.BoxGeometry(W / 2 - x, H, 0.5), wm); m.position.set((x + W / 2) / 2, H / 2, 0); g.add(m); }
      g.traverse((o) => { o.castShadow = true; });
      g.visible = false;
      this.walls.push({ t, sp, holes, g, lastZ: START });
      t += (START - END) / sp * 0.32 + 0.8;
    }
  },
  spawn(ctx, i, n) { return spawnRow(i, n, { z: 14, spacing: 1.3 }); },

  update(ctx, dt, t) {
    for (const w of this.walls) {
      const z = START - (t - w.t) * w.sp;
      const active = t >= w.t && z > END;
      w.g.visible = active; w.g.position.z = z;
      if (!active) { w.lastZ = z; continue; }
      if (!w.warned && z < 40) { w.warned = true; ctx.sfx.creak(); }
      if (localActive(ctx)) {
        const pz = ctx.local.pos.z;
        if (w.lastZ >= pz - 0.25 && z < pz + 0.25) {
          const b = playerBox(ctx, 0.02);
          const ok = w.holes.some((h) => b.min.x >= h.x0 - 0.05 && b.max.x <= h.x1 + 0.05 && b.max.y <= h.h + 0.02);
          if (!ok) { ctx.sfx.crush(); ctx.kill('벽에 짓눌림'); }
        }
      }
      w.lastZ = z;
    }
  },
};
