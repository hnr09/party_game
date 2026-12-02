// 감시자: 눈이 붉을 때 움직이면 사살. 초록일 때만 전진.
import * as THREE from 'three';
import { spawnRow, localActive, clutter } from './common.js';

const LEN = 70; const W = 30;

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0908, density: 0.022, ambient: 0x2a2520 });
    world.floor(0, LEN / 2, W, LEN + 12, mat.dirt, 0, 1, { uv: 0.12 });
    world.box(-W / 2 - 0.5, 4, LEN / 2, 1, 8, LEN + 12, mat.concrete, { uv: 0.15 });
    world.box(W / 2 + 0.5, 4, LEN / 2, 1, 8, LEN + 12, mat.concrete, { uv: 0.15 });
    world.box(0, 4, -5.5, W, 8, 1, mat.concrete);
    world.box(0, 6, LEN + 6, W, 12, 1, mat.concrete);
    // 결승선
    world.box(0, 0.01, LEN - 2, W, 0.02, 0.3, mat.glowRed, { collide: false });
    // 감시자: 거대한 기계 머리
    this.sent = new THREE.Group(); this.sent.position.set(0, 0, LEN + 3); world.root.add(this.sent);
    const body = new THREE.Mesh(new THREE.BoxGeometry(3, 7, 2), mat.rust); body.position.y = 3.5; this.sent.add(body);
    this.head = new THREE.Group(); this.head.position.y = 8; this.sent.add(this.head);
    this.head.add(new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 2.4), mat.metal));
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x44ff66 });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), this.eyeMat); eye.position.z = -1.25; this.head.add(eye);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.2), mat.dark); back.position.z = 1.25; this.head.add(back);
    this.eyeLight = new THREE.PointLight(0x44ff66, 40, 60); this.eyeLight.position.set(0, 8, LEN + 1); world.root.add(this.eyeLight);
    for (const x of [-6, 6]) { world.box(x, 1.4, LEN + 2, 1, 2.8, 1, mat.dark); world.box(x, 3, LEN + 2, 0.15, 0.15, 1.6, mat.metal); }
    world.lamp(-10, 6, 20, 0xffb070, 12, 20, { flicker: 0.5 });
    world.lamp(10, 6, 45, 0xffb070, 12, 20, { flicker: 0.5 });
    clutter(ctx, { x0: -13, x1: 13, z0: 4, z1: LEN - 6, count: 25, chains: false });
    for (let i = 0; i < 8; i++) world.box((rng() - 0.5) * 24, 0.5, 10 + rng() * 50, 1 + rng(), 1, 1 + rng(), mat.concrete);
    // 단계 일정: green / warn / red
    this.phases = [];
    let t = 0;
    while (t < ctx.tEnd + 10) {
      const g = 1.2 + rng() * 2.8; this.phases.push({ t, k: 'g' }); t += g;
      this.phases.push({ t, k: 'w' }); t += 0.35;
      const r = 2 + rng() * 2; this.phases.push({ t, k: 'r' }); t += r;
    }
    this.cur = null;
  },
  spawn(ctx, i, n) { return spawnRow(i, n, { z: 1.5, spacing: 2 }); },
  // 출발선 뒤 높은 곳에서 감시자를 정면으로 보는 시점 (내가 전진하면 따라온다)
  camera(ctx) {
    const z = THREE.MathUtils.clamp(ctx.local.alive ? ctx.local.pos.z : 10, 1, LEN - 16);
    return { pos: new THREE.Vector3(0, 7.5, Math.max(-4.8, z - 6.5)), look: new THREE.Vector3(0, 1, z + 10), fov: 64 };
  },

  phase(t) { let p = this.phases[0]; for (const x of this.phases) { if (x.t <= t) p = x; else break; } return p; },

  update(ctx, dt, t) {
    const p = t < 0 ? { k: 'g', t: 0 } : this.phase(t);
    const color = p.k === 'g' ? 0x44ff66 : p.k === 'w' ? 0xffc23a : 0xff2010;
    this.eyeMat.color.setHex(color); this.eyeLight.color.setHex(color);
    const targetRot = p.k === 'g' ? Math.PI : 0;
    this.head.rotation.y += (targetRot - this.head.rotation.y) * Math.min(1, dt * 8);
    if (this.cur !== p) {
      this.cur = p;
      if (p.k === 'w') ctx.sfx.alarm();
      if (p.k === 'g') ctx.sfx.tick();
    }
    if (!localActive(ctx)) return;
    const { local } = ctx;
    if (p.k === 'r' && t - p.t > 0.15) {
      const moving = Math.hypot(local.vel.x, local.vel.z) > 0.3 || Math.abs(local.vel.y) > 1.0;
      if (moving) {
        ctx.sfx.gunshot(); ctx.fx.tracer(new THREE.Vector3(0, 8, LEN + 2), local.head);
        ctx.kill('움직임 감지 — 사살');
      }
    }
    if (local.pos.z > LEN - 2) ctx.finish();
  },
};
