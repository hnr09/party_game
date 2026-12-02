// 열차 터널 (옆에서 보는 시점): 열차가 오기 전에 초록불 홈(알코브)에 숨어라. 한 칸에 한 명만 산다.
// 붉은 홈에는 낙석, 선로 위에 있으면 열차. 열차가 지나가면 모든 홈의 압착기가 작동하니 바로 나와야 한다.
// 초록 홈은 매 턴 하나씩 줄어든다.
import * as THREE from 'three';
import { localActive, emissiveMat } from './common.js';

const SLOTS = 8; const SPAN = 30; const AZ = 3.6; // 홈 깊이 방향(+Z)
const WARN = 4.2, PASS = 0.9, CRUSH_AT = 1.6, CRUSH = 0.9, GAP = 1.6;

export default {
  killY: -10,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0a0c, density: 0.02, ambient: 0x2a2a30 });
    // 선로 바닥과 플랫폼
    world.floor(0, 0.5, SPAN + 12, 5, mat.concrete, 0);
    for (const z of [-0.6, 0.6]) world.box(0, 0.05, z, SPAN + 12, 0.1, 0.12, mat.metal, { collide: false });
    for (let x = -SPAN / 2 - 5; x < SPAN / 2 + 5; x += 1.2) world.box(x, 0.02, 0, 0.3, 0.04, 2, mat.dark, { collide: false });
    // 뒷벽과 홈
    this.slots = [];
    const xs = Array.from({ length: SLOTS }, (_, i) => -SPAN / 2 + (i + 0.5) * (SPAN / SLOTS));
    let prev = -SPAN / 2 - 6;
    for (const x of xs) {
      const w = 1.5;
      world.box((prev + x - w / 2) / 2, 2.5, AZ, x - w / 2 - prev, 5, 1.2, mat.concrete); // 홈 사이 벽
      prev = x + w / 2;
      world.floor(x, AZ + 0.2, w, 1.6, mat.tile, 0);
      world.box(x, 2.5, AZ + 1.2, w, 5, 0.4, mat.concrete);                           // 홈 안쪽 벽
      const lampMat = emissiveMat(0x30ff50, 0);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.12, 0.12), lampMat); lamp.position.set(x, 2.4, AZ - 0.55); world.root.add(lamp);
      const light = new THREE.PointLight(0x30ff50, 0, 4); light.position.set(x, 1.8, AZ); world.root.add(light);
      // 압착기 판(평소엔 천장 속)
      const crusher = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 1.4), mat.rust); crusher.position.set(x, 4.6, AZ + 0.2); world.root.add(crusher);
      this.slots.push({ x, w, lampMat, light, crusher });
    }
    world.box((prev + SPAN / 2 + 6) / 2, 2.5, AZ, SPAN / 2 + 6 - prev, 5, 1.2, mat.concrete);
    world.box(0, 2.5, -2.4, SPAN + 12, 5, 0.4, mat.dark, { cast: false }); // 앞쪽 투명 벽 역할(카메라 쪽 추락 방지)
    this.frontWall = world.colliders[world.colliders.length - 1].mesh; this.frontWall.visible = false;
    for (const sx of [-1, 1]) world.box(sx * (SPAN / 2 + 6.2), 2.5, 1.5, 0.4, 5, 8, mat.concrete);
    world.box(0, 5.2, 1.5, SPAN + 13, 0.4, 8, mat.dark, { cast: false });
    for (let x = -SPAN / 2; x <= SPAN / 2; x += 7.5) world.lamp(x, 4.6, 1, 0xffd0a0, 14, 12, { flicker: 0.3 });
    // 열차
    this.train = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(34, 3.2, 2.6), mat.rust); body.position.y = 1.8; this.train.add(body);
    for (let i = -15; i <= 15; i += 3) { const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.05), mat.glowYellow); win.position.set(i, 2.4, -1.32); this.train.add(win); }
    const head = new THREE.PointLight(0xfff0c0, 0, 30); head.position.set(-17.5, 1.6, 0); this.train.add(head); this.headLight = head;
    this.train.position.set(-80, 0, 0); this.train.visible = false; world.root.add(this.train);
    // 턴 일정: 초록 홈 수 = 시작 인원에서 매 턴 하나씩 감소
    this.turns = [];
    const n = Math.max(1, ctx.count);
    let t = 2.5; let k = 0;
    while (t < ctx.tEnd) {
      const greens = Math.max(1, Math.min(SLOTS, n - k));
      const idx = [...Array(SLOTS).keys()].sort(() => rng() - 0.5).slice(0, greens);
      const dir = rng() < 0.5 ? 1 : -1;
      this.turns.push({ t, green: new Set(idx), dir, tPass: t + WARN });
      t += WARN + PASS + CRUSH_AT + CRUSH + GAP; k++;
    }
    this.cur = null;
  },
  spawn(ctx, i) {
    const n = Math.max(1, ctx.count);
    return { pos: [-((n - 1) * 1.6) / 2 + i * 1.6, 0.05, 0.5], yaw: 0 };
  },
  // 옆에서 보는 시점: 내 위치를 좌우로 따라간다
  camera(ctx) {
    const x = THREE.MathUtils.clamp(ctx.local.pos.x, -SPAN / 2 + 6, SPAN / 2 - 6);
    return { pos: new THREE.Vector3(x, 6.5, -12), look: new THREE.Vector3(x, 1.2, 1.8), fov: 60 };
  },

  slotOf(p) {
    if (p.z < AZ - 0.7) return -1;
    return this.slots.findIndex((s) => Math.abs(p.x - s.x) < s.w / 2);
  },

  update(ctx, dt, t) {
    let tr = null; for (const x of this.turns) if (x.t <= t) tr = x;
    if (tr !== this.cur) { this.cur = tr; if (tr) { ctx.sfx.alarm(); } }
    const a = tr ? t - tr.t : -1;
    // 홈 불빛
    this.slots.forEach((s, i) => {
      const warnPhase = tr && a < WARN + PASS;
      const green = warnPhase && tr.green.has(i);
      s.lampMat.emissive.setHex(green ? 0x30ff50 : 0xff2a14);
      s.lampMat.emissiveIntensity = warnPhase ? 1.4 : 0.2;
      s.light.color.setHex(green ? 0x30ff50 : 0xff2a14); s.light.intensity = warnPhase ? 6 : 0;
      // 압착기
      const c = tr ? a - (WARN + PASS + CRUSH_AT) : -1;
      s.crusher.position.y = c >= 0 && c < CRUSH ? 4.6 - 4.3 * Math.min(1, c / 0.15) : 4.6;
    });
    // 열차
    if (tr && a >= WARN - 1.2 && a < WARN + PASS + 0.4) {
      if (!tr.horn) { tr.horn = true; ctx.sfx.alarm(); }
      const u = (a - WARN) / PASS; // 0~1 동안 화면을 가로지른다
      this.train.visible = true;
      this.train.position.x = tr.dir * (-60 + 120 * THREE.MathUtils.clamp(u, -0.15, 1.2));
      this.train.rotation.y = tr.dir > 0 ? 0 : Math.PI;
      this.headLight.intensity = 60;
      if (u > 0 && !tr.roar) { tr.roar = true; ctx.sfx.crush(1); }
    } else this.train.visible = false;
    if (tr && a >= 0 && a < WARN) ctx.status(`열차 접근 — ${(WARN - a).toFixed(1)}초  · 초록 홈 ${tr.green.size}칸`, '#e3b04b');
    else if (tr && a >= WARN + PASS && a < WARN + PASS + CRUSH_AT + CRUSH) ctx.status('압착기 작동 — 홈에서 나와라', '#e0402a');
    if (!localActive(ctx) || !tr) return;
    const { local } = ctx;
    // 열차 통과 순간 판정
    if (a >= WARN + PASS * 0.5 && !tr.judged) {
      tr.judged = true;
      const si = this.slotOf(local.pos);
      if (si < 0) { ctx.kill('열차에 치임', null, { gore: 'crush' }); return; }
      if (!tr.green.has(si)) { ctx.kill('낙석에 깔림', null, { gore: 'crush' }); return; }
      const crowd = ctx.aliveRemotes().some((r) => this.slotOf(r.pos) === si);
      if (crowd) { ctx.kill('홈 자리다툼 — 열차에 쓸림', null, { gore: 'cut' }); return; }
    }
    // 압착기
    const c = a - (WARN + PASS + CRUSH_AT);
    if (c >= 0.12 && c < CRUSH && this.slotOf(local.pos) >= 0) ctx.kill('압착기에 짓눌림', null, { gore: 'crush' });
  },
};
