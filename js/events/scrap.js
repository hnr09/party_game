// 폐물 발판 (탑다운): 각자 발판 위에 서 있다. 위에서 폐물이 떨어져 쌓인다.
// E로 폐물을 들고 E로 던진다(바라보는 방향). 발판에 폐물이 한계 이상 오래 쌓여 있으면 피스톤이 내려와 압사.
// 떨어지는 폐물이나 남이 던진 폐물에 맞으면 넘어지고 밀려난다(낙사 주의).
import * as THREE from 'three';
import { localActive } from './common.js';

const PAD = 3.4, GAP = 1.3, LIMIT = 5, FUSE = 3.0, G = 18;

export default {
  killY: -10,
  view: 'top', topView: { dist: 26, pitch: -1.1, yaw: 0, center: [0, 0, 0.6] },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0806, density: 0.03, ambient: 0x30281f });
    const n = Math.max(4, ctx.count);
    const cols = Math.ceil(n / 2);
    this.pads = [];
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const x = (c - (cols - 1) / 2) * (PAD + GAP), z = (r - 0.5) * (PAD + GAP);
      const m = world.box(x, -0.3, z, PAD, 0.6, PAD, mat.metal, { uv: 0.5 });
      const gauge = new THREE.Mesh(new THREE.BoxGeometry(PAD, 0.08, 0.25), new THREE.MeshBasicMaterial({ color: 0x40c040 }));
      gauge.position.set(x, 0.05, z + PAD / 2 - 0.15); world.root.add(gauge);
      const piston = new THREE.Mesh(new THREE.BoxGeometry(PAD - 0.2, 0.8, PAD - 0.2), mat.rust); piston.position.set(x, 7, z); world.root.add(piston);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.5), mat.metal); rod.position.y = 1.6; piston.add(rod);
      this.pads.push({ x, z, m, gauge, piston, over: 0, crushT: -1 });
    }
    world.lamp(0, 10, 0, 0xffc890, 40, 40, { flicker: 0.3, shadow: true });
    const pit = new THREE.PointLight(0x801808, 30, 30); pit.position.set(0, -8, 0); world.root.add(pit);
    // 폐물 일정 (모두 동일)
    this.junk = [];
    const geos = [new THREE.BoxGeometry(0.6, 0.45, 0.6), new THREE.CylinderGeometry(0.28, 0.28, 0.6, 10), new THREE.BoxGeometry(0.9, 0.25, 0.35)];
    let id = 0;
    for (let t = 1.5; t < ctx.tEnd; t += Math.max(0.35, 1.3 - t * 0.012)) {
      const p = this.pads[Math.floor(rng() * n)];
      const kind = Math.floor(rng() * 3);
      const mesh = new THREE.Mesh(geos[kind], kind === 1 ? mat.rust : mat.metal); mesh.castShadow = true; mesh.visible = false;
      world.root.add(mesh);
      this.junk.push({ id: id++, t, mesh, x: p.x + (rng() - 0.5) * (PAD - 0.8), z: p.z + (rng() - 0.5) * (PAD - 0.8), y: 14, vx: 0, vy: 0, vz: 0, state: 'wait', h: kind === 2 ? 0.25 : kind === 1 ? 0.6 : 0.45, by: null });
    }
    this.carry = null; this.n = n;
  },
  spawn(ctx, i) {
    const n = Math.max(4, ctx.count); const cols = Math.ceil(n / 2);
    const c = i % cols, r = Math.floor(i / cols);
    return { pos: [(c - (cols - 1) / 2) * (PAD + GAP), 0.05, (r - 0.5) * (PAD + GAP)], yaw: 0 };
  },

  padAt(x, z) { return this.pads.find((p) => Math.abs(x - p.x) < PAD / 2 && Math.abs(z - p.z) < PAD / 2); },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    // 폐물 물리 (모든 클라이언트가 같은 계산)
    for (const j of this.junk) {
      if (j.state === 'wait' && t >= j.t) { j.state = 'fall'; j.mesh.visible = true; }
      if (j.state === 'fall' || j.state === 'fly') {
        j.vy -= G * dt; j.x += j.vx * dt; j.y += j.vy * dt; j.z += j.vz * dt;
        const pad = this.padAt(j.x, j.z);
        if (pad && j.y <= j.h / 2 && j.vy < 0) { j.y = j.h / 2; j.state = 'rest'; j.vx = j.vz = 0; ctx.sfx.thud(ctx.vol(new THREE.Vector3(j.x, 0, j.z)) * 0.5); }
        if (j.y < -20) { j.state = 'gone'; j.mesh.visible = false; }
        // 내가 맞았나
        if (localActive(ctx) && j.y > local.pos.y && j.y < local.pos.y + 1.9 && Math.hypot(j.x - local.pos.x, j.z - local.pos.z) < 0.6 && j.by !== ctx.myId && !j.hitMe) {
          j.hitMe = true;
          const kx = j.state === 'fly' ? j.vx : local.pos.x - j.x, kz = j.state === 'fly' ? j.vz : local.pos.z - j.z;
          local.knock(kx || 0.01, kz || 0.01, j.state === 'fly' ? 10 : 4);
          ctx.avatars().find((a) => a.isLocal)?.avatar.knockdown();
          ctx.sfx.crush(0.6);
          if (this.carry === j.id) this.dropCarry(ctx);
        }
      }
      if (j.state === 'carried') {
        const p = j.by === ctx.myId ? local.pos : ctx.others.get(j.by)?.pos;
        if (p) { j.x = p.x; j.z = p.z; j.y = p.y + 2.1; }
      }
      j.mesh.position.set(j.x, j.y, j.z);
    }
    // 발판 게이지와 피스톤
    for (const p of this.pads) {
      const cnt = this.junk.filter((j) => j.state === 'rest' && this.padAt(j.x, j.z) === p).length;
      p.cnt = cnt;
      p.over = cnt >= LIMIT ? p.over + dt : Math.max(0, p.over - dt * 2);
      const f = Math.min(1, cnt / LIMIT);
      p.gauge.material.color.setRGB(0.25 + f * 0.75, 0.75 * (1 - f) + 0.1, 0.15);
      p.gauge.scale.x = Math.max(0.05, f);
      if (p.over >= FUSE && p.crushT < 0) { p.crushT = 0; p.over = 0; }
      if (p.crushT >= 0) {
        p.crushT += dt;
        p.piston.position.y = p.crushT < 0.25 ? 7 - 6.4 * (p.crushT / 0.25) : p.crushT < 1 ? 0.6 : Math.min(7, 0.6 + (p.crushT - 1) * 6);
        if (p.crushT > 0.25 && !p.crushed) {
          p.crushed = true; ctx.sfx.crush(1);
          for (const j of this.junk) if (j.state === 'rest' && this.padAt(j.x, j.z) === p) { j.state = 'gone'; j.mesh.visible = false; }
          if (localActive(ctx) && this.padAt(local.pos.x, local.pos.z) === p && local.pos.y < 1.5) ctx.kill('피스톤에 압사', null, { gore: 'crush' });
        }
        if (p.crushT > 2) { p.crushT = -1; p.crushed = false; }
      } else p.piston.position.y = 7 - Math.min(1, p.over / FUSE) * 1.5;
    }
    if (!localActive(ctx)) return;
    const myPad = this.padAt(local.pos.x, local.pos.z);
    if (myPad) ctx.status(`내 발판 폐물 ${myPad.cnt} / ${LIMIT}${myPad.over > 0 ? `  — 피스톤 ${Math.max(0, FUSE - myPad.over).toFixed(1)}초` : ''}`, myPad.cnt >= LIMIT ? '#e0402a' : '#c9a13b');
    ctx.meter(this.carry != null ? 'E: 던지기 (바라보는 방향)' : 'E: 가까운 폐물 들기', this.carry != null ? 1 : 0.3, '#c9a13b');
    if (input.hit('KeyE') || input.hit('Enter') || input.hit('Fire')) {
      if (this.carry != null) {
        const fwd = new THREE.Vector3(Math.sin(local.yaw), 0, Math.cos(local.yaw));
        ctx.send({ k: 'throw', id: this.carry, p: [+local.pos.x.toFixed(2), +(local.pos.y + 2.1).toFixed(2), +local.pos.z.toFixed(2)], v: [+(fwd.x * 9).toFixed(2), 5, +(fwd.z * 9).toFixed(2)] });
        this.carry = null; local.speedMul = 1;
      } else {
        let best = null, bd = 1.4;
        for (const j of this.junk) { if (j.state !== 'rest') continue; const d = Math.hypot(j.x - local.pos.x, j.z - local.pos.z); if (d < bd) { bd = d; best = j; } }
        if (best) ctx.send({ k: 'pick', id: best.id });
      }
    }
  },

  dropCarry(ctx) {
    if (this.carry == null) return;
    const l = ctx.local.pos;
    ctx.send({ k: 'throw', id: this.carry, p: [+l.x.toFixed(2), +(l.y + 1.5).toFixed(2), +l.z.toFixed(2)], v: [0, 1, 0] });
    this.carry = null; ctx.local.speedMul = 1;
  },

  onPush(ctx, m) { if (m.to === ctx.myId) this.dropCarry(ctx); },

  onNet(ctx, msg) {
    const d = msg.d; const j = this.junk[d.id]; if (!j) return;
    if (d.k === 'pick' && j.state === 'rest') {
      j.state = 'carried'; j.by = msg.id;
      if (msg.id === ctx.myId) { this.carry = j.id; ctx.local.speedMul = 0.8; }
    }
    if (d.k === 'throw' && j.state === 'carried' && j.by === msg.id) {
      j.state = 'fly'; j.hitMe = false;
      [j.x, j.y, j.z] = d.p; [j.vx, j.vy, j.vz] = d.v;
      ctx.sfx.swish(0.6);
    }
  },
};
