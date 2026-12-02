// 처형 계단: 계단마다 표시되는 방향을 제때 눌러야 한 칸 오른다. 틀리거나 늦으면 딛고 있던 계단이 무너진다.
import * as THREE from 'three';
import { localActive, sign } from './common.js';

const STEPS = 26; const RISE = 0.55; const RUN = 1.15; const LANE = 2.6;
const DIRS = ['U', 'D', 'L', 'R'];
const GLYPH = { U: '▲  W / ↑', D: '▼  S / ↓', L: '◀  A / ←', R: '▶  D / →' };
const KEYS = { U: ['KeyW', 'ArrowUp'], D: ['KeyS', 'ArrowDown'], L: ['KeyA', 'ArrowLeft'], R: ['KeyD', 'ArrowRight'] };
const win = (i) => Math.max(0.55, 1.5 - i * 0.045); // 한 칸당 제한 시간(함정 시간 기준)

export default {
  killY: -14,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x070606, density: 0.03, ambient: 0x2a2320 });
    this.lanes = Math.max(1, ctx.count);
    this.seq = Array.from({ length: STEPS }, () => DIRS[Math.floor(rng() * 4)]);
    this.steps = []; // [lane][i] (i=-1은 출발 발판 → 인덱스 0)
    const x0 = -((this.lanes - 1) * LANE) / 2;
    for (let l = 0; l < this.lanes; l++) {
      const x = x0 + l * LANE; const arr = [];
      arr.push(world.box(x, -0.25, 0, 2, 0.5, 2, mat.concrete, { dynamic: true })); // 출발 발판
      for (let i = 0; i < STEPS; i++) {
        const top = (i + 1) * RISE;
        const m = world.box(x, top - 0.2, 1.6 + i * RUN, 1.8, 0.4, RUN * 0.92, i % 2 ? mat.rust : mat.metal, { dynamic: true });
        arr.push(m);
      }
      this.steps.push(arr);
      // 난간 기둥(장식)
      for (let i = 0; i < STEPS; i += 4) world.box(x - 1, (i + 1) * RISE + 0.6, 1.6 + i * RUN, 0.06, 1.2, 0.06, mat.rust, { collide: false });
    }
    // 꼭대기 출구
    const topZ = 1.6 + STEPS * RUN + 1.5; const topY = STEPS * RISE;
    world.box(0, topY - 0.3, topZ, this.lanes * LANE + 2, 0.6, 3, mat.concrete);
    world.box(0, topY + 2, topZ + 1.6, this.lanes * LANE + 2, 4, 0.4, mat.rust);
    sign(ctx, '출구', 0, topY + 2.8, topZ + 1.38, Math.PI, { w: 2, h: 0.6, color: '#6aa05a' });
    world.lamp(0, topY + 3.5, topZ, 0x6aff7a, 14, 14, { flicker: 0.15 });
    this.topY = topY; this.topZ = topZ;
    for (let i = 0; i < STEPS; i += 6) world.lamp(0, (i + 1) * RISE + 3.5, 1.6 + i * RUN, 0xffb070, 16, 16, { flicker: 0.4 });
    const pit = new THREE.PointLight(0x801010, 40, 40); pit.position.set(0, -10, 10); world.root.add(pit);
    this.x0 = x0;
    this.lane = Math.min(ctx.index, this.lanes - 1);
    this.step = -1; this.deadline = null; this.broken = false; this.hop = 0; this.prevJoy = 0;
    this.from = new THREE.Vector3(); this.to = new THREE.Vector3();
  },

  spawn(ctx, i) {
    const x = -((Math.max(1, ctx.count) - 1) * LANE) / 2 + Math.min(i, ctx.count - 1) * LANE;
    return { pos: [x, 0.05, 0], yaw: 0 };
  },

  stepPos(l, i) {
    const x = this.x0 + l * LANE;
    return i < 0 ? new THREE.Vector3(x, 0, 0) : new THREE.Vector3(x, (i + 1) * RISE, 1.6 + i * RUN);
  },

  // 이번 프레임에 누른 방향 (키보드 또는 조이스틱 튕기기)
  pressed(input) {
    for (const d of DIRS) if (KEYS[d].some((k) => input.hit(k))) return d;
    const j = input.joy; const mag = Math.hypot(j.x, j.y);
    let out = null;
    if (mag > 0.65 && this.prevJoy <= 0.65) out = Math.abs(j.x) > Math.abs(j.y) ? (j.x > 0 ? 'R' : 'L') : (j.y > 0 ? 'U' : 'D');
    this.prevJoy = mag;
    return out;
  },

  collapse(ctx, lane, i) {
    const m = this.steps[lane]?.[i + 1];
    if (!m || m.userData.falling) return;
    m.userData.falling = true; m.userData.vy = 0;
    m.material = ctx.mat.rust.clone(); m.material.emissive = new THREE.Color(0xff2010); m.material.emissiveIntensity = 0.8;
    ctx.sfx.crush(ctx.vol(m.position) * 0.8);
    ctx.fx.burst(m.position.clone(), { n: 12, color: 0x5a554e, size: 0.12 });
  },

  update(ctx, dt, t) {
    // 무너지는 계단
    for (const arr of this.steps) for (const m of arr) {
      if (!m.userData.falling) continue;
      m.userData.vy += 20 * dt; m.position.y -= m.userData.vy * dt; m.rotation.x += dt * 1.5;
      if (m.position.y < -30) m.userData.collider.enabled = false;
      if (m.userData.vy > 3) m.userData.collider.enabled = false;
    }
    const { local, input } = ctx;
    if (!localActive(ctx)) { if (ctx.t < 0) local.frozen = true; return; }
    if (this.broken) { // 떨어지는 중
      local.frozen = true;
      if (local.pos.y < this.breakY - 4) ctx.kill('계단 붕괴로 추락');
      return;
    }
    local.frozen = true; local.yaw = 0;
    if (this.deadline === null) this.deadline = t + win(0);
    // 다음 칸 지시
    const next = this.step + 1;
    const need = this.seq[next];
    const left = this.deadline - t;
    ctx.center(GLYPH[need], 0.15);
    ctx.meter(`${next + 1} / ${STEPS}칸 — ${Math.max(0, left).toFixed(1)}초`, left / win(next), left < 0.35 ? '#b3392f' : '#c9a13b');
    const p = this.hop > 0 ? null : this.pressed(input);
    let fail = left <= 0;
    if (p && !fail) {
      if (p === need) {
        this.from.copy(this.stepPos(this.lane, this.step));
        this.step = next; this.to.copy(this.stepPos(this.lane, this.step));
        this.hop = 0.16; ctx.sfx.tick();
        if (this.step >= STEPS - 1) { this.finishing = true; }
        else this.deadline = t + win(this.step + 1);
      } else fail = true;
    }
    if (fail && !this.finishing) {
      this.broken = true; this.breakY = local.pos.y;
      ctx.center(p ? '틀렸다' : '늦었다', 1.5);
      ctx.send({ k: 'brk', lane: this.lane, i: this.step });
      this.collapse(ctx, this.lane, this.step);
      local.frozen = true;
      return;
    }
    // 위치: 계단 위에 고정, 칸 사이는 짧은 도약
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt);
      const u = 1 - this.hop / 0.16;
      local.pos.lerpVectors(this.from, this.to, u); local.pos.y += Math.sin(u * Math.PI) * 0.35;
      local.moving = 4;
    } else {
      local.pos.copy(this.stepPos(this.lane, this.step)); local.moving = 0;
      if (this.finishing) { local.pos.set(local.pos.x, this.topY, this.topZ); ctx.finish(); }
    }
    local.vel.set(0, 0, 0);
  },

  onNet(ctx, msg) {
    if (msg.d.k === 'brk' && msg.id !== ctx.myId) this.collapse(ctx, msg.d.lane, msg.d.i);
  },
};
