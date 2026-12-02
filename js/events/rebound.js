// 도탄 구역: 중앙 포탑이 벽에 튕기는 탄을 쏜다. 탄은 낮게 날아 점프로도 피할 수 있다.
import * as THREE from 'three';
import { room, spawnCircle, localActive } from './common.js';

const HALF = 14.5; const LIFE = 13; const Y = 0.5;
function fold(v) { const L = HALF * 2; let u = (v + HALF) % (2 * L); if (u < 0) u += 2 * L; return (u > L ? 2 * L - u : u) - HALF; }

export default {
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070605, density: 0.03, ambient: 0x2e2620 });
    room(ctx, { w: HALF * 2, d: HALF * 2, h: 3, floor: 'concrete', wall: 'rust', ceiling: false });
    // 포탑
    world.box(0, 0.6, 0, 1.6, 1.2, 1.6, mat.metal);
    this.turret = new THREE.Group(); this.turret.position.set(0, 1.4, 0); world.root.add(this.turret);
    this.turret.add(new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 1), mat.rust));
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4).rotateX(Math.PI / 2), mat.dark); barrel.position.z = 0.9; this.turret.add(barrel);
    world.lamp(0, 7, 0, 0xffb070, 50, 40, { flicker: 0.2, shadow: true, bulb: false });
    // 탄 일정
    this.shells = [];
    let id = 0;
    for (let t = 1.5; t < ctx.tEnd; t += Math.max(0.32, 1.5 - t * 0.03)) {
      const a = rng() * Math.PI * 2; const sp = 7.5 + rng() * 4 + t * 0.06;
      this.shells.push({ t, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, a, id: id++ });
    }
    const geo = new THREE.SphereGeometry(0.28, 10, 8);
    const m = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    this.pool = [];
    for (let i = 0; i < 40; i++) { const s = new THREE.Mesh(geo, m); s.visible = false; world.root.add(s); this.pool.push(s); }
    this.lastFired = -1;
  },
  spawn(ctx, i, n) { return spawnCircle(i, n, { r: 8 }); },

  update(ctx, dt, t) {
    let k = 0;
    const p = ctx.local.pos;
    let hit = false;
    for (const s of this.shells) {
      const age = t - s.t;
      if (age < 0 || age > LIFE) continue;
      if (s.id > this.lastFired) { this.lastFired = s.id; ctx.sfx.gunshot(0.35); this.turret.rotation.y = s.a; }
      const x = fold(s.vx * age), z = fold(s.vz * age);
      const mesh = this.pool[k++ % this.pool.length]; mesh.visible = true; mesh.position.set(x, Y, z);
      if (localActive(ctx) && Math.hypot(p.x - x, p.z - z) < 0.55 && p.y < Y + 0.3) hit = true;
    }
    for (let i = k; i < this.pool.length; i++) this.pool[i].visible = false;
    if (hit) { ctx.sfx.thud(); ctx.kill('도탄에 맞음'); }
  },
};
