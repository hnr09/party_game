// 감시탑: 한 명이 초소에서 저격, 나머지는 초소를 지나 아래 지하 통로까지 도달해야 한다.
import * as THREE from 'three';
import { sign, spawnRow, localActive } from './common.js';

const POST = { x: 0, y: 9, z: 100 }; // 초소 바닥 중심
const FIELD = { x0: -22, x1: 22, z0: -4, z1: 128 };
const COOLDOWN = 1.6; // 볼트액션: 빗나가면 주자들에게 움직일 틈이 생긴다

function runnerBox(pos, flags) {
  const h = flags & 2 ? 0.6 : flags & 1 ? 1.1 : 1.8;
  return new THREE.Box3(new THREE.Vector3(pos.x - 0.38, pos.y, pos.z - 0.38), new THREE.Vector3(pos.x + 0.38, pos.y + h, pos.z + 0.38));
}
// 머리(위쪽 0.3m)와 몸통을 나눈다
function hitZones(pos, flags) {
  const b = runnerBox(pos, flags); const top = b.max.y;
  const head = new THREE.Box3(new THREE.Vector3(pos.x - 0.16, top - 0.3, pos.z - 0.16), new THREE.Vector3(pos.x + 0.16, top, pos.z + 0.16));
  const body = new THREE.Box3(b.min.clone(), new THREE.Vector3(b.max.x, top - 0.3, b.max.z));
  return { head, body };
}

function blocked(ctx, from, to) {
  const dir = to.clone().sub(from); const len = dir.length(); dir.normalize();
  const ray = new THREE.Ray(from, dir); const hit = new THREE.Vector3();
  for (const c of ctx.world.colliders) {
    if (c.tag === 'post' || !c.enabled) continue;
    if (ray.intersectBox(c.box, hit) && hit.distanceTo(from) < len - 0.3) return true;
  }
  return false;
}

export default {
  killY: -14,
  build(ctx) {
    const { world, mat, rng } = ctx;
    world.atmosphere({ fog: 0x0a0c10, density: 0.016, ambient: 0x2a3040, ambientI: 0.8, hemi: 0x3a4250 });
    const moon = new THREE.DirectionalLight(0x9aa8c8, 1.6);
    moon.position.set(-30, 50, -20); moon.target.position.set(0, 0, 60);
    moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -40, right: 40, top: 80, bottom: -80, far: 200 });
    world.root.add(moon, moon.target);

    // 진흙 들판 + 양옆 절벽
    world.floor(0, 52, 44, 112, mat.dirt, 0, 1, { uv: 0.12 });
    world.box(-25, 6, 62, 6, 12, 140, mat.concrete, { uv: 0.1 });
    world.box(25, 6, 62, 6, 12, 140, mat.concrete, { uv: 0.1 });
    // 출발 벙커
    world.box(0, 3, -6, 44, 6, 4, mat.concrete);
    world.lamp(0, 3.2, -3.4, 0xff6a3a, 10, 10, { flicker: 0.5 });
    sign(ctx, '출구 없음 — 통로는 초소 뒤', 0, 4.4, -3.95, 0, { w: 8, h: 0.8 });

    // 초소 기단 (사람이 그 옆을 지나야 한다)
    world.box(0, 4.5, 100, 10, 9, 10, mat.concrete, { uv: 0.2 });
    for (const sx of [-1, 1]) world.box(sx * 4.6, 4.5, 100, 0.8, 9, 0.8, mat.rust);
    // 초소: 모래주머니 벽, 기둥, 지붕
    const sand = new THREE.MeshStandardMaterial({ color: 0x4b4232, roughness: 1 });
    // 초소는 기단 끝까지 넓다 — 저격수가 가장자리에서 바로 아래를 내려다볼 수 있다
    world.box(0, 9.5, 95.3, 10, 1, 0.6, sand, { tag: 'post' });
    world.box(0, 9.5, 104.7, 10, 1, 0.6, sand, { tag: 'post' });
    world.box(-4.7, 9.5, 100, 0.6, 1, 8.8, sand, { tag: 'post' });
    world.box(4.7, 9.5, 100, 0.6, 1, 8.8, sand, { tag: 'post' });
    for (const [x, z] of [[-4.6, 95.4], [4.6, 95.4], [-4.6, 104.6], [4.6, 104.6]]) world.box(x, 11, z, 0.25, 4, 0.25, mat.rust, { tag: 'post' });
    world.box(0, 13.1, 100, 10.6, 0.3, 10.6, mat.rust, { tag: 'post' });
    world.box(2, 9.6, 102, 1.2, 1.2, 0.8, mat.metal, { tag: 'post' }); // 탄약 상자
    // 저격수가 뛰어내리지 못하게 하는 보이지 않는 벽
    for (const [x, z, w, d] of [[0, 94.95, 10.4, 0.1], [0, 105.05, 10.4, 0.1], [-5.05, 100, 0.1, 10.4], [5.05, 100, 0.1, 10.4]]) {
      const m = world.box(x, 11.5, z, w, 3, d, mat.dark, { tag: 'post', cast: false }); m.visible = false;
    }
    // 초소 탐조등(장식) + 적색 경고등
    this.beam = world.spot(0, 12.6, 94.8, 0, 0, 60, 0xe8f0ff, 400, 0.16, 120, true);
    world.lamp(0, 12.6, 100, 0xff2a14, 8, 14, { flicker: 0.1 });
    sign(ctx, '초소 7', 0, 8.4, 94.95, Math.PI, { w: 3, h: 0.7, color: '#c9c1b4' });

    // 초소 뒤 지하 통로: 경사로를 내려가 철문 안으로
    world.floor(-14.5, 117, 15, 22, mat.dirt, 0);   // 왼쪽 지면
    world.floor(14.5, 117, 15, 22, mat.dirt, 0);    // 오른쪽 지면
    world.floor(0, 109, 14, 6, mat.dirt, 0);        // 초소 바로 뒤
    const ramp = world.box(0, -1.6, 117.5, 14, 0.6, 11.6, mat.concrete);
    ramp.rotation.x = Math.atan2(3.2, 11); ramp.userData.collider.refresh(true);
    // 경사 충돌: 계단형 보이지 않는 박스들로 근사
    world.removeCollider(ramp);
    for (let i = 0; i < 12; i++) {
      const top = -i * 0.28;
      const s = world.box(0, top - 0.5, 112.5 + i * 0.95, 14, 1, 0.95, mat.dark, { cast: false }); s.visible = false;
    }
    world.floor(0, 126, 14, 4, mat.concrete, -3.4);
    world.box(-7.5, -1.5, 117, 1, 3.5, 20, mat.concrete);
    world.box(7.5, -1.5, 117, 1, 3.5, 20, mat.concrete);
    world.box(0, 1.5, 128.5, 44, 12, 1, mat.concrete);
    // 철문(입구)
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ color: 0x020202 }));
    door.position.set(0, -1.9, 127.9); door.rotation.y = Math.PI; world.root.add(door);
    world.lamp(0, 0.2, 126.5, 0x6aff7a, 8, 9, { flicker: 0.2 });
    sign(ctx, '지하 통로', 0, 0.7, 127.95, Math.PI, { w: 3, h: 0.6, color: '#6aa05a' });
    this.goal = new THREE.Box3(new THREE.Vector3(-7, -5, 124), new THREE.Vector3(7, 1, 128));

    // 엄폐물 (결정적 배치)
    const sandbags = sand;
    for (let z = 10; z < 92; z += 5 + rng() * 3) {
      const n = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const x = -19 + rng() * 38;
        const r = rng();
        if (r < 0.35) world.box(x, 0.9, z, 1.4 + rng() * 2, 1.8, 1.2, mat.concrete);
        else if (r < 0.6) world.box(x, 0.5, z, 2.5 + rng() * 2, 1, 0.8, sandbags);
        else if (r < 0.75) { // 폐차
          world.box(x, 0.8, z, 1.8, 1.2, 4, mat.rust); world.box(x, 1.7, z + 0.3, 1.6, 0.7, 2, mat.rust);
        } else if (r < 0.9) { // 철조망 (느려짐)
          const w = 3 + rng() * 3;
          for (let j = 0; j < 4; j++) {
            const post = world.box(x - w / 2 + (j * w) / 3, 0.5, z, 0.08, 1, 0.08, mat.rust, { collide: false });
            post.rotation.z = j % 2 ? 0.4 : -0.4;
          }
          world.box(x, 0.7, z, w, 0.03, 0.03, mat.metal, { collide: false });
          world.box(x, 0.35, z, w, 0.03, 0.03, mat.metal, { collide: false });
          (this.wire ||= []).push(new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - 0.8), new THREE.Vector3(x + w / 2, 2, z + 0.8)));
        } else { // 나무 십자가 (장식)
          world.box(x, 1, z, 0.12, 2, 0.12, mat.dark, { collide: false });
          world.box(x, 1.5, z, 0.8, 0.1, 0.1, mat.dark, { collide: false });
        }
      }
    }
    // 초소 앞 마지막 구간은 낮은 엄폐만 있다
    for (const x of [-15, -6, 6, 15]) world.box(x, 0.45, 90 + (x > 0 ? 2 : 0), 3, 0.9, 0.8, sandbags);
    this.cooldown = 0; this.botTimer = 3; this.wounded = false; this.laser = null; this.botTarget = null; this.aimT = 0;
    this.shotsFired = new Set();
  },

  spawn(ctx, i, n) {
    if (ctx.role === 'sniper') return { pos: [POST.x, POST.y + 0.1, POST.z], yaw: Math.PI };
    return spawnRow(i, n, { z: -1.5, spacing: 1.4 });
  },

  update(ctx, dt, t) {
    const { local, input, cam } = ctx;
    // 탐조등이 들판을 훑는다
    if (this.beam) this.beam.target.position.set(Math.sin(t * 0.35) * 18, 0, 55 + Math.sin(t * 0.21) * 35);
    this.drawLaser(ctx, dt);

    if (ctx.role === 'sniper') {
      cam.forceFirst = true;
      cam.zoom = input.zoom;
      document.getElementById('scope').classList.toggle('hidden', !cam.zoom);
      this.cooldown -= dt;
      ctx.meter(this.cooldown > 0 ? '노리쇠 당기는 중…' : '발사 가능', 1 - Math.max(0, this.cooldown) / COOLDOWN, this.cooldown > 0 ? '#8d7f63' : '#b3392f');
      // 조준 방향을 모두에게 알린다 (주자들 화면에 레이저로 보임)
      this.aimT = (this.aimT || 0) - dt;
      if (this.aimT <= 0) {
        this.aimT = 0.1;
        const d = new THREE.Vector3(); cam.cam.getWorldDirection(d);
        ctx.send({ k: 'aim', o: cam.cam.position.toArray().map((v) => +v.toFixed(2)), d: d.toArray().map((v) => +v.toFixed(3)) });
      }
      if (t >= 0 && input.fire && this.cooldown <= 0) this.fire(ctx);
      return;
    }
    document.getElementById('scope').classList.add('hidden');

    if (ctx.roles.sniper === 'BOT' && ctx.isHost && t > 1) this.botThink(ctx, dt);

    if (!localActive(ctx)) return;
    const slow = this.wounded ? 0.6 : 1;
    local.speedMul = (this.wire?.some((b) => b.containsPoint(local.pos)) ? 0.35 : 1) * slow;
    if (this.wounded) ctx.meter('몸에 총상 — 느려짐 (한 번 더 맞으면 죽는다)', 0.3, '#b3392f');
    if (this.goal.containsPoint(local.pos)) ctx.finish();
  },

  // 레이저 조준선: 저격수가 보는 방향을 모두가 본다
  drawLaser(ctx, dt) {
    if (!this.laser) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
      this.laser = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff1a0a, transparent: true, opacity: 0.85 }));
      this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a10 }));
      this.dotLight = new THREE.PointLight(0xff2010, 0.5, 1.2);
      ctx.root.add(this.laser, this.dot, this.dotLight);
      this.aimO = new THREE.Vector3(POST.x, POST.y + 1.6, POST.z); this.aimD = new THREE.Vector3(0, -0.15, -1).normalize();
      this.aimDTarget = this.aimD.clone();
    }
    if (ctx.role === 'sniper') { this.laser.visible = false; this.dot.visible = false; this.dotLight.visible = false; return; }
    this.aimD.lerp(this.aimDTarget, Math.min(1, dt * 12)).normalize();
    const ray = new THREE.Ray(this.aimO, this.aimD); const p = new THREE.Vector3(); let best = 160;
    for (const c of ctx.world.colliders) { if (c.tag === 'post' || !c.enabled) continue; if (ray.intersectBox(c.box, p)) best = Math.min(best, p.distanceTo(this.aimO)); }
    const runners = ctx.aliveRemotes().map((r) => ({ pos: r.pos, flags: r.flags }));
    if (ctx.local.alive && !ctx.local.finished) runners.push({ pos: ctx.local.pos, flags: (ctx.local.crouch ? 1 : 0) });
    for (const r of runners) if (ray.intersectBox(runnerBox(r.pos, r.flags), p)) best = Math.min(best, p.distanceTo(this.aimO));
    const end = this.aimO.clone().addScaledVector(this.aimD, best);
    const pos = this.laser.geometry.attributes.position;
    pos.setXYZ(0, this.aimO.x, this.aimO.y, this.aimO.z); pos.setXYZ(1, end.x, end.y, end.z); pos.needsUpdate = true;
    this.laser.geometry.computeBoundingSphere();
    this.dot.position.copy(end); this.dotLight.position.copy(end);
    this.laser.visible = this.dot.visible = this.dotLight.visible = ctx.t >= 0;
  },

  // 광선이 처음 맞는 대상: 벽 / 머리 / 몸통
  trace(ctx, origin, dir) {
    const ray = new THREE.Ray(origin, dir);
    let best = 200; let hitId = null; let zone = null; const p = new THREE.Vector3();
    for (const c of ctx.world.colliders) {
      if (c.tag === 'post' || !c.enabled) continue;
      if (ray.intersectBox(c.box, p)) best = Math.min(best, p.distanceTo(origin));
    }
    for (const r of ctx.aliveRemotes()) {
      if (r.id === ctx.myId) continue;
      const z = hitZones(r.pos, r.flags);
      if (ray.intersectBox(z.head, p)) { const d = p.distanceTo(origin); if (d < best + 0.01) { best = d; hitId = r.id; zone = 'head'; continue; } }
      if (ray.intersectBox(z.body, p)) { const d = p.distanceTo(origin); if (d < best) { best = d; hitId = r.id; zone = 'body'; } }
    }
    return { end: origin.clone().addScaledVector(dir, best), hitId, zone };
  },

  fire(ctx) {
    const { cam } = ctx;
    this.cooldown = COOLDOWN;
    const origin = cam.cam.position.clone();
    const dir = new THREE.Vector3(); cam.cam.getWorldDirection(dir);
    if (!cam.zoom) dir.add(new THREE.Vector3((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04)).normalize();
    const { end, hitId, zone } = this.trace(ctx, origin, dir);
    ctx.send({ k: 'shot', o: origin.toArray(), e: end.toArray(), hit: hitId, zone });
    setTimeout(() => ctx.sfx.bolt(), 500);
  },

  botThink(ctx, dt) {
    const muzzleFor = (p) => new THREE.Vector3(THREE.MathUtils.clamp(p.x, -4, 4), POST.y + 1.5, THREE.MathUtils.clamp(p.z, 95.9, 104.1));
    const targets = ctx.aliveRemotes().map((r) => ({ id: r.id, pos: r.pos, flags: r.flags, moving: r.speed }));
    if (ctx.local.alive && !ctx.local.finished && !ctx.role) {
      targets.push({ id: ctx.myId, pos: ctx.local.pos, flags: (ctx.local.crouch ? 1 : 0) | (ctx.local.legs ? 0 : 2), moving: ctx.local.moving });
    }
    const visible = targets.filter((tg) => {
      const chest = tg.pos.clone(); chest.y += tg.flags & 1 ? 0.7 : 1.2;
      return !blocked(ctx, muzzleFor(tg.pos), chest) && !this.goal.containsPoint(tg.pos);
    });
    // 표적을 정하고 레이저로 따라가다가 쏜다
    if (!this.botTarget || !visible.find((v) => v.id === this.botTarget)) {
      this.botTarget = visible.length ? visible[Math.floor(Math.random() * visible.length)].id : null;
      this.botTrack = 0;
    }
    const tg = visible.find((v) => v.id === this.botTarget);
    this.botTimer -= dt; this.botAimT = (this.botAimT || 0) - dt;
    if (!tg) return;
    this.botTrack += dt;
    const muzzle = muzzleFor(tg.pos);
    const chest = tg.pos.clone(); chest.y += tg.flags & 1 ? 0.7 : 1.15;
    if (this.botAimT <= 0) {
      this.botAimT = 0.1;
      const wob = new THREE.Vector3(Math.sin(this.botTrack * 3) * 0.6, Math.cos(this.botTrack * 2.3) * 0.4, 0).multiplyScalar(Math.max(0.15, 1 - this.botTrack));
      const d = chest.clone().add(wob).sub(muzzle).normalize();
      ctx.send({ k: 'aim', o: muzzle.toArray().map((v) => +v.toFixed(2)), d: d.toArray().map((v) => +v.toFixed(3)) });
    }
    if (this.botTimer > 0 || this.botTrack < 0.7) return;
    this.botTimer = COOLDOWN + 0.3 + Math.random() * 0.8;
    const dist = chest.distanceTo(muzzle);
    const hit = Math.random() < THREE.MathUtils.clamp(0.9 - dist / 200 - (tg.moving > 5 ? 0.2 : 0), 0.35, 0.88);
    const zone = hit ? (Math.random() < 0.3 ? 'head' : 'body') : null;
    const end = hit ? chest : chest.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
    ctx.send({ k: 'shot', o: muzzle.toArray(), e: end.toArray(), hit: hit ? tg.id : null, zone, bot: true });
    this.botTrack = 0.3;
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'aim') { if (this.aimO) { this.aimO.set(...d.o); this.aimDTarget.set(...d.d); } return; }
    if (d.k !== 'shot') return;
    const o = new THREE.Vector3(...d.o); const e = new THREE.Vector3(...d.e);
    ctx.fx.tracer(o, e);
    ctx.fx.flash(o, 0xffc070, 80);
    ctx.fx.sparks(e, 0xd0b080);
    ctx.sfx.sniper(ctx.vol(o) * 0.6 + 0.4);
    const killer = d.bot ? 'BOT' : msg.id;
    if (d.hit === ctx.myId && localActive(ctx)) {
      const dir = e.clone().sub(o);
      if (d.zone === 'head') ctx.kill('저격당함 — 머리', killer, { dir, gore: 'head' });
      else if (this.wounded) ctx.kill('저격당함', killer, { dir, gore: 'shot' });
      else {
        this.wounded = true;
        ctx.center('몸에 맞았다 — 느려진다', 2.5);
        ctx.fx.blood(ctx.local.pos);
        ctx.avatars().find((a) => a.isLocal)?.avatar.stagger();
      }
    } else if (d.hit != null) ctx.fx.blood(new THREE.Vector3(e.x, e.y - 1.1, e.z));
  },
};
