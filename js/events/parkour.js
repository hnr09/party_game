// 폐허 파쿠르: 구덩이 위 코스를 뛰고 점프해서 끝까지. 뒤에서 분쇄 벽이 쫓아온다. 떨어지면 끝.
// 구간: 기둥 건너뛰기 → 움직이는 발판 → 허들+진자 망치 → 무너지는 판자 → 상자 오르기 → 가시 구덩이 연속 점프 → 마지막 도약 (모두 점프로 넘는다)
import * as THREE from 'three';
import { localActive, sign, emissiveMat } from './common.js';

const backZ = (t) => -10 + Math.max(0, t - 5) * 1.35;

export default {
  killY: -9,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0b0908, density: 0.022, ambient: 0x2e2722 });
    const P = (x, top, z, w, d, m = mat.concrete, opts = {}) => world.box(x, top - 0.5, z, w, 1, d, m, { uv: 0.5, ...opts });
    let z = 0;
    // 1) 출발대
    P(0, 0, 0, 12, 8); z = 4;
    // 2) 기둥 건너뛰기
    let x = 0, top = 0;
    for (let i = 0; i < 7; i++) {
      z += 2.2 + rng() * 0.5; x = THREE.MathUtils.clamp(x + (rng() - 0.5) * 2, -1.5, 1.5); top = THREE.MathUtils.clamp(top + (rng() - 0.45) * 0.9, -0.4, 1.4);
      const lanes = rng() < 0.5 ? [-3, 0, 3] : [-1.6, 1.6];
      for (const lx of lanes) {
        const pil = world.box(x + lx + (rng() - 0.5) * 0.6, top - 4 + (rng() - 0.5) * 0.3, z, 2.0, 8, 1.8, (i + lx) % 2 ? mat.rust : mat.concrete, { uv: 0.5 });
        pil.castShadow = true;
      }
    }
    z += 3; P(0, top, z, 10, 3); z += 1.5;
    // 3) 좌우로 움직이는 발판
    this.movers = [];
    for (let i = 0; i < 3; i++) {
      z += 3.0;
      const m = P(0, top, z, 4.2, 2.6, mat.metal, { dynamic: true });
      this.movers.push({ m, amp: 2.4 + i * 0.4, sp: 0.8 + i * 0.25, ph: rng() * 6, top });
    }
    z += 3.2; P(0, top, z, 10, 3); z += 1.5;
    // 4) 허들 달리기: 넘어야 하는 낮은 벽 + 그 위를 지나는 진자 망치 (점프 타이밍)
    const runLen = 16; P(0, top, z + runLen / 2, 9, runLen, mat.grate);
    for (let i = 0; i < 5; i++) world.box(0, top + 0.45, z + 2 + i * 3, 9, 0.9, 0.35, mat.hazard);
    this.hammers = [];
    for (let i = 0; i < 4; i++) {
      const hz = z + 3.5 + Math.floor(i / 2) * 6;
      const pivot = new THREE.Group(); pivot.position.set(i % 2 ? 2.4 : -2.4, top + 6, hz); world.root.add(pivot);
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5, 0.12), mat.metal); rod.position.y = -2.5; pivot.add(rod);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.8), mat.rust); head.position.y = -5.2; head.castShadow = true; pivot.add(head);
      this.hammers.push({ pivot, head, ph: i * 1.3 + rng() + (i % 2) * Math.PI, sp: 1.6 + Math.floor(i / 2) * 0.25, hz, y: top });
      if (i % 2 === 0) world.box(0, top + 6.2, hz, 10, 0.3, 0.3, mat.dark, { collide: false });
    }
    z += runLen + 1.5;
    // 5) 무너지는 판자 (밟고 0.7초 뒤 떨어짐)
    this.planks = [];
    for (let i = 0; i < 6; i++) {
      z += 2.0;
      for (const lx of [-1.9, 1.9]) {
        const px = lx + (i % 2 ? 0.6 : -0.6) + (rng() - 0.5) * 0.6;
        const m = P(px, top, z, 2.6, 1.5, new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }), { dynamic: true });
        const pl = { m, i: this.planks.length, base: m.position.clone(), fallAt: null, vy: 0 };
        m.userData.collider.onStep = () => this.touch(ctx, pl);
        this.planks.push(pl);
      }
    }
    z += 2.6; P(0, top, z, 10, 3.2); z += 1.6;
    // 6) 상자 계단 오르기
    for (let i = 0; i < 4; i++) { z += 1.4; top += 0.85; world.box((i % 2 ? 1 : -1) * 0.8, top - 1.5, z, 7, 3, 1.4, i % 2 ? mat.rust : mat.metal, { uv: 0.5 }); }
    z += 2; P(0, top, z, 10, 3); z += 1.5;
    // 7) 가시 구덩이 연속 점프: 점점 작아지는 발판
    for (let i = 0; i < 5; i++) {
      z += 2.7; const sz = 2.4 - i * 0.25;
      for (const lx of [-2.2, 2.2]) world.box(lx + (i % 2 ? 0.7 : -0.7), top - 3, z, sz, 6, sz, (i + (lx > 0 ? 1 : 0)) % 2 ? mat.rust : mat.metal, { uv: 0.5 });
    }
    for (let i = 0; i < 16; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 5), mat.metal); sp.position.set((rng() - 0.5) * 5, top - 3.6, z - 12 + rng() * 12); world.root.add(sp); }
    z += 1.5;
    // 8) 마지막 도약 → 결승
    z += 2.4; const goalTop = top + 0.3;
    P(0, goalTop, z + 3, 12, 6, mat.concrete);
    world.box(0, goalTop + 3, z + 6.3, 12, 6, 0.6, mat.rust);
    sign(ctx, '탈출구', 0, goalTop + 3.5, z + 5.98, Math.PI, { w: 2.4, h: 0.6, color: '#6aa05a' });
    world.lamp(0, goalTop + 4, z + 3, 0x6aff7a, 16, 14, { flicker: 0.15 });
    this.goalZ = z + 0.5; this.goalTop = goalTop; this.len = z;
    // 조명과 분쇄 벽
    for (let lz = 6; lz < z; lz += 14) world.lamp((lz / 14) % 2 ? 4 : -4, 8, lz, 0xffb070, 22, 22, { flicker: 0.35, shadow: lz === 20 });
    const pit = new THREE.PointLight(0x901808, 40, 60); pit.position.set(0, -12, z / 2); world.root.add(pit);
    this.wall = new THREE.Group(); world.root.add(this.wall);
    const wb = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 1.2), mat.rust); wb.position.y = 3; this.wall.add(wb);
    for (let i = 0; i < 18; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), mat.metal); sp.rotation.x = Math.PI / 2; sp.position.set(-6 + (i % 6) * 2.4, -1 + Math.floor(i / 6) * 3, 1); this.wall.add(sp); }
    const wl = new THREE.PointLight(0xff3010, 30, 12); wl.position.set(0, 2, 2); this.wall.add(wl);
  },
  spawn(ctx, i) { const n = Math.max(1, ctx.count); return { pos: [-((n - 1) * 1.1) / 2 + i * 1.1, 0.05, -1.5], yaw: 0 }; },

  touch(ctx, pl) {
    if (pl.fallAt !== null || pl.sent || ctx.t < 0) return;
    pl.sent = true; ctx.send({ k: 'pl', i: pl.i });
  },

  update(ctx, dt, t) {
    const tt = Math.max(0, t);
    for (const mv of this.movers) mv.m.position.x = Math.sin(tt * mv.sp + mv.ph) * mv.amp;
    for (const h of this.hammers) h.pivot.rotation.z = Math.sin(tt * h.sp + h.ph) * 1.1;
    for (const pl of this.planks) {
      if (pl.fallAt === null) continue;
      if (t < pl.fallAt) { pl.m.position.x = pl.base.x + (Math.random() - 0.5) * 0.06; continue; }
      pl.vy += 18 * dt; pl.m.position.y -= pl.vy * dt; pl.m.rotation.z += dt;
      if (pl.vy > 2) pl.m.userData.collider.enabled = false;
    }
    const bz = backZ(t); this.wall.position.z = bz;
    if (!localActive(ctx)) return;
    const { local } = ctx;
    // 진자 망치에 맞으면 옆으로 튕겨 나간다
    for (const h of this.hammers) {
      const hp = new THREE.Vector3(); h.head.getWorldPosition(hp);
      if (Math.abs(hp.z - local.pos.z) < 0.7 && Math.abs(hp.x - local.pos.x) < 1.0 && hp.y - 0.5 < local.pos.y + local.height && hp.y + 0.5 > local.pos.y && !this.hitCd) {
        const vx = Math.cos(tt * h.sp + h.ph) * Math.sign(hp.x - local.pos.x || 1);
        local.knock(-(hp.x - local.pos.x) || 1, 0, 9);
        ctx.avatars().find((a) => a.isLocal)?.avatar.knockdown();
        ctx.sfx.crush(0.8); this.hitCd = 1; setTimeout(() => { this.hitCd = 0; }, 900);
      }
    }
    ctx.meter(`진행 ${Math.round(THREE.MathUtils.clamp(local.pos.z / this.goalZ, 0, 1) * 100)}%`, local.pos.z / this.goalZ, '#6aa05a');
    if (local.pos.z - bz < 6) ctx.status('분쇄 벽이 바로 뒤에 있다!', '#e0402a');
    if (local.pos.z < bz + 1) ctx.kill('분쇄 벽에 짓눌림', null, { gore: 'crush' });
    if (local.pos.z > this.goalZ && local.pos.y > this.goalTop - 0.5) ctx.finish();
  },

  onNet(ctx, msg) {
    if (msg.d.k !== 'pl') return;
    const pl = this.planks[msg.d.i];
    if (pl && pl.fallAt === null) { pl.fallAt = ctx.serverToT(msg.st) + 0.7; ctx.sfx.creak(); }
  },
};
