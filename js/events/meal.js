// 식사 시간: 감독관이 등을 돌렸을 때만 행동 버튼을 연타해 콩을 집어 먹는다.
// 감독관이 보고 있을 때 손을 움직이면 사살. 시간 안에 할당량을 못 먹으면 처분.
import * as THREE from 'three';
import { diningRow, seatSpawn, localActive, sign } from './common.js';

const QUOTA = 22; const PRESSES = 4; // 콩 한 알 = 버튼 4번(집기→들기→입→삼킴)
const TURN = 0.4; // 돌아보는 데 걸리는 시간(경고)

export default {
  useAction: true,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x080706, density: 0.04, ambient: 0x2e2620 });
    world.floor(0, 2, 16, 14, mat.tile, 0);
    world.box(0, 3, 9.2, 16, 6, 0.6, mat.concrete);
    world.box(0, 3, -5.2, 16, 6, 0.6, mat.concrete);
    world.box(-8.3, 3, 2, 0.6, 6, 14, mat.concrete);
    world.box(8.3, 3, 2, 0.6, 6, 14, mat.concrete);
    sign(ctx, '남기지 말 것', 0, 4.2, 8.85, Math.PI, { w: 5, h: 0.8 });
    this.seats = diningRow(ctx, { z: 0 });
    // 각 자리의 그릇과 콩
    this.bowls = new Map();
    const order = ctx.order.length ? ctx.order : [ctx.myId];
    const beanGeo = new THREE.SphereGeometry(0.025, 6, 5);
    const beanMat = new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 0.8 });
    this.seats.forEach((seat, i) => {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.08, 14, 1, true), mat.metal);
      bowl.position.set(seat.x, 0.81, seat.z + 0.45); world.root.add(bowl);
      const beans = [];
      for (let k = 0; k < QUOTA; k++) {
        const b = new THREE.Mesh(beanGeo, beanMat);
        b.position.set(seat.x + (rng() - 0.5) * 0.18, 0.8 + rng() * 0.04, seat.z + 0.45 + (rng() - 0.5) * 0.18);
        world.root.add(b); beans.push(b);
      }
      this.bowls.set(order[i], { beans, eaten: 0 });
    });
    // 감독관
    this.guard = ctx.makeAvatar('#2b2b2b', '감독관');
    this.guard.group.position.set(0, 0, 5.5); this.guard.group.scale.setScalar(1.25);
    this.guard.isLocal = true; // 이름표 숨김
    world.root.add(this.guard.group);
    const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.9), mat.dark); rifle.position.set(0, -0.05, 0.3);
    this.guard.holdProp(rifle);
    this.guardLamp = world.spot(0, 4.5, 5.5, 0, 0, 0, 0xffe8c0, 120, 0.7, 12, true);
    world.lamp(0, 4.2, 1, 0xffb070, 22, 14, { flicker: 0.4, shadow: true });
    this.eyes = new THREE.PointLight(0xff2010, 0, 6); this.eyes.position.set(0, 2.4, 5.2); world.root.add(this.eyes);
    // 젓가락
    for (const { avatar } of ctx.avatars()) {
      const g = new THREE.Group();
      for (const dx of [-0.012, 0.012]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.24), mat.dark); c.position.set(dx, 0, 0.1); g.add(c); }
      avatar.holdProp(g);
    }
    // 감독관 일정: away(등 돌림) → turn(돌아보는 중) → watch(감시)
    this.phases = [];
    let t = 0;
    while (t < ctx.tEnd + 5) {
      const r = rng();
      if (r < 0.2) { this.phases.push({ t, k: 'watch' }); t += 3 + rng() * 2.5; }        // 길게 노려봄
      else { this.phases.push({ t, k: 'watch' }); t += 0.8 + rng() * 1.6; }
      this.phases.push({ t, k: 'away' }); t += 1.2 + rng() * 2.6;
      if (rng() < 0.3) {                                                               // 흘깃 보는 척 → 다시 돌아감
        this.phases.push({ t, k: 'fake' }); t += 0.45;
        this.phases.push({ t, k: 'away' }); t += 0.6 + rng() * 1.5;
      }
      this.phases.push({ t, k: 'turn' }); t += TURN;
    }
    this.presses = 0; this.eaten = 0; this.cur = null;
  },
  spawn(ctx, i) { return seatSpawn(ctx, i); },

  phase(t) { let p = this.phases[0]; for (const x of this.phases) { if (x.t <= t) p = x; else break; } return p; },

  update(ctx, dt, t) {
    const p = t < 0 ? { k: 'watch', t: -9 } : this.phase(t);
    // 감독관 회전: watch=식탁 쪽, away=등, turn=돌아보는 중
    let yaw = Math.PI;
    if (p.k === 'away') yaw = 0;
    if (p.k === 'turn') yaw = Math.PI * Math.min(1, (t - p.t) / TURN);
    if (p.k === 'fake') yaw = Math.PI * 0.45 * Math.sin(Math.min(1, (t - p.t) / 0.45) * Math.PI); // 고개만 반쯤 돌렸다가 다시
    const g = this.guard.group; g.rotation.y += (yaw - g.rotation.y) * Math.min(1, dt * 12);
    this.guard.animate(dt, 0, {});
    this.eyes.intensity = p.k === 'watch' ? 8 : p.k === 'turn' ? 4 : 0;
    if (this.cur !== p) { this.cur = p; if (p.k === 'turn' || p.k === 'fake') ctx.sfx.creak(); if (p.k === 'away') ctx.sfx.tick(); }

    const { local, input } = ctx;
    local.seated = true; local.frozen = true;
    if (!localActive(ctx)) { local.hand = 0; return; }
    // 콩 집기
    if (input.actionHit) {
      const seen = (p.k === 'watch' && t - p.t > 0.12) || (p.k === 'fake' && t - p.t > 0.12 && t - p.t < 0.35);
      if (seen) {
        ctx.sfx.gunshot(); ctx.fx.tracer(new THREE.Vector3(0, 2, 5.3), local.head);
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
    if (p.k === 'watch') ctx.center('감시 중 — 멈춰', 0.1);
    else if (p.k === 'turn' || p.k === 'fake') ctx.center('돌아본다…?', 0.1);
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
