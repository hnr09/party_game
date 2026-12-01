// 간단한 파티클/잔상 효과
import * as THREE from 'three';

const pGeo = new THREE.BoxGeometry(1, 1, 1);

export class FX {
  constructor(world) { this.world = world; this.items = []; }
  clear() { this.items = []; }
  get root() { return this.world.root; }

  burst(pos, { n = 20, color = 0x888888, speed = 6, size = 0.08, life = 1.2, up = 3, gravity = 18, emissive = false } = {}) {
    const mat = emissive ? new THREE.MeshBasicMaterial({ color, transparent: true })
      : new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(pGeo, mat);
      const s = size * (0.5 + Math.random());
      m.scale.set(s, s, s); m.position.copy(pos);
      this.root.add(m);
      const v = new THREE.Vector3((Math.random() - 0.5), Math.random(), (Math.random() - 0.5)).normalize().multiplyScalar(speed * Math.random());
      v.y += up * Math.random();
      this.items.push({ m, v, life: life * (0.5 + Math.random() * 0.5), max: life, gravity, spin: Math.random() * 10 });
    }
  }

  blood(pos) {
    const p = pos.clone(); p.y += 1;
    this.burst(p, { n: 26, color: 0x4a0503, speed: 4, size: 0.07, life: 1.4 });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.5 + Math.random() * 0.5, 16), this.world.mat.blood);
    pool.rotation.x = -Math.PI / 2; pool.position.set(pos.x, pos.y + 0.02, pos.z);
    pool.scale.setScalar(0.1);
    this.root.add(pool);
    this.items.push({ m: pool, grow: 1, life: 1e9, max: 1e9 });
  }

  explosion(pos) {
    this.burst(pos, { n: 30, color: 0xffa040, speed: 9, size: 0.12, life: 0.6, emissive: true, gravity: 4 });
    this.burst(pos, { n: 30, color: 0x1a1a1a, speed: 5, size: 0.3, life: 2, up: 6, gravity: 2 });
    const l = new THREE.PointLight(0xff8a3a, 120, 18); l.position.copy(pos).y += 1; this.root.add(l);
    this.items.push({ m: l, light: true, life: 0.35, max: 0.35 });
  }

  sparks(pos, color = 0x9fd8ff) {
    this.burst(pos, { n: 14, color, speed: 7, size: 0.04, life: 0.4, emissive: true, gravity: 10 });
  }

  tracer(a, b, color = 0xffe2a0) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true }));
    this.root.add(line);
    this.items.push({ m: line, fade: true, life: 0.25, max: 0.25 });
  }

  flash(pos, color = 0xffd080, intensity = 60, life = 0.08) {
    const l = new THREE.PointLight(color, intensity, 12); l.position.copy(pos); this.root.add(l);
    this.items.push({ m: l, light: true, life, max: life });
  }

  update(dt) {
    this.items = this.items.filter((it) => {
      it.life -= dt;
      if (it.life <= 0) { this.root.remove(it.m); it.m.parent?.remove(it.m); return false; }
      if (it.grow) { const s = Math.min(1, it.m.scale.x + dt * it.grow); it.m.scale.setScalar(s); return true; }
      if (it.light) { it.m.intensity *= 0.85; return true; }
      if (it.fade) { it.m.material.opacity = it.life / it.max; return true; }
      it.v.y -= it.gravity * dt;
      it.m.position.addScaledVector(it.v, dt);
      if (it.m.position.y < -30) it.life = 0;
      it.m.rotation.x += it.spin * dt; it.m.rotation.y += it.spin * dt;
      it.m.material.opacity = Math.min(1, it.life / it.max * 2);
      return true;
    });
  }
}
