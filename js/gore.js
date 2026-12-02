// 피 분사, 바닥/벽 핏자국, 잘린 신체 조각
import * as THREE from 'three';

// 사망 원인 텍스트 → 연출 유형
export function goreOf(cause = '') {
  if (cause.includes('저격')) return 'head';
  if (/절단|쇄골기|벽에|분쇄기/.test(cause)) return 'cut';
  if (/압착|천장|잔해|짓눌/.test(cause)) return 'crush';
  if (/지뢰/.test(cause)) return 'blast';
  if (/불|소각/.test(cause)) return 'burn';
  if (/감전/.test(cause)) return 'shock';
  if (/사살|사격|도탄|가시/.test(cause)) return 'shot';
  if (/추락/.test(cause)) return 'fall';
  return 'generic';
}

// 불규칙한 핏자국 텍스처 몇 장을 미리 만든다
function splatTexture(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  let s = seed * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(64, 64, 26 + r() * 10, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 20 + r() * 38, rad = 3 + r() * 10;
    g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad, 0, Math.PI * 2); g.fill();
    // 흘러내린 줄기
    g.lineWidth = 2 + r() * 4; g.strokeStyle = '#fff';
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * d * 0.9, 64 + Math.sin(a) * d * 0.9); g.stroke();
  }
  for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(r() * 128, r() * 128, r() * 2.5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  return t;
}

let MAX_DECALS = 350;
let AMOUNT = 1;
// 그래픽 품질에 따라 핏방울/자국 양 조절
export function setGoreQuality(q) { MAX_DECALS = q === 'low' ? 90 : q === 'mid' ? 180 : 350; AMOUNT = q === 'low' ? 0.35 : q === 'mid' ? 0.65 : 1; }

export class Gore {
  constructor(world) {
    this.world = world;
    this.textures = [0, 1, 2, 3, 4].map((i) => splatTexture(i + 1));
    this.mats = this.textures.map((t) => new THREE.MeshStandardMaterial({
      color: 0x3a0503, roughness: 0.62, metalness: 0, alphaMap: t, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.dropMat = new THREE.MeshStandardMaterial({ color: 0x5a0805, roughness: 0.55 });
    this.fleshMat = new THREE.MeshStandardMaterial({ color: 0x6a1410, roughness: 0.5 });
    this.dropGeo = new THREE.SphereGeometry(1, 5, 4);
    this.planeGeo = new THREE.PlaneGeometry(1, 1);
    this.clear();
  }
  get root() { return this.world.root; }
  clear() { this.drops = []; this.decals = []; this.gibs = []; this.spurts = []; this.pools = []; }

  // 바닥 높이: 아래로 레이를 쏴서 가장 가까운 충돌면, 없으면 기본값
  groundAt(x, y, z, fallback) {
    const ray = new THREE.Ray(new THREE.Vector3(x, y + 0.5, z), new THREE.Vector3(0, -1, 0));
    const hit = new THREE.Vector3(); let best = null;
    for (const c of this.world.colliders) {
      if (!c.enabled) continue;
      if (ray.intersectBox(c.box, hit) && (best === null || hit.y > best)) best = hit.y;
    }
    return best ?? fallback;
  }

  decal(pos, normal, size) {
    const m = new THREE.Mesh(this.planeGeo, this.mats[Math.floor(Math.random() * this.mats.length)]);
    m.position.copy(pos).addScaledVector(normal, 0.015);
    m.lookAt(pos.clone().add(normal));
    m.rotateZ(Math.random() * Math.PI * 2);
    m.scale.set(size, size * (0.7 + Math.random() * 0.6), 1);
    m.receiveShadow = true;
    this.root.add(m);
    this.decals.push(m);
    if (this.decals.length > MAX_DECALS) { const old = this.decals.shift(); old.parent?.remove(old); }
    return m;
  }

  // 핏방울 분사 (떨어진 곳에 자국이 남는다)
  spray(pos, dir, { n = 30, speed = 5, spread = 0.6, size = 0.035 } = {}) {
    n = Math.max(1, Math.round(n * AMOUNT));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.dropGeo, this.dropMat);
      const s = size * (0.5 + Math.random());
      m.scale.setScalar(s); m.position.copy(pos);
      this.root.add(m);
      const v = dir.clone().normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      v.x += (Math.random() - 0.5) * spread * speed; v.y += (Math.random() - 0.2) * spread * speed; v.z += (Math.random() - 0.5) * spread * speed;
      this.drops.push({ m, v, life: 3, s });
    }
  }

  // 벽에 튀는 피: 수평 방향으로 레이를 쏴서 가까운 벽면에 자국
  wallSplats(center, count = 6, range = 3.5, dir = null) {
    const hit = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      let d;
      if (dir) d = dir.clone().normalize().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.6)).normalize();
      else { const a = Math.random() * Math.PI * 2; d = new THREE.Vector3(Math.cos(a), (Math.random() - 0.3) * 0.6, Math.sin(a)).normalize(); }
      const ray = new THREE.Ray(center, d);
      let best = range; let bestC = null;
      for (const c of this.world.colliders) {
        if (!c.enabled || c.box.containsPoint(center)) continue;
        if (ray.intersectBox(c.box, hit)) { const dd = hit.distanceTo(center); if (dd < best) { best = dd; bestC = c; } }
      }
      if (!bestC) continue;
      const p = center.clone().addScaledVector(d, best);
      const b = bestC.box; const e = 0.02;
      const n = Math.abs(p.x - b.min.x) < e ? new THREE.Vector3(-1, 0, 0) : Math.abs(p.x - b.max.x) < e ? new THREE.Vector3(1, 0, 0)
        : Math.abs(p.z - b.min.z) < e ? new THREE.Vector3(0, 0, -1) : Math.abs(p.z - b.max.z) < e ? new THREE.Vector3(0, 0, 1)
          : Math.abs(p.y - b.max.y) < e ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, -1, 0);
      this.decal(p, n, 0.4 + Math.random() * 0.9 * (1 - best / range + 0.3));
    }
  }

  pool(pos, maxSize = 1.6) {
    const y = this.groundAt(pos.x, pos.y + 0.3, pos.z, pos.y);
    const m = this.decal(new THREE.Vector3(pos.x, y, pos.z), new THREE.Vector3(0, 1, 0), 0.1);
    this.pools.push({ m, size: 0.1, max: maxSize * (0.7 + Math.random() * 0.5) });
  }

  // 잘린 신체 조각
  gib(pos, vel, clothMat, [r, len], spurt = true) {
    const g = new THREE.Group();
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 4, 8), clothMat);
    limb.castShadow = true; g.add(limb);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 10), this.fleshMat);
    cap.position.y = -len / 2 + 0.005; cap.rotation.x = Math.PI / 2; g.add(cap);
    g.position.copy(pos); g.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.root.add(g);
    this.gibs.push({ g, v: vel.clone(), w: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
      r: Math.max(r, 0.06), rest: false, trail: spurt ? 1.4 : 0, t: 0 });
  }

  // 절단면에서 뿜어져 나오는 피
  stump(getPos, dur = 2.5, dir = new THREE.Vector3(0, 1, 0)) {
    this.spurts.push({ getPos, dur, t: 0, dir, acc: 0 });
  }

  // 사망 연출 전체
  death(avatar, kind, hitDir) {
    const base = avatar.group.position.clone();
    const chest = base.clone().add(new THREE.Vector3(0, kind === 'crush' ? 0.2 : 1.2, 0));
    const cloth = avatar.cloth || this.dropMat;
    const dir = hitDir ? hitDir.clone().normalize() : new THREE.Vector3(Math.random() - 0.5, 0.3, Math.random() - 0.5);
    const cutOff = (part, power = 4, up = 3) => {
      avatar.sever(part);
      const p = avatar.partPos(part);
      this.gib(p, dir.clone().multiplyScalar(power).add(new THREE.Vector3((Math.random() - 0.5) * 3, up, (Math.random() - 0.5) * 3)), cloth, avatar.partSize(part));
      this.spray(p, dir, { n: 18, speed: 4 });
      this.stump(() => avatar.partPos(part), 2.5, new THREE.Vector3(0, 1, 0));
    };
    switch (kind) {
      case 'head':
        cutOff('head', 7, 2);
        this.spray(chest.clone().add(new THREE.Vector3(0, 0.45, 0)), dir, { n: 50, speed: 9, spread: 0.35 });
        this.wallSplats(chest.clone().add(new THREE.Vector3(0, 0.4, 0)), 8, 6, dir);
        this.pool(base, 1.8);
        break;
      case 'cut':
        cutOff('torso', 2, 2.5);
        if (Math.random() < 0.6) cutOff(Math.random() < 0.5 ? 'armL' : 'armR', 3, 3);
        this.spray(chest, new THREE.Vector3(0, 1, 0), { n: 60, speed: 6, spread: 1 });
        this.wallSplats(chest, 10, 4);
        this.pool(base, 2.2);
        break;
      case 'crush':
        this.spray(chest, new THREE.Vector3(0, 0.2, 0), { n: 90, speed: 8, spread: 1.4, size: 0.04 });
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * 1.6;
          this.decal(new THREE.Vector3(base.x + Math.cos(a) * d, this.groundAt(base.x, base.y + 0.3, base.z, base.y), base.z + Math.sin(a) * d), new THREE.Vector3(0, 1, 0), 0.6 + Math.random() * 1.2);
        }
        this.wallSplats(chest, 12, 4);
        this.pool(base, 2.6);
        break;
      case 'blast': {
        const parts = ['legL', 'legR', 'armL', 'armR', 'head'].filter(() => Math.random() < 0.6);
        if (!parts.length) parts.push('legL');
        for (const p of parts) { avatar.sever(p); const pp = avatar.partPos(p);
          this.gib(pp, new THREE.Vector3((Math.random() - 0.5) * 9, 5 + Math.random() * 6, (Math.random() - 0.5) * 9), cloth, avatar.partSize(p)); }
        this.spray(chest, new THREE.Vector3(0, 1, 0), { n: 110, speed: 9, spread: 1.6, size: 0.04 });
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * 3;
          this.decal(new THREE.Vector3(base.x + Math.cos(a) * d, this.groundAt(base.x + Math.cos(a) * d, base.y + 0.3, base.z + Math.sin(a) * d, base.y), base.z + Math.sin(a) * d), new THREE.Vector3(0, 1, 0), 0.5 + Math.random());
        }
        this.wallSplats(chest, 12, 5);
        this.pool(base, 2.4);
        break;
      }
      case 'burn':
        this.spray(chest, dir, { n: 8, speed: 2 });
        break;
      case 'shock':
        this.spray(chest, dir, { n: 10, speed: 2 });
        this.pool(base, 0.8);
        break;
      case 'shot':
        this.spray(chest, dir, { n: 45, speed: 7, spread: 0.45 });
        this.wallSplats(chest, 6, 5, dir);
        this.pool(base, 1.7);
        break;
      default:
        this.spray(chest, dir, { n: 30, speed: 4 });
        this.pool(base, 1.5);
    }
  }

  // 다리를 잃었을 때 (지뢰 첫 피격)
  legs(avatar) {
    for (const p of ['legL', 'legR']) {
      avatar.sever(p);
      const pp = avatar.partPos(p);
      this.gib(pp, new THREE.Vector3((Math.random() - 0.5) * 6, 5 + Math.random() * 4, (Math.random() - 0.5) * 6), avatar.cloth || this.dropMat, avatar.partSize(p));
      this.stump(() => avatar.group.position.clone().add(new THREE.Vector3(0, 0.25, 0)), 6, new THREE.Vector3(0, 0.3, -1));
    }
    this.spray(avatar.group.position.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(0, 1, 0), { n: 70, speed: 7, spread: 1.4 });
    this.pool(avatar.group.position, 1.5);
  }

  update(dt) {
    // 핏방울
    this.drops = this.drops.filter((d) => {
      d.life -= dt; d.v.y -= 20 * dt;
      const prevY = d.m.position.y;
      d.m.position.addScaledVector(d.v, dt);
      if (d.life <= 0) { d.m.parent?.remove(d.m); return false; }
      if (d.v.y < 0) {
        const p = d.m.position;
        // 무언가의 윗면을 지나쳐 내려갔는지 검사
        for (const c of this.world.colliders) {
          if (!c.enabled) continue;
          const b = c.box;
          if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && prevY >= b.max.y - 0.01 && p.y <= b.max.y) {
            if (Math.random() < 0.55) this.decal(new THREE.Vector3(p.x, b.max.y, p.z), new THREE.Vector3(0, 1, 0), d.s * (6 + Math.random() * 10));
            d.m.parent?.remove(d.m); return false;
          }
        }
        if (p.y < -30) { d.m.parent?.remove(d.m); return false; }
      }
      return true;
    });
    // 절단면 분출
    this.spurts = this.spurts.filter((s) => {
      s.t += dt; if (s.t > s.dur) return false;
      s.acc += dt * 40 * (1 - s.t / s.dur);
      while (s.acc > 1) { s.acc -= 1; this.spray(s.getPos(), s.dir, { n: 1, speed: 2.5 + Math.random() * 2, spread: 0.5 }); }
      return true;
    });
    // 신체 조각
    for (const g of this.gibs) {
      if (g.rest) continue;
      g.t += dt; g.v.y -= 20 * dt;
      g.g.position.addScaledVector(g.v, dt);
      g.g.rotation.x += g.w.x * dt; g.g.rotation.y += g.w.y * dt; g.g.rotation.z += g.w.z * dt;
      if (g.trail > 0) { g.trail -= dt; if (Math.random() < 0.6) this.spray(g.g.position, g.v.clone().multiplyScalar(-0.1), { n: 1, speed: 1, spread: 0.4 }); }
      const gy = this.groundAt(g.g.position.x, g.g.position.y, g.g.position.z, -100) + g.r;
      if (g.g.position.y < gy && g.v.y < 0) {
        g.g.position.y = gy;
        if (Math.abs(g.v.y) > 3) this.decal(new THREE.Vector3(g.g.position.x, gy - g.r, g.g.position.z), new THREE.Vector3(0, 1, 0), 0.4 + Math.random() * 0.4);
        g.v.y *= -0.3; g.v.x *= 0.6; g.v.z *= 0.6; g.w.multiplyScalar(0.5);
        if (Math.abs(g.v.y) < 0.6) { g.rest = true; this.pool(new THREE.Vector3(g.g.position.x, gy - g.r, g.g.position.z), 0.5); }
      }
      if (g.g.position.y < -40) g.rest = true;
    }
    // 피 웅덩이가 천천히 퍼진다
    for (const p of this.pools) {
      if (p.size >= p.max) continue;
      p.size = Math.min(p.max, p.size + dt * 0.35 * (1 - p.size / p.max + 0.15));
      p.m.scale.set(p.size, p.size * 0.85, 1);
    }
  }
}
