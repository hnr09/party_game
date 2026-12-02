// 감염 사무실 (탑다운): 사무실 서랍을 뒤져(E) 초록 주사기를 찾아라. 누군가 찾는 순간 정전 — 손전등만 남는다.
// 주사기를 든 사람은 닿는 사람을 감염시키고, 감염자도 남을 감염시킨다. 발견 후 60초 버티면 생존자 승리.
import * as THREE from 'three';
import { localActive, sign } from './common.js';

const HX = 15, HZ = 11; const SURVIVE = 60; const AUTO = 30;

export default {
  view: 'top', topView: { dist: 18, pitch: -1.1, yaw: 0 },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x08090a, density: 0.03, ambient: 0x2a2c2e });
    world.floor(0, 0, HX * 2, HZ * 2, mat.tile, 0, 1, { uv: 0.5 });
    const W = (x, z, w, d) => world.box(x, 1.4, z, w, 2.8, d, mat.concrete, { uv: 0.4 });
    // 바깥 벽
    W(0, -HZ - 0.3, HX * 2 + 0.6, 0.6); W(0, HZ + 0.3, HX * 2 + 0.6, 0.6); W(-HX - 0.3, 0, 0.6, HZ * 2); W(HX + 0.3, 0, 0.6, HZ * 2);
    // 방 칸막이 (문 틈 포함): 3x2 방
    for (const x of [-5, 5]) { W(x, -7.5, 0.3, 7); W(x, 7.5, 0.3, 7); W(x, 0, 0.3, 3.2); }
    for (const z of [0]) { for (const [x0, x1] of [[-HX, -9], [-6.5, -3.5], [-1.2, 1.2], [3.5, 6.5], [9, HX]]) W((x0 + x1) / 2, z, x1 - x0, 0.3); }
    // 책상과 서랍장
    this.drawers = [];
    const rooms = [[-10, -5.5], [0, -5.5], [10, -5.5], [-10, 5.5], [0, 5.5], [10, 5.5]];
    for (const [rx, rz] of rooms) {
      for (let k = 0; k < 2; k++) world.box(rx + (k ? 1.8 : -1.8), 0.4, rz + (rng() - 0.5) * 2, 1.6, 0.8, 0.8, mat.rust);
      for (let k = 0; k < 2; k++) {
        const x = rx + (rng() - 0.5) * 7, z = rz + (rz < 0 ? -3.6 : 3.6);
        const m = world.box(x, 0.6, z, 0.9, 1.2, 0.6, mat.metal);
        this.drawers.push({ x, z, m, searched: false });
      }
      // 방마다 천장등 (정전 뒤 무작위로 잠깐 켜짐)
    }
    this.roomLights = rooms.map(([x, z]) => { const l = new THREE.PointLight(0xfff0d0, 22, 12, 1.4); l.position.set(x, 2.6, z); world.root.add(l); return l; });
    this.syringeAt = Math.floor(rng() * this.drawers.length);
    this.flicks = Array.from({ length: 40 }, () => ({ room: Math.floor(rng() * rooms.length), dt: 4 + rng() * 6, dur: 2 + rng() * 3 }));
    // 손전등: 모든 사람 손에
    for (const { avatar } of ctx.avatars()) {
      const s = new THREE.SpotLight(0xfff4d8, 0, 14, 0.5, 0.5, 1.2);
      s.position.set(0, 1.3, 0.2); const tg = new THREE.Object3D(); tg.position.set(0, 0.2, 4);
      avatar.group.add(s, tg); s.target = tg; avatar.flash = s;
      avatar.props.push(s, tg); // 라운드가 끝나면 함께 제거
    }
    this.sceneLights = world.root.children.filter((o) => o.isAmbientLight || o.isHemisphereLight || (o.isDirectionalLight));
    this.baseI = this.sceneLights.map((l) => l.intensity);
    this.foundT = null; this.holder = null; this.infected = new Set(); this.searching = 0; this.searchTarget = null;
  },
  spawn(ctx, i) { return { pos: [-3 + (i % 4) * 2, 0.05, i < 4 ? -1.2 : 1.2], yaw: 0 }; },

  isZombie(id) { return id === this.holder || this.infected.has(id); },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    const dark = this.foundT != null;
    // 정전: 전체 조명을 낮추고 방 불빛은 가끔만
    this.sceneLights.forEach((l, i) => { l.intensity = this.baseI[i] * (dark ? 0.12 : 1); });
    if (dark) {
      const el = t - this.foundT; let acc = 0; const on = new Set();
      for (const f of this.flicks) { acc += f.dt; if (el > acc && el < acc + f.dur) on.add(f.room); }
      this.roomLights.forEach((l, i) => { l.intensity = on.has(i) ? 18 : 0; });
    }
    for (const { id, avatar } of ctx.avatars()) {
      if (avatar.flash) avatar.flash.intensity = dark ? 70 : 0;
      if (this.isZombie(id) && avatar.cloth) { avatar.cloth.color.setHex(0x3e5a32); avatar.cloth.emissive?.setHex(0x0a2008); }
    }
    // 방장: 아무도 못 찾으면 30초 뒤 자동 지급
    if (ctx.isHost && this.foundT == null && t >= AUTO) {
      const ps = ctx.livePlayers(); if (ps.length) ctx.send({ k: 'got', id: ps[Math.floor(Math.random() * ps.length)].id });
    }
    if (this.foundT == null) ctx.status(`서랍을 뒤져 주사기를 찾아라 (E) — ${Math.max(0, AUTO - t).toFixed(0)}초`, '#c9a13b');
    else ctx.status(`${this.isZombie(ctx.myId) ? '감염자: 남을 잡아라' : '도망쳐라'} — ${Math.max(0, SURVIVE - (t - this.foundT)).toFixed(0)}초`, this.isZombie(ctx.myId) ? '#6aff7a' : '#e0402a');
    if (!localActive(ctx)) return;
    local.speedMul = this.isZombie(ctx.myId) ? 1.12 : 1;
    // 서랍 뒤지기
    if (this.foundT == null) {
      const near = this.drawers.find((d) => !d.searched && Math.hypot(d.x - local.pos.x, d.z - local.pos.z) < 1.3);
      if (near && (input.action)) {
        this.searching += dt; ctx.meter('뒤지는 중…', this.searching / 0.8, '#c9a13b');
        if (this.searching >= 0.8) { this.searching = 0; ctx.send({ k: 'search', i: this.drawers.indexOf(near) }); }
      } else { this.searching = 0; if (near) ctx.meter('E를 누르고 있어 서랍 뒤지기', 0.2, '#c9a13b'); }
    }
    // 감염: 좀비가 생존자에게 닿으면
    if (this.foundT != null && this.isZombie(ctx.myId)) {
      for (const r of ctx.aliveRemotes()) if (!this.isZombie(r.id) && r.pos.distanceTo(local.pos) < 0.95 && !this.sentInf?.has(r.id)) {
        (this.sentInf ||= new Set()).add(r.id); ctx.send({ k: 'inf', id: r.id });
      }
    }
    // 결과
    if (this.foundT != null && t - this.foundT >= SURVIVE) {
      if (this.isZombie(ctx.myId)) ctx.kill('감염됨 — 처분', null, { gore: 'shock' }); else ctx.finish();
    }
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'search') {
      const dr = this.drawers[d.i]; if (!dr || dr.searched) return;
      dr.searched = true; dr.m.material = ctx.mat.dark; ctx.sfx.click();
      if (d.i === this.syringeAt && this.foundT == null) this.found(ctx, msg.id, msg.st);
    }
    if (d.k === 'got' && this.foundT == null) this.found(ctx, d.id, msg.st);
    if (d.k === 'inf' && this.foundT != null && !this.infected.has(d.id)) {
      this.infected.add(d.id); ctx.sfx.zap(0.8);
      ctx.feed(`감염: ${d.id === ctx.myId ? '나' : ctx.others.get(d.id)?.name || '?'}`, '#6aff7a');
      if (d.id === ctx.myId) ctx.center('감염됐다 — 이제 사냥하라', 3);
    }
  },
  found(ctx, id, st) {
    this.foundT = ctx.serverToT(st); this.holder = id;
    ctx.sfx.alarm(); ctx.center(id === ctx.myId ? '주사기를 찾았다 — 감염시켜라' : '누군가 주사기를 찾았다 — 정전', 3);
  },
};
