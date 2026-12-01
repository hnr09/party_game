// 내부자: 한 명이 통제실에서 6개 구역의 함정을 작동한다. 나머지는 통로를 건너 출구로.
import * as THREE from 'three';
import { spawnRow, localActive, sign, warnPlate } from './common.js';

const W = 8; const SEC = 12; const Z0 = 6; const NS = 6; const END = Z0 + SEC * NS + 4;
const WARN = 0.7, ACTIVE = 1.3, SEC_CD = 4, GLOBAL_CD = 0.9;
const TYPES = { spikes: '가시', flame: '화염', trapdoor: '함정문', shock: '전류' };
const BOOTH = { x: 13, y: 7, z: Z0 + (SEC * NS) / 2 };

export default {
  killY: -12,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080606, density: 0.03, ambient: 0x2c2420 });
    const order = ['spikes', 'flame', 'trapdoor', 'shock', 'flame', 'trapdoor'].sort(() => rng() - 0.5);
    // 출발/도착 바닥
    world.floor(0, 1, W, 10, mat.concrete);
    world.floor(0, END - 1, W, 6, mat.concrete);
    sign(ctx, '출구', 0, 4, END + 1.6, Math.PI, { w: 2, h: 0.6, color: '#6aa05a' });
    world.box(0, 3, END + 2, W, 6, 0.6, mat.rust);
    world.box(0, 3, -4.3, W, 6, 0.6, mat.rust);
    world.box(-W / 2 - 0.3, 3, END / 2, 0.6, 6, END + 10, mat.concrete);
    // 오른쪽 벽은 통제실 창문 아래까지만
    world.box(W / 2 + 0.3, 2.5, END / 2, 0.6, 5, END + 10, mat.concrete);
    this.secs = [];
    for (let s = 0; s < NS; s++) {
      const z = Z0 + s * SEC + SEC / 2;
      const type = order[s];
      const floorMat = type === 'shock' ? mat.metal.clone() : mat.tile;
      if (type === 'shock') floorMat.emissive = new THREE.Color(0x4aa0ff);
      const fl = world.box(0, -0.5, z, W, 1, SEC, floorMat, { uv: 0.4 });
      const plate = warnPlate(ctx, 0, 0, z, W - 0.4, SEC - 0.4);
      const sec = { s, z, type, fl, floorMat, plate, fireAt: -99, last: -99, items: [] };
      if (type === 'spikes') {
        const g = new THREE.Group(); g.position.set(0, -1, z); world.root.add(g);
        for (let i = 0; i < 70; i++) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.9, 5), mat.metal);
          c.position.set((rng() - 0.5) * (W - 0.4), 0.45, (rng() - 0.5) * (SEC - 0.4)); g.add(c);
        }
        sec.spikes = g;
      }
      if (type === 'flame') {
        sec.flames = [];
        for (let i = 0; i < 6; i++) {
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.6, W, 8).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.8 }));
          f.position.set(0, 1.1, z - SEC / 2 + 1 + i * 2); f.visible = false; world.root.add(f); sec.flames.push(f);
          world.box(-W / 2 + 0.1, 1.1, f.position.z, 0.3, 0.5, 0.5, mat.dark, { collide: false });
        }
      }
      if (type === 'trapdoor') {
        world.box(0, -8, z, W, 1, SEC, mat.dark); // 구덩이 바닥(그래도 죽는다)
      }
      sign(ctx, `구역 ${s + 1}`, -W / 2 + 0.02, 3.5, z, Math.PI / 2, { w: 2.4, h: 0.6, color: '#8d7f63' });
      world.lamp(0, 5, z, 0xffb070, 12, 14, { flicker: 0.4 });
      this.secs.push(sec);
    }
    // 통제실
    world.box(BOOTH.x, BOOTH.y - 0.25, BOOTH.z, 8, 0.5, 12, mat.metal, { tag: 'booth' });
    world.box(BOOTH.x, BOOTH.y + 3.5, BOOTH.z, 8, 0.5, 12, mat.dark, { tag: 'booth' });
    world.box(BOOTH.x + 4, BOOTH.y + 1.5, BOOTH.z, 0.5, 4, 12, mat.concrete);
    world.box(BOOTH.x, BOOTH.y + 1.5, BOOTH.z - 6, 8, 4, 0.5, mat.concrete);
    world.box(BOOTH.x, BOOTH.y + 1.5, BOOTH.z + 6, 8, 4, 0.5, mat.concrete);
    world.box(BOOTH.x, BOOTH.y / 2 - 0.25, BOOTH.z, 8, BOOTH.y - 0.5, 12, mat.concrete);
    const glass = world.box(BOOTH.x - 4, BOOTH.y + 1.5, BOOTH.z, 0.1, 4, 12, new THREE.MeshStandardMaterial({ color: 0x223, transparent: true, opacity: 0.35 }), { tag: 'booth' });
    glass.castShadow = false;
    world.box(BOOTH.x - 3, BOOTH.y + 0.5, BOOTH.z, 1, 1, 6, mat.metal); // 조작반
    world.lamp(BOOTH.x, BOOTH.y + 3, BOOTH.z, 0xff3020, 6, 10, { flicker: 0.2 });
    this.gcd = 0; this.botT = 3;
  },

  spawn(ctx, i, n) {
    if (ctx.role === 'warden') return { pos: [BOOTH.x - 1.5, BOOTH.y + 0.05, BOOTH.z], yaw: -Math.PI / 2 };
    return spawnRow(i, n, { z: 1, spacing: 0.9 });
  },

  state(sec, t) {
    const a = t - sec.fireAt;
    if (a < 0 || a > WARN + ACTIVE) return 0;
    return a < WARN ? 1 : 2;
  },

  update(ctx, dt, t) {
    const { local } = ctx;
    for (const sec of this.secs) {
      const st = this.state(sec, t);
      sec.plate.material.opacity = st === 1 ? (Math.sin(t * 30) > 0 ? 0.55 : 0.1) : 0;
      if (st === 2 && !sec.fx) { sec.fx = true; this.fxStart(ctx, sec); }
      if (st !== 2 && sec.fx) { sec.fx = false; }
      if (sec.spikes) sec.spikes.position.y = st === 2 ? -0.1 : -1;
      if (sec.flames) sec.flames.forEach((f) => { f.visible = st === 2; f.scale.y = 0.8 + Math.random() * 0.4; });
      if (sec.type === 'trapdoor') { sec.fl.userData.collider.enabled = st !== 2; sec.fl.rotation.z = st === 2 ? 1.3 : 0; sec.fl.position.x = st === 2 ? -3.5 : 0; }
      if (sec.type === 'shock') sec.floorMat.emissiveIntensity = st === 2 ? 0.8 + Math.random() : 0;
    }

    if (ctx.role === 'warden') {
      ctx.cam.forceFirst = true;
      local.hidden = true;
      this.gcd -= dt;
      const ready = this.secs.map((s, i) => (t - s.last > SEC_CD ? i + 1 : null)).filter(Boolean);
      ctx.meter(`작동 가능: ${ready.join(' ') || '-'}`, this.gcd > 0 ? 0 : 1, '#b3392f');
      for (let i = 0; i < NS; i++) if (ctx.input.hit(`Digit${i + 1}`) || ctx.input.hit(`Numpad${i + 1}`)) this.trigger(ctx, i, t);
      return;
    }
    if (ctx.roles.warden === 'BOT' && ctx.isHost && t > 1) this.bot(ctx, dt, t);
    if (!localActive(ctx)) return;
    const sec = this.secs.find((s) => Math.abs(local.pos.z - s.z) < SEC / 2);
    const killer = ctx.roles.warden;
    if (sec && this.state(sec, t) === 2) {
      if (sec.type === 'spikes' && local.pos.y < 0.5) ctx.kill('가시에 꿰뚫림', killer);
      if (sec.type === 'flame' && local.pos.y < 1.8) ctx.kill('불에 탐', killer);
      if (sec.type === 'shock' && local.onGround && local.pos.y < 0.1) ctx.kill('감전', killer);
    }
    if (local.pos.y < -5 && !this.fellNoted) { this.fellNoted = true; ctx.kill('함정문 아래로 추락', killer); }
    if (local.pos.z > END - 3) ctx.finish();
  },

  trigger(ctx, i, t) {
    const sec = this.secs[i];
    if (this.gcd > 0 || t - sec.last < SEC_CD || t < 0) return;
    this.gcd = GLOBAL_CD; sec.last = t;
    ctx.send({ k: 'trap', i });
  },

  bot(ctx, dt, t) {
    this.botT -= dt; if (this.botT > 0) return;
    this.botT = 1.6 + Math.random() * 1.8;
    const pos = ctx.aliveRemotes().map((r) => r.pos);
    if (ctx.local.alive && !ctx.local.finished) pos.push(ctx.local.pos);
    const counts = this.secs.map((s) => pos.filter((p) => Math.abs(p.z - s.z) < SEC / 2 + 2).length);
    let best = counts.indexOf(Math.max(...counts));
    if (counts[best] === 0) best = Math.floor(Math.random() * NS);
    if (Math.random() < 0.3) best = Math.min(NS - 1, best + 1); // 앞질러 작동
    this.trigger(ctx, best, t);
  },

  fxStart(ctx, sec) {
    const p = new THREE.Vector3(0, 1, sec.z);
    if (sec.type === 'flame') ctx.sfx.fire(ctx.vol(p));
    if (sec.type === 'spikes') ctx.sfx.crush(ctx.vol(p));
    if (sec.type === 'shock') ctx.sfx.zap(ctx.vol(p));
    if (sec.type === 'trapdoor') ctx.sfx.thud(ctx.vol(p));
  },

  onNet(ctx, msg) {
    if (msg.d.k !== 'trap') return;
    const sec = this.secs[msg.d.i]; if (!sec) return;
    sec.fireAt = ctx.serverToT(msg.st); sec.last = sec.fireAt;
    ctx.sfx.click();
    if (ctx.role === 'warden') ctx.feed(`구역 ${msg.d.i + 1} ${TYPES[sec.type]} 작동`, '#c9a13b');
  },
};
