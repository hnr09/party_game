// 감염 사무실 (탑다운): 복도와 방 6개로 된 사무실. 서류함과 책상 서랍을 열어(E 누르고 있기) 백신 주사기를 찾아라.
// 찾는 순간 정전 → 숨바꼭질. 찾은 사람이 술래(손전등)가 되어 닿는 사람을 감염시키고, 감염자도 술래 편이 된다.
// 술래 화면에는 숨은 사람이 손전등 빛 안·아주 가까이·불 켜진 방에 있을 때만 보인다. 60초 버티면 숨은 사람 승리.
import * as THREE from 'three';
import { localActive, sign, emissiveMat } from './common.js';

const HX = 16, HZ = 12, CW = 1.6; // 복도 반폭
const SURVIVE = 60, AUTO = 30, OPEN_T = 0.6;
const CONE = 0.55, RANGE = 12, NEAR = 2.2;

export default {
  view: 'top', topView: { dist: 16, pitch: -1.12, yaw: 0 },
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x08090a, density: 0.03, ambient: 0x2c2e30 });
    world.floor(0, 0, HX * 2, HZ * 2, mat.tile, 0, 1, { uv: 0.6 });
    const carpet = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 1 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.85 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x7a8088, roughness: 0.6, metalness: 0.4 });
    const W = (x, z, w, d) => world.box(x, 1.4, z, w, 2.8, d, wallMat, { uv: 0.4 });
    // 바깥 벽
    W(0, -HZ - 0.2, HX * 2 + 0.4, 0.4); W(0, HZ + 0.2, HX * 2 + 0.4, 0.4); W(-HX - 0.2, 0, 0.4, HZ * 2); W(HX + 0.2, 0, 0.4, HZ * 2);
    // 방 정의: [x0, x1, 북(1)/남(-1), 이름]
    this.rooms = [[-HX, -5, 1, '사무실 A'], [-5, 5, 1, '회의실'], [5, HX, 1, '사무실 B'], [-HX, -6, -1, '탕비실'], [-6, 4, -1, '부장실'], [4, HX, -1, '자료실']];
    // 복도 벽 (방마다 문 하나)
    for (const side of [1, -1]) {
      const z = side * CW;
      const doors = this.rooms.filter((r) => r[2] === side).map((r) => (r[0] + r[1]) / 2 + (rng() - 0.5) * 2);
      let x = -HX;
      for (const dx of doors) { W((x + dx - 0.9) / 2, z, dx - 0.9 - x, 0.25); x = dx + 0.9; world.box(dx, 2.65, z, 1.8, 0.3, 0.25, wallMat, { collide: false }); }
      W((x + HX) / 2, z, HX - x, 0.25);
    }
    // 방 사이 벽
    // 연결문이 있는 벽은 문 틈을 낸다 → 복도와 방을 도는 순환 경로(도망칠 길). 탕비실 쪽 벽은 막혀 있어 막다른 곳
    for (const [x, side, door] of [[-5, 1, true], [5, 1, true], [-6, -1, false], [4, -1, true]]) {
      const z0 = side * CW, z1 = side * HZ;
      if (!door) { W(x, (z0 + z1) / 2, 0.25, HZ - CW); continue; }
      const dz = side * (CW + 2.5 + rng() * (HZ - CW - 5));   // 문 위치
      const a = Math.min(z0, z1), b = Math.max(z0, z1);
      W(x, (a + dz - 0.9) / 2, 0.25, dz - 0.9 - a); W(x, (dz + 0.9 + b) / 2, 0.25, b - dz - 0.9);
      world.box(x, 2.65, dz, 0.25, 0.3, 1.8, wallMat, { collide: false });
    }
    // 탕비실 구석의 작은 창고 (문 하나 — 숨기 좋지만 몰리면 잡힌다)
    W(-12.5, -5.15, 0.25, 1.1); W(-12.5, -7.25, 0.25, 1.1); W(-14.4, -4.6, 3.6, 0.25); W(-14.4, -7.8, 3.6, 0.25);
    world.box(-12.5, 2.65, -6.2, 0.25, 0.3, 1.0, wallMat, { collide: false });
    world.box(-15.4, 0.6, -6.2, 0.8, 1.2, 2.4, mat.rust); // 창고 선반
    // 방 바닥 카펫과 이름표
    for (const [x0, x1, side, name] of this.rooms) {
      const cz = side * (CW + (HZ - CW) / 2);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.4, HZ - CW - 0.4), carpet); c.rotation.x = -Math.PI / 2; c.position.set((x0 + x1) / 2, 0.01, cz); world.root.add(c);
      const lab = sign(ctx, name, (x0 + x1) / 2, 0.02, side * (CW + 0.6), 0, { w: 2.2, h: 0.5, color: '#c9c1b4' }); lab.rotation.set(-Math.PI / 2, 0, Math.PI); // 카메라가 남→북을 보므로 뒤집어 놓는다
    }
    // ---- 가구와 서랍 ----
    this.drawers = [];
    const addDrawer = (mesh, dir) => { mesh.userData.home = mesh.position.clone(); this.drawers.push({ mesh, dir, open: 0, opened: false }); };
    // 서류함: 3단 서랍, face = 서랍이 열리는 방향(월드)
    const cabinet = (x, z, face) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(face.x, face.z); world.root.add(g);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.35, 0.6), steel); body.position.y = 0.675; body.castShadow = true; g.add(body);
      world.box(x, 0.675, z, Math.abs(face.x) > 0.5 ? 0.6 : 0.8, 1.35, Math.abs(face.x) > 0.5 ? 0.8 : 0.6, steel, { collide: true, cast: false }).visible = false;
      for (let k = 0; k < 3; k++) {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.56), steel.clone()); d.position.set(0, 0.25 + k * 0.42, 0.03); d.castShadow = true; g.add(d);
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03), mat.dark); h.position.set(0, 0, 0.29); d.add(h);
        addDrawer(d, new THREE.Vector3(0, 0, 1));
        d.userData.world = new THREE.Vector3(x + face.x * 0.4, 0, z + face.z * 0.4);
      }
    };
    // 책상: 상판·모니터·의자·서랍 하나
    const desk = (x, z, face) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(face.x, face.z); world.root.add(g);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.8), wood); top.position.y = 0.75; top.castShadow = true; g.add(top);
      for (const sx of [-0.75, 0.75]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.75, 0.75), wood); leg.position.set(sx, 0.375, 0); g.add(leg); }
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.04), mat.dark); mon.position.set(0, 1.0, -0.25); g.add(mon);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), emissiveMat(0x3a6a8a, 0.6)); scr.position.set(0, 1.0, -0.228); g.add(scr);
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat.dark); chair.position.set(0, 0.25, 0.75); g.add(chair);
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.6), wood.clone()); d.position.set(0.5, 0.64, 0.05); g.add(d);
      addDrawer(d, new THREE.Vector3(0, 0, 1)); d.userData.world = new THREE.Vector3(x + face.x * 0.7, 0, z + face.z * 0.7);
      world.box(x, 0.4, z, Math.abs(face.x) > 0.5 ? 0.8 : 1.6, 0.8, Math.abs(face.x) > 0.5 ? 1.6 : 0.8, wood, { cast: false }).visible = false;
    };
    // 옷장: 앞이 열린 상자 — 안에 들어가 숨을 수 있다
    const wardrobe = (x, z, face) => {
      const side = Math.abs(face.x) > 0.5;
      const w = 1.0, d = 0.9, h = 2.1;
      // 뒷판과 옆판 (앞은 열림)
      const bx = x - face.x * d / 2, bz = z - face.z * d / 2;
      world.box(bx, h / 2, bz, side ? 0.08 : w, h, side ? w : 0.08, wood);
      for (const s of [-1, 1]) world.box(x + (side ? 0 : s * w / 2), h / 2, z + (side ? s * w / 2 : 0), side ? d : 0.08, h, side ? 0.08 : d, wood);
      world.box(x, h + 0.04, z, side ? d : w, 0.08, side ? w : d, wood);
    };
    const N = new THREE.Vector3(0, 0, -1), S = new THREE.Vector3(0, 0, 1), E = new THREE.Vector3(1, 0, 0), Wd = new THREE.Vector3(-1, 0, 0);
    // 사무실 A
    for (const [x, z] of [[-13, 5], [-9, 5], [-13, 8.5], [-9, 8.5]]) desk(x, z, N);
    for (const x of [-15, -14, -13]) cabinet(x, HZ - 0.45, N);
    wardrobe(-6, HZ - 0.6, N);
    // 회의실
    world.box(0, 0.75, 6.5, 5, 0.08, 1.8, wood); for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) world.box(i * 1.1, 0.25, 6.5 + s * 1.3, 0.45, 0.5, 0.45, mat.dark, { collide: false });
    cabinet(-4.3, 10.8, E); cabinet(4.3, 10.8, Wd); cabinet(4.3, 3, Wd);
    // 사무실 B
    for (const [x, z] of [[8, 4.5], [12, 4.5], [8, 8], [12, 8]]) desk(x, z, N);
    for (const x of [14, 15]) cabinet(x, HZ - 0.45, N);
    cabinet(HX - 0.45, 4, Wd); wardrobe(6, HZ - 0.6, N);
    // 탕비실
    world.box(-12, 0.5, -HZ + 0.5, 6, 1, 0.8, wood); for (const x of [-14, -12, -10]) cabinet(x, -HZ + 1.3, S);
    world.box(-8, 0.4, -6, 2.4, 0.8, 0.9, new THREE.MeshStandardMaterial({ color: 0x5a3a3a, roughness: 1 })); // 소파
    world.box(-7, 0.75, -HZ + 0.5, 0.6, 1.5, 0.6, steel); // 냉장고
    // 부장실
    desk(-1, -6, S); world.box(-1, 1.1, -HZ + 0.4, 6, 2.2, 0.5, wood); // 책장
    cabinet(-5.3, -4, E); cabinet(3.3, -8, Wd); wardrobe(2.8, -HZ + 0.6, S);
    // 자료실: 서류함 줄 (미로처럼)
    for (const z of [-4, -7, -10]) for (const x of [6, 7, 10, 11, 14]) cabinet(x, z, z === -10 ? N : S);
    wardrobe(HX - 0.6, -3, Wd);
    // 천장등 (정전 뒤 무작위로 잠깐 켜짐)
    this.roomLights = this.rooms.map(([x0, x1, side]) => { const l = new THREE.PointLight(0xfff0d0, 0, 12, 1.4); l.position.set((x0 + x1) / 2, 2.6, side * (CW + (HZ - CW) / 2)); world.root.add(l); return l; });
    world.lamp(-8, 2.7, 0, 0xfff0d8, 14, 14, { flicker: 0.2, bulb: false });
    world.lamp(8, 2.7, 0, 0xfff0d8, 14, 14, { flicker: 0.2, bulb: false });
    this.vaccine = Math.floor(rng() * this.drawers.length);
    this.vial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 8).rotateZ(Math.PI / 2), emissiveMat(0x40ff60, 2));
    this.vial.visible = false; world.root.add(this.vial);
    this.flicks = Array.from({ length: 40 }, () => ({ room: Math.floor(rng() * this.rooms.length), dt: 3 + rng() * 5, dur: 2 + rng() * 3 }));
    // 손전등 (술래만 켜진다)
    for (const { avatar } of ctx.avatars()) {
      const sl = new THREE.SpotLight(0xfff4d8, 0, RANGE + 2, CONE, 0.45, 1.2);
      sl.position.set(0, 1.3, 0.2); const tg = new THREE.Object3D(); tg.position.set(0, 0.1, 4);
      avatar.group.add(sl, tg); sl.target = tg; avatar.flash = sl; avatar.props.push(sl, tg);
    }
    this.sceneLights = world.root.children.filter((o) => o.isAmbientLight || o.isHemisphereLight || o.isDirectionalLight || (o.isPointLight && !this.roomLights.includes(o)));
    this.baseI = this.sceneLights.map((l) => l.intensity);
    this.foundT = null; this.holder = null; this.infected = new Set(); this.searching = 0; this.litRooms = new Set();
  },
  spawn(ctx, i) { return { pos: [-6 + (i % 4) * 1.4 + (i >= 4 ? 0.7 : 0), 0.05, i < 4 ? -0.5 : 0.6], yaw: 0 }; },

  isSeeker(id) { return id === this.holder || this.infected.has(id); },
  roomOf(p) { return this.rooms.findIndex(([x0, x1, side]) => p.x > x0 && p.x < x1 && side * p.z > CW); },

  // 술래에게는 숨은 사람이 손전등 빛 안·가까이·불 켜진 방에서만 보인다
  avatarVisible(ctx, r) {
    if (this.foundT == null || !this.isSeeker(ctx.myId) || this.isSeeker(r.id) || !ctx.local.alive) return true;
    const me = ctx.local.pos; const d = r.pos.clone().sub(me); d.y = 0; const dist = d.length();
    if (dist < NEAR) return true;
    if (r.speed > 6) return true; // 뛰면 발소리로 들킨다 (걸으면 조용)
    if (this.litRooms.has(this.roomOf(r.pos))) return true;
    const fwd = new THREE.Vector3(Math.sin(ctx.local.yaw), 0, Math.cos(ctx.local.yaw));
    if (dist > RANGE || fwd.dot(d.normalize()) < Math.cos(CONE)) return false;
    const o = me.clone().add(new THREE.Vector3(0, 1.3, 0)); const to = r.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
    const ray = new THREE.Ray(o, to.clone().sub(o).normalize()); const h = new THREE.Vector3();
    for (const c of ctx.world.colliders) if (c.box.max.y > 1.1 && ray.intersectBox(c.box, h) && h.distanceTo(o) < dist - 0.3) return false;
    return true;
  },

  update(ctx, dt, t) {
    const { local, input } = ctx;
    const dark = this.foundT != null;
    // 서랍 열림 애니메이션
    for (const dr of this.drawers) {
      dr.open += ((dr.opened ? 1 : 0) - dr.open) * Math.min(1, dt * 8);
      dr.mesh.position.copy(dr.mesh.userData.home).addScaledVector(dr.dir, dr.open * 0.38);
    }
    this.sceneLights.forEach((l, i) => { l.intensity = this.baseI[i] * (dark ? 0.08 : 1); });
    this.litRooms = new Set();
    if (dark) {
      const el = t - this.foundT; let acc = 0;
      for (const f of this.flicks) { acc += f.dt; if (el > acc && el < acc + f.dur) this.litRooms.add(f.room); }
    }
    this.roomLights.forEach((l, i) => { l.intensity = dark ? (this.litRooms.has(i) ? 16 : 0) : 10; });
    for (const { id, avatar } of ctx.avatars()) {
      if (avatar.flash) avatar.flash.intensity = dark && this.isSeeker(id) ? 90 : 0;
      if (dark && this.isSeeker(id) && avatar.cloth) avatar.cloth.color.setHex(0x3e5a32);
    }
    if (ctx.isHost && this.foundT == null && t >= AUTO) {
      const ps = ctx.livePlayers(); if (ps.length) ctx.send({ k: 'got', id: ps[Math.floor(Math.random() * ps.length)].id });
    }
    if (this.foundT == null) ctx.status(`서랍을 열어 백신 주사기를 찾아라 (E 누르고 있기) — ${Math.max(0, AUTO - t).toFixed(0)}초`, '#c9a13b');
    else {
      const left = Math.max(0, SURVIVE - (t - this.foundT)).toFixed(0);
      ctx.status(this.isSeeker(ctx.myId) ? `술래: 숨은 사람을 찾아 감염시켜라 — ${left}초` : `숨어라 — ${left}초 (뛰면 발소리로 들킨다)`, this.isSeeker(ctx.myId) ? '#6aff7a' : '#e0402a');
    }
    if (!localActive(ctx)) return;
    local.speedMul = dark && this.isSeeker(ctx.myId) ? 1.08 : 1;
    if (this.foundT == null) {
      let near = null, bd = 1.25;
      for (const dr of this.drawers) { if (dr.opened) continue; const w = dr.mesh.userData.world; const d = Math.hypot(w.x - local.pos.x, w.z - local.pos.z); if (d < bd) { bd = d; near = dr; } }
      if (near && input.action) {
        this.searching += dt; ctx.meter('서랍 여는 중…', this.searching / OPEN_T, '#c9a13b');
        if (this.searching >= OPEN_T) { this.searching = 0; ctx.send({ k: 'open', i: this.drawers.indexOf(near) }); }
      } else { this.searching = 0; if (near) ctx.meter('E를 누르고 있으면 서랍을 연다', 0.2, '#c9a13b'); }
    }
    if (dark && this.isSeeker(ctx.myId)) {
      for (const r of ctx.aliveRemotes()) if (!this.isSeeker(r.id) && r.pos.distanceTo(local.pos) < 0.95 && !this.sentInf?.has(r.id)) {
        (this.sentInf ||= new Set()).add(r.id); ctx.send({ k: 'inf', id: r.id });
      }
    }
    if (dark && t - this.foundT >= SURVIVE) {
      if (this.isSeeker(ctx.myId)) ctx.kill('술래 편 — 처분', null, { gore: 'shock' }); else ctx.finish();
    }
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'open') {
      const dr = this.drawers[d.i]; if (!dr || dr.opened) return;
      dr.opened = true; ctx.sfx.click();
      if (d.i === this.vaccine && this.foundT == null) {
        const p = new THREE.Vector3(); dr.mesh.getWorldPosition(p);
        this.vial.position.copy(p).add(new THREE.Vector3(0, 0.15, 0)); this.vial.visible = true;
        this.found(ctx, msg.id, msg.st);
      }
    }
    if (d.k === 'got' && this.foundT == null) this.found(ctx, d.id, msg.st);
    if (d.k === 'inf' && this.foundT != null && !this.infected.has(d.id)) {
      this.infected.add(d.id); ctx.sfx.zap(0.8);
      ctx.feed(`잡힘: ${d.id === ctx.myId ? '나' : ctx.others.get(d.id)?.name || '?'}`, '#6aff7a');
      if (d.id === ctx.myId) ctx.center('잡혔다 — 이제 술래 편이다', 3);
    }
  },
  found(ctx, id, st) {
    this.foundT = ctx.serverToT(st); this.holder = id;
    ctx.sfx.alarm();
    ctx.center(id === ctx.myId ? '백신을 찾았다 — 너는 술래다' : '누군가 백신을 찾았다 — 정전! 숨어라', 3);
    setTimeout(() => { this.vial.visible = false; }, 1500);
  },
};
