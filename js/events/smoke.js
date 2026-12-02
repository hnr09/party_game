// 담배 한 대: 행동 버튼을 누르고 있으면 빨아들인다. 너무 오래 빨면 폐가 차서 기침(잠시 못 피우고 담배를 버림).
// 적당히 끊어 가며 시간 안에 다 피워야 한다. 못 피우면 처분.
import * as THREE from 'three';
import { diningRow, seatSpawn, rowCamera, localActive, sign } from './common.js';

const BURN = 17;     // 계속 빨기만 했을 때 다 피우는 데 걸리는 초 (보통 난이도)
const RISE = 0.48;   // 빨 때 폐 게이지 상승/초
const FALL = 0.5;    // 쉴 때 폐 게이지 하강/초
const COUGH = 2.4;   // 기침 시간
const LEN = 0.09;    // 담배 길이(m)

export default {
  useAction: true,
  build(ctx) {
    const { world, mat } = ctx;
    world.atmosphere({ fog: 0x0b0a09, density: 0.05, ambient: 0x2c2620 });
    world.floor(0, -4, 16, 12, mat.concrete, 0);
    world.box(0, 2.5, 1.0, 16, 5, 0.6, mat.concrete);
    world.box(-8.3, 2.5, -4, 0.6, 5, 12, mat.concrete);
    world.box(8.3, 2.5, -4, 0.6, 5, 12, mat.concrete);
    sign(ctx, '금연 구역', 0, 2.5, 0.68, 0, { w: 3, h: 0.6 });
    sign(ctx, '휴식 시간 — 꽁초까지', 0, 1.85, 0.68, 0, { w: 4, h: 0.4, color: '#8d7f63' });
    this.seats = diningRow(ctx, { z: 0 });
    world.lamp(0, 3.4, -1.5, 0xffb070, 16, 12, { flicker: 0.5, shadow: true });
    // 재떨이
    for (const s of this.seats) {
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.03, 12), mat.metal);
      tray.position.set(s.x - 0.25, 0.79, s.z - 0.4); world.root.add(tray);
    }
    // 각 사람 손의 담배 (몸통 + 불씨)
    this.cigs = new Map();
    for (const { id, avatar } of ctx.avatars()) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdcd6c8 }));
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff5010 }));
      g.add(body, ember); g.position.set(0, -0.02, 0.06);
      avatar.holdProp(g);
      this.cigs.set(id, { body, ember, left: 1 });
      this.setCig(id, 1);
    }
    this.smoke = []; this.left = 1; this.heat = 0; this.cough = 0; this.coughs = 0; this.sendT = 0;
  },
  spawn(ctx, i) { return seatSpawn(ctx, i); },
  camera(ctx) { return rowCamera(ctx, { height: 1.9 }); },

  setCig(id, left) {
    const c = this.cigs.get(id); if (!c) return;
    c.left = left;
    const l = Math.max(0.004, LEN * left);
    c.body.scale.z = l; c.body.position.z = l / 2; c.ember.position.z = l;
  },

  puff(ctx, pos, n = 2) { ctx.fx.burst(pos, { n, color: 0x8a8580, size: 0.06, speed: 0.6, up: 0.8, gravity: -0.6, life: 2.2 }); },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    local.seated = true; local.frozen = true;
    // 다른 사람 담배 연기
    for (const [id, c] of this.cigs) {
      if (id === ctx.myId) continue;
      c.ember.material.color.setHex(Math.random() < 0.1 ? 0xffa040 : 0xff5010);
    }
    if (!localActive(ctx)) { local.hand = 0; return; }
    const mine = this.cigs.get(ctx.myId);
    const k2 = ctx.k * ctx.k; // 난이도: 어려울수록 실제로 더 오래 빨아야 함 (dt는 이미 k배)
    let inhaling = false;
    if (this.cough > 0) {
      this.cough -= dt; local.hand = 0;
      ctx.center('콜록… 콜록…', 0.1);
      if (Math.random() < dt * 5) this.puff(ctx, local.head, 3);
    } else if (input.action && this.left > 0) {
      inhaling = true;
      this.left = Math.max(0, this.left - dt / (BURN * k2));
      this.heat += RISE * dt;
      local.hand = 1;
      if (this.heat >= 1) {
        // 기침: 잠시 못 피우고 담배 일부를 떨어뜨림
        this.cough = COUGH; this.heat = 0.45; this.coughs++;
        this.left = Math.min(1, this.left + 0.04);
        ctx.sfx.thud(0.7); ctx.send({ k: 'cough' });
        ctx.avatars().find((a) => a.isLocal)?.avatar.stagger();
      }
    } else {
      local.hand = 0.25;
      this.heat = Math.max(0, this.heat - FALL * dt);
      if (Math.random() < dt * 2) this.puff(ctx, local.head, 1);
    }
    if (mine) { this.setCig(ctx.myId, this.left); mine.ember.material.color.setHex(inhaling ? 0xffb050 : 0xff4010); mine.ember.scale.setScalar(inhaling ? 1.8 : 1); }
    // HUD: 남은 담배 + 폐 게이지
    ctx.meter(`남은 담배 ${Math.round(this.left * 100)}% · 폐 ${Math.round(this.heat * 100)}%`, 1 - this.heat, this.heat > 0.75 ? '#b3392f' : this.heat > 0.5 ? '#c9a13b' : '#6aa05a');
    if (inhaling && this.heat > 0.75) ctx.center('숨 막힌다…', 0.1);
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 0.5 * ctx.k; ctx.send({ k: 'p', v: +this.left.toFixed(2) }); }
    if (this.left <= 0) { local.hand = 0; this.done = true; ctx.finish(); return; }
    if (!this.done && t >= (ctx.duration - 0.8) * ctx.k) ctx.kill('담배를 다 못 피움 — 처분');
    if (this.done) local.hand = 0;
  },

  onNet(ctx, msg) {
    if (msg.id === ctx.myId) return;
    if (msg.d.k === 'p') this.setCig(msg.id, msg.d.v);
    if (msg.d.k === 'cough') {
      const a = ctx.avatars().find((x) => x.id === msg.id);
      if (a) { a.avatar.stagger(); this.puff(ctx, a.avatar.group.position.clone().add(new THREE.Vector3(0, 1.2, -0.2)), 6); }
      ctx.sfx.thud(0.4);
    }
  },
};
