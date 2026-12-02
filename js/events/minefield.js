// 지뢰 회랑: 탐지기 신호음으로 지뢰를 피해 회랑 끝까지. 한 번 밟으면 다리를 잃고 기어간다. 뒤에서 분쇄기가 온다.
import * as THREE from 'three';
import { sign, spawnRow, localActive, clutter } from './common.js';

const LEN = 120; const W = 10;
const harvesterZ = (t) => -5 + Math.max(0, t - 4) * 1.45;

export default {
  view: 'top', topView: { dist: 13, pitch: -1.05, yaw: 0 },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0b0907, density: 0.04, ambient: 0x2b2420, ambientI: 0.5 });
    world.floor(0, LEN / 2 - 5, W, LEN + 14, mat.dirt, 0, 1, { uv: 0.15 });
    world.box(-W / 2 - 0.5, 3, LEN / 2 - 5, 1, 6, LEN + 14, mat.concrete, { uv: 0.15 });
    world.box(W / 2 + 0.5, 3, LEN / 2 - 5, 1, 6, LEN + 14, mat.concrete, { uv: 0.15 });
    world.box(0, 3, LEN + 2.5, W + 2, 6, 1, mat.rust);
    for (let z = 5; z < LEN; z += 14) world.lamp(z % 28 ? -4.5 : 4.5, 4.5, z, 0xffa860, 14, 15, { flicker: 0.4 });
    world.lamp(0, 4, LEN - 1, 0x6aff7a, 12, 12, { flicker: 0.1 });
    sign(ctx, '출구', 0, 4, LEN + 1.95, Math.PI, { w: 2, h: 0.7, color: '#6aa05a' });
    clutter(ctx, { x0: -4.5, x1: 4.5, z0: 4, z1: LEN - 4, count: 22, chains: false });

    // 지뢰 배치 (결정적)
    this.mines = [];
    const geo = new THREE.CylinderGeometry(0.22, 0.25, 0.06, 10);
    for (let z = 6; z < LEN - 4; z += 1.5) {
      for (let x = -W / 2 + 0.8; x < W / 2 - 0.4; x += 1.5) {
        if (rng() < 0.5) {
          const p = new THREE.Vector3(x + (rng() - 0.5) * 0.8, 0, z + (rng() - 0.5) * 0.8);
          const m = new THREE.Mesh(geo, mat.dark); m.position.copy(p); m.position.y = 0.0; // 흙에 거의 묻혀 있다
          world.root.add(m);
          this.mines.push({ p, m, gone: false });
        }
      }
    }
    // 분쇄기
    this.harv = new THREE.Group(); world.root.add(this.harv);
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, 5, 2.5), mat.rust); body.position.set(0, 2.8, -1.5); this.harv.add(body);
    this.drums = [];
    for (let i = 0; i < 2; i++) {
      const drum = new THREE.Group(); drum.position.set(0, 0.7 + i * 1.5, 0.4); this.harv.add(drum);
      drum.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, W - 0.2, 12).rotateZ(Math.PI / 2), mat.metal));
      for (let k = 0; k < 24; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.15), mat.rust);
        const a = (k / 6) * Math.PI * 2; b.position.set(-W / 2 + 0.4 + (k % 12) * 0.8, Math.cos(a) * 0.75, Math.sin(a) * 0.75); b.rotation.x = -a;
        drum.add(b);
      }
      this.drums.push(drum);
    }
    const hl = new THREE.PointLight(0xff3a1a, 30, 14); hl.position.set(0, 4.5, 1); this.harv.add(hl);
    this.beepT = 0; this.goal = LEN - 0.5;
  },

  spawn(ctx, i, n) { return spawnRow(i, n, { z: 1.5, spacing: 1.1, yaw: 0 }); },

  update(ctx, dt, t) {
    const hz = harvesterZ(t);
    this.harv.position.z = hz;
    for (const d of this.drums) d.rotation.x += dt * 9;
    if (t > 0 && Math.random() < dt * 2) ctx.sfx.crush(ctx.vol(this.harv.position) * 0.3);
    if (!localActive(ctx)) return;
    const { local } = ctx;
    // 탐지기
    let best = 99; let bestMine = null;
    for (const m of this.mines) {
      if (m.gone) continue;
      const d = Math.hypot(m.p.x - local.pos.x, m.p.z - local.pos.z);
      if (d < best) { best = d; bestMine = m; }
    }
    const range = 3.2;
    ctx.meter('지뢰 탐지기', 1 - best / range, best < 1.2 ? '#b3392f' : '#c9a13b');
    this.beepT -= dt;
    if (best < range && this.beepT <= 0) { ctx.sfx.beep(900 + (1 - best / range) * 1200, 0.8); this.beepT = THREE.MathUtils.clamp(best * 0.18, 0.06, 0.6); }
    // 밟음
    if (bestMine && best < 0.45 && local.pos.y < 0.4) {
      bestMine.gone = true;
      ctx.send({ k: 'boom', i: this.mines.indexOf(bestMine) });
      if (local.legs) { local.legs = false; ctx.center('다리를 잃었다 — 기어가라', 3); }
      else ctx.kill('지뢰');
    }
    if (local.pos.z < hz + 1.4) ctx.kill('분쇄기에 말려들어감');
    if (local.pos.z > this.goal - 1) ctx.finish();
  },

  onNet(ctx, msg) {
    if (msg.d.k !== 'boom') return;
    const m = this.mines[msg.d.i]; if (!m) return;
    m.gone = true; m.m.visible = false;
    ctx.fx.explosion(m.p.clone());
    ctx.sfx.explosion(ctx.vol(m.p));
    // 범위 피해: 밟은 사람이 아니어도 가까이 있으면 휘말린다
    const { local } = ctx;
    if (msg.id !== ctx.myId && localActive(ctx)) {
      const d = Math.hypot(local.pos.x - m.p.x, local.pos.z - m.p.z);
      if (d < 1.3) ctx.kill('지뢰 폭발에 휘말림');
      else if (d < 2.4) { if (local.legs) { local.legs = false; ctx.center('폭발에 다리를 잃었다 — 기어가라', 3); } else ctx.kill('지뢰 폭발에 휘말림'); }
    }
  },

  // 시체는 밟고 지나갈 수 없다
  onDeath(ctx, id, pos) {
    const b = ctx.world.box(pos.x, 0.25, pos.z, 0.9, 0.5, 1.4, ctx.mat.dark, { cast: false });
    b.visible = false;
  },
};
