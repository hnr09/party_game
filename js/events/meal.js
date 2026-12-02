// 식사 시간: 감독관이 등을 돌렸을 때만 행동 버튼을 연타해 콩을 집어 먹는다.
// 감독관이 보고 있을 때 손을 움직이면 사살. 시간 안에 할당량을 못 먹으면 처분.
import * as THREE from 'three';
import { localActive, sign } from './common.js';

const QUOTA = 22; const PRESSES = 4; // 콩 한 알 = 버튼 4번(집기→들기→입→삼킴)
const TURN = 0.4; // 돌아보는 데 걸리는 시간(경고)

// 자리 배치: 긴 식탁 양옆에 마주 앉고, 감독관은 식탁 끝(머리)에 앉아 신문을 읽는다
function seatOf(i) {
  const side = i % 2; const row = Math.floor(i / 2);
  return { x: side ? 0.95 : -0.95, z: 0.7 + row * 1.15, yaw: side ? -Math.PI / 2 : Math.PI / 2 };
}

export default {
  useAction: true, hideTags: true,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080706, density: 0.04, ambient: 0x2e2620 });
    const n = Math.max(1, ctx.count); const rows = Math.ceil(n / 2);
    this.L = rows * 1.15 + 0.6;
    world.floor(0, this.L / 2, 10, this.L + 8, mat.tile, 0);
    world.box(0, 3, this.L + 3.6, 10, 6, 0.6, mat.concrete);
    world.box(-5.3, 3, this.L / 2, 0.6, 6, this.L + 8, mat.concrete);
    world.box(5.3, 3, this.L / 2, 0.6, 6, this.L + 8, mat.concrete);
    // 선반의 통조림들 (장식)
    for (let i = 0; i < 12; i++) world.box(-3 + (i % 6) * 1.2, 1.6 + Math.floor(i / 6) * 0.5, this.L + 3.15, 0.25, 0.32, 0.25, mat.metal, { collide: false });
    sign(ctx, '남기지 말 것', 0, 3.4, this.L + 3.28, Math.PI, { w: 3.2, h: 0.5 });
    // 식탁
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 });
    world.box(0, 0.74, this.L / 2, 1.3, 0.06, this.L + 0.6, wood, { collide: false });
    for (const sx of [-0.5, 0.5]) for (const sz of [0, this.L]) world.box(sx, 0.37, sz, 0.08, 0.74, 0.08, mat.rust, { collide: false });
    this.seats = [];
    for (let i = 0; i < n; i++) {
      const s = seatOf(i);
      world.box(s.x + Math.sign(s.x) * 0.12, 0.22, s.z, 0.46, 0.44, 0.48, mat.metal, { collide: false });
      world.box(s.x + Math.sign(s.x) * 0.37, 0.75, s.z, 0.05, 0.62, 0.48, mat.metal, { collide: false });
      this.seats.push(new THREE.Vector3(s.x, 0, s.z));
    }
    // 각 자리의 접시와 콩
    this.bowls = new Map();
    const order = ctx.order.length ? ctx.order : [ctx.myId];
    const beanGeo = new THREE.SphereGeometry(0.025, 6, 5);
    const beanMat = new THREE.MeshStandardMaterial({ color: 0x4a8a2a, roughness: 0.8 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.6 });
    this.seats.forEach((seat, i) => {
      const px = seat.x * 0.5;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.02, 18), plateMat);
      plate.position.set(px, 0.78, seat.z); world.root.add(plate);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10), mat.metal); can.position.set(px + (seat.x > 0 ? 0.1 : -0.1), 0.84, seat.z + 0.32); world.root.add(can);
      const beans = [];
      for (let k = 0; k < QUOTA; k++) {
        const b = new THREE.Mesh(beanGeo, beanMat);
        b.position.set(px + (rng() - 0.5) * 0.22, 0.8 + rng() * 0.03, seat.z + (rng() - 0.5) * 0.22);
        world.root.add(b); beans.push(b);
      }
      this.bowls.set(order[i], { beans, eaten: 0 });
    });
    // 감독관: 식탁 머리에 앉아 손님들 쪽(-Z)을 본다
    this.guard = ctx.makeAvatar('#2b2b2b', '감독관');
    this.guard.group.position.set(0, 0, this.L + 1.0); this.guard.group.rotation.y = Math.PI; this.guard.group.scale.setScalar(1.15);
    this.guard.isLocal = true;
    world.root.add(this.guard.group);
    world.box(0, 0.22, this.L + 1.1, 0.5, 0.44, 0.5, mat.metal, { collide: false });
    this.gpos = new THREE.Vector3(0, 1.3, this.L + 0.9);
    // 신문: 올리면 얼굴을 가린다(안 봄), 내리면 빨간 눈이 드러난다(감시)
    const c = document.createElement('canvas'); c.width = 256; c.height = 192; const gx2 = c.getContext('2d');
    gx2.fillStyle = '#cfc8b6'; gx2.fillRect(0, 0, 256, 192); gx2.fillStyle = '#222'; gx2.font = 'bold 30px serif'; gx2.fillText('STONKS', 52, 36);
    for (let y = 52; y < 186; y += 10) gx2.fillRect(12 + (y % 3) * 4, y, 110 + (y % 7) * 12, 4);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.55), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 1 }));
    this.paper.position.set(0, 1.2, 0.42); this.guard.group.add(this.paper);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2010 });
    for (const ex of [-0.06, 0.06]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.eyeMat); e.position.set(ex, 1.2, 0.24); this.guard.group.add(e); }
    world.box(0.35, 0.79, this.L + 0.1, 0.25, 0.06, 0.12, mat.dark, { collide: false }); // 권총
    world.lamp(0, 3.2, this.L / 2, 0xffc890, 20, 12, { flicker: 0.35, shadow: true });
    this.eyes = new THREE.PointLight(0xff2010, 0, 5); this.eyes.position.set(0, 1.9, this.L + 0.6); world.root.add(this.eyes);
    // 포크(젓가락)
    for (const { avatar } of ctx.avatars()) {
      const g = new THREE.Group();
      for (const dx of [-0.012, 0.012]) { const cc = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.24), mat.dark); cc.position.set(dx, 0, 0.1); g.add(cc); }
      avatar.holdProp(g);
    }
    // 감독관 일정: watch(감시) / away(신문) / fake(흘깃) / turn(내리는 중)
    this.phases = [];
    let t = 0;
    while (t < ctx.tEnd + 5) {
      const r = rng();
      if (r < 0.2) { this.phases.push({ t, k: 'watch' }); t += 3 + rng() * 2.5; }
      else { this.phases.push({ t, k: 'watch' }); t += 0.8 + rng() * 1.6; }
      this.phases.push({ t, k: 'away' }); t += 1.2 + rng() * 2.6;
      if (rng() < 0.3) { this.phases.push({ t, k: 'fake' }); t += 0.45; this.phases.push({ t, k: 'away' }); t += 0.6 + rng() * 1.5; }
      this.phases.push({ t, k: 'turn' }); t += TURN;
    }
    this.presses = 0; this.eaten = 0; this.cur = null;
  },
  spawn(ctx, i) { const s = seatOf(i); return { pos: [s.x, 0, s.z], yaw: s.yaw }; },
  // 식탁 끝에서 식탁 전체와 감독관을 내려다보는 시점
  camera(ctx) { return { pos: new THREE.Vector3(0, 3.1, -2.4), look: new THREE.Vector3(0, 0.7, this.L * 0.55), fov: 58 }; },

  phase(t) { let p = this.phases[0]; for (const x of this.phases) { if (x.t <= t) p = x; else break; } return p; },

  update(ctx, dt, t) {
    const p = t < 0 ? { k: 'watch', t: -9 } : this.phase(t);
    // 감독관 회전: watch=식탁 쪽(-X), away=벽 쪽(+X), turn=돌아보는 중, fake=반쯤 돌렸다 다시
    const WATCH = -Math.PI / 2, AWAY = Math.PI / 2;
    let yaw = WATCH;
    if (p.k === 'away') yaw = AWAY;
    if (p.k === 'turn') yaw = AWAY + (WATCH - AWAY) * Math.min(1, (t - p.t) / TURN);
    if (p.k === 'fake') yaw = AWAY + (WATCH - AWAY) * 0.45 * Math.sin(Math.min(1, (t - p.t) / 0.45) * Math.PI);
    // 감독관은 항상 손님 쪽을 향하고, 신문 높이로 보는지 안 보는지 표현한다
    const g = this.guard.group;
    this.guard.animate(dt, 0, { seated: true });
    let lower = 1; // 1 = 신문 내림(감시), 0 = 올림(안 봄)
    if (p.k === 'away') lower = 0;
    if (p.k === 'turn') lower = Math.min(1, (t - p.t) / TURN);
    if (p.k === 'fake') lower = 0.55 * Math.sin(Math.min(1, (t - p.t) / 0.45) * Math.PI);
    this.paper.position.y = 1.2 - lower * 0.45;
    this.paper.rotation.x = lower * 0.5;
    this.eyes.intensity = lower > 0.5 ? 8 : 0;
    // 모두에게 똑같이 보이는 상태 표시
    if (t >= 0) {
      if (p.k === 'away') ctx.status('📰 신문 읽는 중 — 먹어라', '#8fb27b');
      else if (p.k === 'watch') ctx.status('👁 보고 있다 — 멈춰', '#e0402a');
      else ctx.status('⚠ 신문이 내려간다…', '#e3b04b');
    }
    if (this.cur !== p) { this.cur = p; if (p.k === 'turn' || p.k === 'fake') ctx.sfx.creak(); if (p.k === 'away') ctx.sfx.tick(); }

    const { local, input } = ctx;
    local.seated = true; local.frozen = true;
    if (!localActive(ctx)) { local.hand = 0; return; }
    // 콩 집기
    if (input.actionHit) {
      const seen = (p.k === 'watch' && t - p.t > 0.12) || (p.k === 'fake' && t - p.t > 0.12 && t - p.t < 0.35);
      if (seen) {
        ctx.sfx.gunshot(); ctx.fx.tracer(this.gpos.clone(), local.head);
        ctx.kill('식사 중 적발 — 사살');
        return;
      }
      this.presses++;
      if (this.presses >= PRESSES) {
        this.presses = 0; this.eaten++;
        ctx.sfx.beep(500 + this.eaten * 20, 0.6);
        ctx.send({ k: 'eat', n: this.eaten });
      }
    }
    local.hand = this.presses / (PRESSES - 1);
    ctx.meter(`콩 ${this.eaten} / ${QUOTA}`, this.eaten / QUOTA, this.eaten >= QUOTA ? '#6aa05a' : '#c9a13b');
    if (this.eaten >= QUOTA) { local.hand = 0; ctx.finish(); return; }
    // 시간 종료 직전에도 다 못 먹었으면 처분
    if (t >= (ctx.duration - 0.8) * ctx.k) ctx.kill('배급량 미달 — 처분');
  },

  onNet(ctx, msg) {
    if (msg.d.k !== 'eat') return;
    const bowl = this.bowls.get(msg.id); if (!bowl) return;
    while (bowl.eaten < msg.d.n && bowl.eaten < bowl.beans.length) bowl.beans[bowl.eaten++].visible = false;
  },
};
