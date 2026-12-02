// 역행 에스컬레이터 (리듬): 거꾸로 내려가는 에스컬레이터를 화면의 방향키를 맞게 눌러 달려 올라간다.
// 맞게 누를수록 빨라지고, 틀리면 비틀거린다. 맨 아래까지 밀려나면 분쇄기.
import * as THREE from 'three';
import { localActive, sign } from './common.js';

const LEN = 40; const W = 10; const SLOPE = 0.32;
const DIRS = ['U', 'D', 'L', 'R'];
const ARROW = { U: '▲', D: '▼', L: '◀', R: '▶' };
const KEYS = { U: ['KeyW', 'ArrowUp'], D: ['KeyS', 'ArrowDown'], L: ['KeyA', 'ArrowLeft'], R: ['KeyD', 'ArrowRight'] };
const belt = (t) => 2.6 + Math.max(0, t) * 0.05; // 에스컬레이터 하강 속도

export default {
  killY: -60,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0806, density: 0.03, ambient: 0x30261e });
    const ang = Math.atan(SLOPE);
    // 경사진 에스컬레이터(시각) — 위치는 코드로 직접 제어한다
    this.beltMat = mat.grate.clone(); this.beltMat.map = mat.tex.grate.clone(); this.beltMat.map.needsUpdate = true;
    this.beltMat.map.repeat.set(W / 2, LEN / 2);
    const len = Math.hypot(LEN, LEN * SLOPE);
    const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(W, 0.4, len), this.beltMat);
    beltMesh.position.set(0, (LEN * SLOPE) / 2 - 0.2, LEN / 2); beltMesh.rotation.x = -ang; beltMesh.receiveShadow = true;
    world.root.add(beltMesh);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, len), mat.hazard);
      rail.position.set(sx * (W / 2 + 0.25), (LEN * SLOPE) / 2 + 0.4, LEN / 2); rail.rotation.x = -ang; world.root.add(rail);
    }
    world.box(0, LEN * SLOPE + 2.5, LEN + 1, W + 2, 5, 1, mat.rust, { collide: false });
    sign(ctx, '출구 없음', 0, LEN * SLOPE + 3.5, LEN + 0.45, Math.PI, { w: 3, h: 0.6 });
    // 아래 분쇄기
    this.rollers = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, W, 10).rotateZ(Math.PI / 2), mat.rust);
      r.position.set(0, -0.5, -0.6 - i * 0.9); world.root.add(r); this.rollers.push(r);
      for (let k = 0; k < 10; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.08), mat.metal); s.position.set(-W / 2 + 0.5 + k, 0.5, 0); r.add(s); }
    }
    const red = new THREE.PointLight(0xff2010, 30, 12); red.position.set(0, 1, -1.5); world.root.add(red);
    for (let z = 6; z < LEN; z += 11) world.lamp(0, z * SLOPE + 5, z, 0xffb070, 18, 18, { flicker: 0.35 });
    this.seq = Array.from({ length: 600 }, () => DIRS[Math.floor(rng() * 4)]);
    this.n = Math.max(1, ctx.count);
    this.lane = Math.min(ctx.index, this.n - 1);
    this.z = LEN * 0.55; this.run = 0; this.idx = 0; this.lock = 0; this.prevJoy = 0;
  },
  laneX(i) { return -((this.n - 1) * 1.15) / 2 + i * 1.15; },
  spawn(ctx, i) {
    const n = Math.max(1, ctx.count);
    return { pos: [-((n - 1) * 1.15) / 2 + Math.min(i, n - 1) * 1.15, LEN * 0.55 * SLOPE, LEN * 0.55], yaw: 0 };
  },
  // 옆에서 보는 고정 시점 (내 위치를 따라감)
  camera(ctx) {
    const z = ctx.local.alive ? this.z : LEN * 0.5;
    return { pos: new THREE.Vector3(W / 2 + 6.5, z * SLOPE + 3, z - 1), look: new THREE.Vector3(0, z * SLOPE + 1, z + 1.5), fov: 55 };
  },

  pressed(input) {
    for (const d of DIRS) if (KEYS[d].some((k) => input.hit(k))) return d;
    const j = input.joy; const mag = Math.hypot(j.x, j.y); let out = null;
    if (mag > 0.65 && this.prevJoy <= 0.65) out = Math.abs(j.x) > Math.abs(j.y) ? (j.x > 0 ? 'R' : 'L') : (j.y > 0 ? 'U' : 'D');
    this.prevJoy = mag; return out;
  },

  update(ctx, dt, t) {
    const sp = belt(t);
    if (t >= 0) { this.beltMat.map.offset.y += sp * dt / 2; for (const r of this.rollers) r.rotation.x -= dt * sp * 2; }
    const { local, input } = ctx;
    local.frozen = true;
    // 시작 전(카운트다운)에도 제자리에 붙잡아 둔다 (에스컬레이터는 충돌판이 없음)
    if (local.alive && !local.finished && t < 0) { local.pos.set(this.laneX(this.lane), this.z * SLOPE, this.z); local.vel.set(0, 0, 0); local.yaw = 0; }
    if (!localActive(ctx)) return;
    this.lock = Math.max(0, this.lock - dt);
    const need = this.seq[this.idx];
    const p = this.lock > 0 ? null : this.pressed(input);
    if (p) {
      if (p === need) { this.run = Math.min(9.5, this.run + 1.25); this.idx++; ctx.sfx.tick(); }
      else { this.run = 0; this.lock = 0.4; ctx.sfx.thud(0.5); ctx.avatars().find((a) => a.isLocal)?.avatar.stagger(); }
    }
    this.run = Math.max(0, this.run - 2.6 * dt);
    this.z = Math.min(LEN - 1, this.z + (this.run - sp) * dt);
    local.pos.set(this.laneX(this.lane), this.z * SLOPE, this.z); local.vel.set(0, 0, 0);
    local.yaw = 0; local.moving = this.run;
    // 다음 4개 지시를 보여준다 (첫 번째가 지금 누를 것)
    const next = this.seq.slice(this.idx, this.idx + 4).map((d) => ARROW[d]);
    ctx.status(this.lock > 0 ? '비틀…!' : `[ ${next[0]} ]  ${next.slice(1).join('  ')}`, this.lock > 0 ? '#e0402a' : '#e3b04b');
    ctx.meter(`분쇄기까지 ${Math.max(0, this.z).toFixed(1)}m`, this.z / LEN, this.z < 8 ? '#b3392f' : '#6aa05a');
    if (this.z < 0.4) ctx.kill('분쇄기에 말려들어감');
  },
};
