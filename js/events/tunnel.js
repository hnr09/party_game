// 환기 터널: 낮은 빔(점프), 높은 빔(웅크리기), 전면 빔(꺼질 때까지 대기)
import * as THREE from 'three';
import { spawnRow, localActive, playerBox, sign } from './common.js';

const LEN = 150; const W = 6; const H = 4;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x050606, density: 0.05, ambient: 0x1f2526, ambientI: 0.45 });
    world.floor(0, LEN / 2, W, LEN + 6, mat.grate, 0, 1, { uv: 0.5 });
    world.box(-W / 2 - 0.3, H / 2, LEN / 2, 0.6, H, LEN + 6, mat.metal, { uv: 0.3 });
    world.box(W / 2 + 0.3, H / 2, LEN / 2, 0.6, H, LEN + 6, mat.metal, { uv: 0.3 });
    world.box(0, H + 0.3, LEN / 2, W + 1, 0.6, LEN + 6, mat.dark, { cast: false });
    world.box(0, H / 2, -3.3, W, H, 0.6, mat.rust);
    world.box(0, H / 2, LEN + 3.3, W, H, 0.6, mat.rust);
    sign(ctx, '배기구', 0, 3, LEN + 2.95, Math.PI, { w: 2.5, h: 0.6, color: '#6aa05a' });
    // 터널 링 + 환풍기
    for (let z = 4; z < LEN; z += 8) {
      world.box(-W / 2 + 0.1, H / 2, z, 0.2, H, 0.4, mat.rust, { collide: false });
      world.box(W / 2 - 0.1, H / 2, z, 0.2, H, 0.4, mat.rust, { collide: false });
      world.box(0, H - 0.1, z, W, 0.2, 0.4, mat.rust, { collide: false });
      if (z % 24 === 4) world.lamp(0, H - 0.4, z, 0x9fc0b0, 8, 10, { flicker: 0.5 });
    }
    this.gates = [];
    const beamMatOn = new THREE.MeshBasicMaterial({ color: 0xff2414 });
    this.onMat = beamMatOn; this.warnMat = new THREE.MeshBasicMaterial({ color: 0xffc030, transparent: true, opacity: 0.6 });
    for (let z = 10; z < LEN - 6; z += 6.5 + rng() * 3) {
      const r = rng();
      const type = r < 0.35 ? 'low' : r < 0.7 ? 'high' : 'full';
      const g = { z, type, period: 3.2 + rng() * 1.2, phase: rng() * 5, beams: [] };
      const ys = type === 'low' ? [0.35] : type === 'high' ? [1.3, 1.95] : [0.3, 0.8, 1.3, 1.8, 2.3, 2.8, 3.3];
      for (const y of ys) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, 0.06), beamMatOn); b.position.set(0, y, z); world.root.add(b); g.beams.push(b);
      }
      const l = new THREE.PointLight(0xff2010, 4, 6); l.position.set(0, 1.5, z); world.root.add(l); g.light = l;
      // 빔 발신기
      world.box(-W / 2 + 0.15, H / 2, z, 0.3, H, 0.3, mat.dark, { collide: false });
      world.box(W / 2 - 0.15, H / 2, z, 0.3, H, 0.3, mat.dark, { collide: false });
      this.gates.push(g);
    }
  },
  spawn(ctx, i, n) { return spawnRow(i, n, { z: 0, spacing: 0.7, axis: 'x' }); },

  // 전면 빔: 켜짐(period-OFF) → 꺼짐(OFF초, 확실히 꺼짐). 켜지기 0.4초 전에 노란 경고
  on(g, t) {
    if (g.type !== 'full') return true;
    const OFF = 1.4; const u = (t + g.phase) % g.period;
    return u < g.period - OFF;
  },
  warn(g, t) {
    if (g.type !== 'full') return false;
    const u = (t + g.phase) % g.period;
    return u > g.period - 0.4;
  },

  update(ctx, dt, t) {
    for (const g of this.gates) {
      const tt = Math.max(0, t);
      const on = this.on(g, tt), warn = !on && this.warn(g, tt);
      for (const b of g.beams) { b.visible = on || warn; b.material = warn ? this.warnMat : this.onMat; }
      g.light.color.setHex(warn ? 0xffc030 : 0xff2010);
      g.light.intensity = on ? 4 : warn ? 2 : 0;
    }
    if (!localActive(ctx)) return;
    const pb = playerBox(ctx, 0.05);
    for (const g of this.gates) {
      if (Math.abs(ctx.local.pos.z - g.z) > 0.5 || !this.on(g, t)) continue;
      for (const b of g.beams) {
        if (b.position.y > pb.min.y && b.position.y < pb.max.y && Math.abs(ctx.local.pos.z - g.z) < 0.35) {
          ctx.fx.sparks(ctx.local.pos.clone().setY(b.position.y), 0xff4020);
          ctx.sfx.zap(); ctx.kill('레이저에 절단됨');
          return;
        }
      }
    }
    if (ctx.local.pos.z > LEN - 0.5) ctx.finish();
  },
};
