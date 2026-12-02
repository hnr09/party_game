// 도탄 구역: 중앙 포탑이 벽에 튕기는 탄을 쏜다. 탄은 낮게 날아 점프로도 피할 수 있다.
import * as THREE from 'three';
import { room, spawnCircle, localActive } from './common.js';

const HALF = 14.5; const LIFE = 13; const Y = 0.5;
function fold(v) { const L = HALF * 2; let u = (v + HALF) % (2 * L); if (u < 0) u += 2 * L; return (u > L ? 2 * L - u : u) - HALF; }

export default {
  view: 'top', topView: { dist: 36, pitch: -1.15, yaw: 0, center: [0, 0, 0.5] },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070605, density: 0.03, ambient: 0x2e2620 });
    room(ctx, { w: HALF * 2, d: HALF * 2, h: 3, floor: 'concrete', wall: 'rust', ceiling: false });
    // 동서남북 발사구
    for (const [x, z, w, d] of [[0, -HALF, 2, 0.4], [0, HALF, 2, 0.4], [-HALF, 0, 0.4, 2], [HALF, 0, 0.4, 2]]) world.box(x, 0.6, z, w, 0.5, d, mat.hazard, { collide: false });
    this.turret = new THREE.Group(); world.root.add(this.turret);
    world.lamp(0, 7, 0, 0xffb070, 50, 40, { flicker: 0.2, shadow: true, bulb: false });
    // 탄 일정
    this.shells = [];
    let id = 0;
    for (let t = 1.5; t < ctx.tEnd; t += Math.max(0.32, 1.5 - t * 0.03)) {
      // 동서남북 벽 가운데의 발사구에서 무작위 방향으로
      const side = Math.floor(rng() * 4); const a = rng() * Math.PI * 2; const sp = 7.5 + rng() * 4 + t * 0.06;
      const sx = [0, 0, -HALF + 0.6, HALF - 0.6][side], sz = [-HALF + 0.6, HALF - 0.6, 0, 0][side];
      this.shells.push({ t, sx, sz, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, a, id: id++ });
    }
    // 톱날 원반
    const geo = new THREE.CylinderGeometry(0.45, 0.45, 0.06, 16);
    const m = new THREE.MeshStandardMaterial({ color: 0xd0c8b8, metalness: 0.6, roughness: 0.3, emissive: 0xff5a20, emissiveIntensity: 0.9 });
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
      const x = fold(s.sx + s.vx * age), z = fold(s.sz + s.vz * age);
      const mesh = this.pool[k++ % this.pool.length]; mesh.visible = true; mesh.position.set(x, Y, z); mesh.rotation.y = age * 25;
      if (localActive(ctx) && Math.hypot(p.x - x, p.z - z) < 0.7 && p.y < Y + 0.25) hit = true;
    }
    for (let i = k; i < this.pool.length; i++) this.pool[i].visible = false;
    if (hit) { ctx.sfx.crush(); ctx.kill('칼날 원반에 절단됨'); }
  },
};
