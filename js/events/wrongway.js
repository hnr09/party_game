// 역행 컨베이어: 분쇄기 쪽으로 흐르는 벨트를 거슬러 버틴다. 화물이 밀고 내려온다.
import * as THREE from 'three';
import { spawnRow, localActive, sign } from './common.js';

const LEN = 44; const W = 10;
const speed = (t) => 3 + Math.max(0, t) * 0.06;
const travel = (t) => 3 * t + 0.03 * t * t; // speed의 적분

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0806, density: 0.04, ambient: 0x30261e });
    this.beltMat = mat.grate.clone(); this.beltMat.map = mat.tex.grate.clone(); this.beltMat.map.needsUpdate = true;
    this.beltMat.map.repeat.set(W / 2, LEN / 2);
    this.belt = world.box(0, -0.5, LEN / 2, W, 1, LEN, this.beltMat, { uv: 0, conveyor: new THREE.Vector3(0, 0, -speed(0)) });
    world.box(-W / 2 - 0.4, 1.5, LEN / 2, 0.8, 3, LEN + 2, mat.hazard);
    world.box(W / 2 + 0.4, 1.5, LEN / 2, 0.8, 3, LEN + 2, mat.hazard);
    world.box(0, 3, LEN + 1, W + 2, 6, 1, mat.rust);
    sign(ctx, '역류 금지', 0, 4.5, LEN + 0.45, Math.PI, { w: 4, h: 0.8 });
    // 분쇄기 구덩이
    this.rollers = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, W, 10).rotateZ(Math.PI / 2), mat.rust);
      r.position.set(0, -0.6, -0.6 - i * 0.9); world.root.add(r); this.rollers.push(r);
      for (let k = 0; k < 10; k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.08), mat.metal);
        s.position.set(-W / 2 + 0.5 + k, 0.5, 0); r.add(s);
      }
    }
    const red = new THREE.PointLight(0xff2010, 30, 12); red.position.set(0, 1, -1.5); world.root.add(red);
    for (let z = 8; z < LEN; z += 12) world.lamp(0, 5.5, z, 0xffb070, 18, 16, { flicker: 0.35, shadow: z === 20 });

    // 화물: 결정적 생성 시각과 레인
    this.crates = [];
    for (let ts = 2; ts < ctx.tEnd; ts += 0.85 + rng() * 1.0) {
      const tall = rng() < 0.3;
      const w = 1.2 + rng() * 1.2, h = tall ? 2.6 : 0.9 + rng() * 0.5;
      const x = -W / 2 + w / 2 + rng() * (W - w);
      const m = world.box(x, h / 2, LEN + 5, w, h, 1.3, tall ? mat.rust : mat.metal, { dynamic: true });
      m.visible = false; m.userData.collider.enabled = false;
      this.crates.push({ ts, m, h });
    }
  },
  spawn(ctx, i, n) { return spawnRow(i, n, { z: 26, spacing: 1.2 }); },

  update(ctx, dt, t) {
    const sp = speed(t);
    if (t >= 0) {
      this.belt.userData.collider.conveyor.set(0, 0, -sp);
      this.beltMat.map.offset.y -= sp * dt / 2;
      for (const r of this.rollers) r.rotation.x -= dt * sp * 2;
    } else this.belt.userData.collider.conveyor.set(0, 0, 0);
    for (const c of this.crates) {
      const z = LEN - 0.7 - (travel(t) - travel(c.ts));
      const active = t >= c.ts && z > -2;
      c.m.visible = active; c.m.userData.collider.enabled = active;
      c.m.position.z = active ? z : LEN + 5;
      c.m.position.y = active && z < 0 ? c.h / 2 + z * 1.5 : c.h / 2;
    }
    if (!localActive(ctx)) return;
    if (ctx.local.pos.z < 0.3) ctx.kill('분쇄기');
  },
};
