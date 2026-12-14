// 바리케이드 저격: 여러 명이 일자 바리케이드 뒤에 숨고, 한 명(돌아가며)이 감시탑에서 저격한다.
// - 바리케이드는 저격수(턴)마다 새로 배정되고, 그 턴 동안은 부서진 채로 남는다
// - 빛의 가림막(숨기) → 저격 3발 → 다시 가림막 … 을 반복
// - 총알은 판자·포대자루·상자·드럼통을 뚫는다(데미지 배율), 맞은 곳 주변까지 부서진다
// 원작: hnr09/sniper (1:1 바리케이드 스나이퍼)를 여러 명용으로 옮김
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spawnRow, localActive } from './common.js';
import { mulberry32 } from '../../shared/events.js';

const EYE_POS = new THREE.Vector3(0, 6.13, 45.6);   // 저격수가 서는 곳 (발)
const HIDE = { x: 13.4, z0: -4.6, z1: -0.85 };
const PHASE = { hide: 6, shoot: 20 };              // 한 턴 = 가림막 6초 → 저격(3발을 다 쏘면 바로 다음 저격수로)
const CYCLE = PHASE.hide + PHASE.shoot;
const SHOTS = 3, BOLT = 1.35, HP = 100;
const ZOOMS = [[35, '2x'], [14, '5x'], [7, '10x']]; // [시야각, 표시]
const PEN = { plank: 0.6, bag: 0.45, crate: 0.5, drum: 0.4 };
const DAMAGE = { head: 65, torso: 34, leg: 21 };
const PART = { head: '머리', torso: '몸통', leg: '다리' };

/* ---------- 절차적 텍스처 (원작과 같은 판자·상자·삼베) ---------- */
const texCache = {};
function canvasTex(key, w, h, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return (texCache[key] = t);
}
const woodTex = () => canvasTex('wood', 128, 512, (g, w, h) => {
  const r = mulberry32(7);
  g.fillStyle = '#a8794a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = r() * w; const a = 0.06 + r() * 0.12;
    g.strokeStyle = r() < 0.5 ? `rgba(90,55,25,${a})` : `rgba(230,200,150,${a})`;
    g.lineWidth = 1 + r() * 3; g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= h; y += 16) g.lineTo(x + Math.sin(y * 0.02 + i) * 4 + (r() - 0.5) * 2, y);
    g.stroke();
  }
  g.fillStyle = 'rgba(70,40,15,0.4)'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
  g.fillStyle = '#4b4540'; for (const y of [h * 0.18, h * 0.82]) { g.beginPath(); g.arc(w / 2, y, 4, 0, 7); g.fill(); }
});
const crateTex = () => canvasTex('crate', 256, 256, (g, w, h) => {
  g.fillStyle = '#b5844f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#ad7d48' : '#bb8a55'; g.fillRect(0, i * 64, w, 64); g.fillStyle = 'rgba(80,50,20,0.45)'; g.fillRect(0, i * 64, w, 2); }
  g.fillStyle = '#86592d'; const b = 26;
  g.fillRect(0, 0, w, b); g.fillRect(0, h - b, w, b); g.fillRect(0, 0, b, h); g.fillRect(w - b, 0, b, h);
  g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 4); g.fillRect(-b / 2, -h * 0.66, b, h * 1.32); g.restore();
});
const burlapTex = () => canvasTex('burlap', 128, 128, (g, w, h) => {
  g.fillStyle = '#b3a27a'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(110,90,50,${0.18 + (y % 8 ? 0 : 0.1)})`; g.fillRect(0, y, w, 1.5); }
  for (let x = 0; x < w; x += 4) { g.fillStyle = 'rgba(110,90,50,0.16)'; g.fillRect(x, 0, 1.5, h); }
});

/* ---------- 바리케이드 (원작 barricade.js에서 물리 엔진만 뺀 것) ---------- */
const PLANK_W = 0.27, PLANK_T = 0.06, HOLE_R = 0.62, BAG_R = 0.3;
const BAG = { w: 0.64, h: 0.25, d: 0.38 };
const DRUM_COLORS = [0x9a3a34, 0x355f8a, 0xa88a2a, 0x3f7a4c];

class Barricade {
  constructor(parent, fx) {
    this.fx = fx;
    this.root = new THREE.Group(); parent.add(this.root);
    this.pieces = new Map(); this.debris = []; this.falling = [];
    const wood = woodTex();
    this.mat = {
      plank: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 }),
      plankDark: new THREE.MeshStandardMaterial({ map: wood, color: 0xc9b29a, roughness: 0.9 }),
      post: new THREE.MeshStandardMaterial({ map: wood, color: 0x9a7658, roughness: 0.9 }),
      crate: new THREE.MeshStandardMaterial({ map: crateTex(), roughness: 0.8 }),
      bag: new THREE.MeshStandardMaterial({ map: burlapTex(), roughness: 0.95 }),
      bagDark: new THREE.MeshStandardMaterial({ map: burlapTex(), color: 0xd8cdb4, roughness: 0.95 }),
      splinter: new THREE.MeshStandardMaterial({ color: 0xa8794a, roughness: 0.9 }),
      bagFrag: new THREE.MeshStandardMaterial({ color: 0xb3a27a, roughness: 1 }),
      drums: DRUM_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.35 })),
      drumRim: new THREE.MeshStandardMaterial({ color: 0x9a9ea4, roughness: 0.4, metalness: 0.7 }),
    };
  }

  build(seed) {
    const r = mulberry32(seed);
    this.nid = 0;
    this.endPile(-14.3, -10.7, r, -1);
    this.endPile(10.7, 14.3, r, 1);
    let x = -10.7;
    const segs = [];
    const mid = r() * 2.4 - 1.2;
    while (x < 10.7 - 0.01) {
      let type, w;
      if (x < mid - 1.2 && x + 3.6 > mid - 1.2 && !segs.includes('bags')) { type = 'bags'; w = 2.2 + r() * 0.8; }
      else {
        const k = r();
        type = k < 0.62 ? 'planks' : k < 0.86 ? 'door' : 'bags';
        if (segs[segs.length - 1] === 'door' && type === 'door') type = 'planks';
        if (segs[segs.length - 1] === 'bags' && type === 'bags') type = 'planks';
        w = type === 'planks' ? 2.0 + r() * 1.8 : type === 'door' ? 1.05 + r() * 0.2 : 1.8 + r() * 1.2;
      }
      w = Math.min(w, 10.7 - x);
      if (w < 0.8) type = 'planks';
      segs.push(type);
      if (type === 'planks') this.plankWall(x, x + w, r);
      else if (type === 'door') this.door(x, x + w, r);
      else this.bagWall(x, x + w, r, 5);
      this.post(x);
      x += w;
    }
    this.post(10.7);
    this.settle(true);
  }

  id() { return 'p' + (this.nid++); }
  addPiece(type, mesh, extra = {}) {
    mesh.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
    this.root.add(mesh);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    const p = { type, mesh, box, alive: true, ...extra, id: extra.id || this.id() };
    this.pieces.set(p.id, p);
    return p;
  }
  removePiece(p) { p.alive = false; this.root.remove(p.mesh); this.pieces.delete(p.id); }

  post(x) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.45, 0.14), this.mat.post);
    m.position.set(x, 1.225, -0.09);
    this.addPiece('post', m);
  }
  plankWall(x0, x1, r) {
    const n = Math.max(1, Math.round((x1 - x0) / PLANK_W));
    const w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const h = 2.2 + r() * 0.15; const cx = x0 + (i + 0.5) * w;
      this.plank(cx, w + 0.012, 0, h, r() < 0.3 ? this.mat.plankDark : this.mat.plank, undefined, (i % 2) * 0.008);
    }
    for (const y of [0.45, 1.75]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.12, 0.05), this.mat.post);
      b.position.set((x0 + x1) / 2, y, -0.07); b.castShadow = true; this.root.add(b);
    }
  }
  plank(cx, w, y0, y1, mat, id, z = 0) {
    const h = y1 - y0;
    const geo = new THREE.BoxGeometry(w, h, PLANK_T);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (h / 2.3) + y0 / 2.3);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, y0 + h / 2, z);
    return this.addPiece('plank', m, { id, cx, w, y0, y1, z, pmat: mat });
  }
  door(x0, x1, r) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.1, 0.32, PLANK_T), this.mat.plank);
    head.position.set((x0 + x1) / 2, 2.12, 0);
    this.addPiece('plank', head, { cx: (x0 + x1) / 2, w: x1 - x0 + 0.1, y0: 1.96, y1: 2.28, pmat: this.mat.plank, fixed: true });
    if (r() < 0.5) this.bagWall(x0 + 0.02, x1 - 0.02, r, 5);
  }
  bagWall(x0, x1, r, rows) {
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? BAG.w / 2 : 0;
      let x = x0 - off;
      while (x < x1 - 0.12) {
        const a = Math.max(x, x0), b = Math.min(x + BAG.w, x1);
        if (b - a > 0.18) this.bag((a + b) / 2, b - a, row, r);
        x += BAG.w;
      }
    }
  }
  bag(cx, w, row, r) {
    const geo = new RoundedBoxGeometry(w - 0.02, BAG.h, BAG.d, 2, 0.08);
    const pos = geo.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const k = 1 - (v.x / (w / 2)) ** 2 * 0.5;
      v.y *= 0.82 + 0.18 * k; v.z *= 0.88 + 0.12 * k;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, r() < 0.4 ? this.mat.bagDark : this.mat.bag);
    m.position.set(cx, BAG.h / 2 + row * (BAG.h - 0.012), (r() - 0.5) * 0.05); m.rotation.y = (r() - 0.5) * 0.06;
    return this.addPiece('bag', m, { stack: true, w: w - 0.02, h: BAG.h - 0.012, d: BAG.d });
  }
  crate(x, y, s, r) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), this.mat.crate);
    m.position.set(x, y + s / 2, (r() - 0.5) * 0.08); m.rotation.y = (r() - 0.5) * 0.12;
    return this.addPiece('crate', m, { stack: true, w: s, h: s, d: s });
  }
  drum(x, y, r) {
    const g = new THREE.Group();
    const mat = this.mat.drums[Math.floor(r() * this.mat.drums.length)];
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 18), mat));
    for (const yy of [-0.44, 0, 0.44]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 5, 18), this.mat.drumRim); rim.rotation.x = Math.PI / 2; rim.position.y = yy; g.add(rim); }
    g.position.set(x, y + 0.45, (r() - 0.5) * 0.06); g.rotation.y = r() * 6;
    return this.addPiece('drum', g, { stack: true, w: 0.6, h: 0.9, d: 0.6 });
  }
  endPile(x0, x1, r, dir) {
    const items = [];
    let x = x0;
    const order = r() < 0.5 ? ['crate', 'drums', 'crate'] : ['drums', 'crate', 'crate'];
    if (dir > 0) order.reverse();
    for (const t of order) {
      if (t === 'crate') {
        const s = 0.95 + r() * 0.15;
        if (x + s > x1 + 0.05) continue;
        this.crate(x + s / 2, 0, s, r); items.push({ x: x + s / 2, top: s, s });
        x += s + 0.02;
      } else {
        for (let i = 0; i < 2 && x + 0.6 <= x1 + 0.05; i++) { this.drum(x + 0.3, 0, r); items.push({ x: x + 0.3, top: 0.9, drum: true }); x += 0.62; }
      }
    }
    for (const it of items) {
      if (it.drum) { if (r() < 0.5) this.drum(it.x, 0.9, r); else if (r() < 0.5) this.crate(it.x, 0.9, 0.62, r); }
      else if (r() < 0.75) this.crate(it.x + (r() - 0.5) * 0.15, it.top, 0.75 + r() * 0.2, r);
    }
  }

  // 받침이 사라진 쌓인 물건을 떨어뜨린다
  settle(instant = false) {
    const st = [...this.pieces.values()].filter((p) => p.alive && p.stack).sort((a, b) => a.box.min.y - b.box.min.y);
    for (const p of st) {
      let support = 0;
      for (const q of st) {
        if (q === p || q.box.max.y > p.box.min.y + 0.05) continue;
        const ox = Math.min(p.box.max.x, q.box.max.x) - Math.max(p.box.min.x, q.box.min.x);
        if (ox > Math.min(p.box.max.x - p.box.min.x, q.box.max.x - q.box.min.x) * 0.25) support = Math.max(support, q.box.max.y);
      }
      const drop = p.box.min.y - support;
      if (drop > 0.02) {
        p.box.min.y -= drop; p.box.max.y -= drop;
        if (instant) p.mesh.position.y -= drop;
        else this.falling.push({ p, target: p.mesh.position.y - drop, v: 0 });
      }
    }
  }

  raycast(ray, maxDist = 200) {
    const hits = []; const v = new THREE.Vector3();
    for (const p of this.pieces.values()) {
      if (!p.alive) continue;
      if (ray.intersectBox(p.box, v)) { const t = v.distanceTo(ray.origin); if (t < maxDist) hits.push({ piece: p, t, point: v.clone() }); }
    }
    return hits.sort((a, b) => a.t - b.t);
  }

  // 모든 화면에서 같은 결과가 나오도록 id와 맞은 점만으로 처리
  breakPiece(id, point, dir) {
    const p = this.pieces.get(id); if (!p || !p.alive) return;
    const P = new THREE.Vector3(...point); const D = new THREE.Vector3(...dir).normalize();
    switch (p.type) {
      case 'plank': this.breakPlanks(p, P, D); return;
      case 'bag': this.breakBags(p, P, D); return;
      case 'crate': this.splinters(P, 10); this.burstCrate(p, P, D); this.removePiece(p); this.settle(); return;
      case 'drum': this.knockDrum(p, P, D); return;
      case 'post': this.splinters(P, 5);
    }
  }
  splinters(P, n) { this.fx.burst(P, { n, color: 0xa8794a, speed: 5, size: 0.05, life: 0.9, up: 2 }); }

  breakPlanks(hit, P, D) {
    this.splinters(P, 12);
    if (hit.fixed) { this.chunk(new THREE.Vector3(hit.cx, (hit.y0 + hit.y1) / 2, 0), [hit.w, hit.y1 - hit.y0, PLANK_T], this.mat.plank, P, D, 4); this.removePiece(hit); return; }
    const list = [...this.pieces.values()].filter((q) => q.alive && q.type === 'plank' && !q.fixed && Math.abs(q.box.min.x - P.x) < 1 + HOLE_R);
    for (const q of list) {
      const dx = Math.max(0, Math.abs(q.cx - P.x) - q.w / 2);
      if (dx >= HOLE_R) continue;
      const hh = Math.sqrt(HOLE_R * HOLE_R - dx * dx) * (q === hit ? 1 : 0.85);
      const a = Math.max(q.y0, P.y - hh), b = Math.min(q.y1, P.y + hh);
      if (b - a < 0.04) continue;
      this.removePiece(q);
      if (q === hit) this.chunk(new THREE.Vector3(q.cx, (a + b) / 2, q.z || 0), [q.w, b - a, PLANK_T], this.mat.splinter, P, D, 6);
      if (a - q.y0 > 0.14) this.plank(q.cx, q.w, q.y0, a, q.pmat, q.id + 'a', q.z);
      if (q.y1 - b > 0.14) this.plank(q.cx, q.w, b, q.y1, q.pmat, q.id + 'b', q.z);
    }
  }
  burstCrate(p, P, D) {
    const c = p.box.getCenter(new THREE.Vector3()); const s = p.w;
    for (const [x, y, z] of [[0, 0, 1], [0, 1, 0], [1, 0, 0]]) {
      const pos = c.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(s / 2 - 0.03));
      this.chunk(pos, [x ? 0.05 : s * 0.95, y ? 0.05 : s * 0.95, z ? 0.05 : s * 0.95], this.mat.crate, P, D, 5);
    }
  }
  breakBags(hit, P, D) {
    const list = [...this.pieces.values()].filter((q) => q.alive && q.type === 'bag' && (q === hit || q.box.distanceToPoint(P) < BAG_R));
    for (const q of list) {
      const c = q.box.getCenter(new THREE.Vector3());
      if (q === hit) this.chunk(c, [q.w * 0.8, q.h * 0.5, q.d * 0.9], this.mat.bagFrag, P, D, 2.5);
      this.fx.burst(c, { n: q === hit ? 16 : 6, color: 0xc9b98f, speed: 3, size: 0.04, life: 1, up: 1.5 });
      this.removePiece(q);
    }
    this.settle();
  }
  knockDrum(p, P, D) {
    this.fx.sparks(P, 0xffd28a);
    this.removePiece(p);
    const g = p.mesh; this.root.add(g);
    this.debris.push({ mesh: g, vel: new THREE.Vector3(D.x * 4, 3, D.z * 4), spin: new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6), life: 6, ground: 0.3, bounce: true });
    this.settle();
  }
  // 깨진 조각: 잠깐 튀었다가 사라진다 (바닥에 남기지 않음)
  chunk(pos, size, mat, P, D, speed) {
    const away = pos.clone().sub(P); const dist = away.length(); away.normalize();
    const v = speed * (0.4 + Math.random() * 0.8) / (1 + dist * 1.5);
    const vel = new THREE.Vector3(D.x * v + away.x * v * 0.6, D.y * v + 1 + Math.random() * 1.5, D.z * v + away.z * v * 0.6);
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat); m.position.copy(pos); m.castShadow = true;
    this.root.add(m);
    this.debris.push({ mesh: m, vel, spin: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10), life: 1.3 + Math.random() * 0.4, ground: Math.min(...size) / 2 });
  }

  update(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.vel.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      if (d.mesh.position.y < d.ground) {
        d.mesh.position.y = d.ground;
        if (d.bounce && d.vel.y < -1.5) d.vel.y *= -0.35; else d.vel.y = 0;
        d.vel.x *= 0.7; d.vel.z *= 0.7; d.spin.multiplyScalar(0.6);
      }
      d.life -= dt;
      if (d.life < 0.6) d.mesh.scale.setScalar(Math.max(0.001, d.life / 0.6));
      if (d.life <= 0) { this.root.remove(d.mesh); this.debris.splice(i, 1); }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.v += 9.8 * dt; f.p.mesh.position.y -= f.v * dt;
      if (f.p.mesh.position.y <= f.target) {
        f.p.mesh.position.y = f.target; this.falling.splice(i, 1);
        this.fx.burst(new THREE.Vector3(f.p.mesh.position.x, f.target - (f.p.h || 0.5) / 2, 0.2), { n: 6, color: 0x8a7d66, speed: 1.5, size: 0.06, life: 0.8, up: 0.8 });
      }
    }
  }
}

/* ---------- 몸 판정 (서기 / 웅크리기 / 엎드리기) ---------- */
function zonesOf(pos, flags) {
  const B = (hx, y0, y1, hz = hx) => new THREE.Box3(new THREE.Vector3(pos.x - hx, pos.y + y0, pos.z - hz), new THREE.Vector3(pos.x + hx, pos.y + y1, pos.z + hz));
  if (flags & 256) return [{ part: 'head', box: B(0.14, 0.12, 0.4) }, { part: 'torso', box: B(0.55, 0, 0.36) }]; // 엎드림: 낮고 넓다
  if (flags & 1) return [{ part: 'head', box: B(0.14, 0.8, 1.08) }, { part: 'torso', box: B(0.24, 0.42, 0.8) }, { part: 'leg', box: B(0.26, 0, 0.42) }];
  return [{ part: 'head', box: B(0.14, 1.5, 1.8) }, { part: 'torso', box: B(0.24, 0.85, 1.5, 0.17) }, { part: 'leg', box: B(0.2, 0, 0.85, 0.15) }];
}
function rayZones(ray, targets) {
  let best = null; const p = new THREE.Vector3();
  for (const tg of targets) {
    for (const z of zonesOf(tg.pos, tg.flags)) {
      if (!ray.intersectBox(z.box, p)) continue;
      const t = p.distanceTo(ray.origin);
      if (!best || t < best.t - 0.001) best = { id: tg.id, part: z.part, t, point: p.clone() };
    }
  }
  return best;
}

export default {
  allowProne: true, hideTags: true,
  roleText: { sniper: '당신은 저격수다. 가림막이 걷히면 3발. 마우스 조준 · 좌클릭/E 발사 · 우클릭/Z 조준경(휠·Q로 2x/5x/10x). 총알은 바리케이드를 뚫는다.' },
  botText: '감시탑에는 자동 사수가 있다.',

  build(ctx) {
    const { world, mat } = ctx;
    world.atmosphere({ fog: 0x2a2a30, density: 0.008, ambient: 0x4a4a55, ambientI: 0.9, hemi: 0x6a6a78 });
    const sun = new THREE.DirectionalLight(0xffd6a8, 2.2);
    sun.position.set(-18, 30, 30); sun.target.position.set(0, 0, 0);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -20, far: 90 });
    sun.shadow.bias = -0.0005;
    world.root.add(sun, sun.target);

    // 진흙 들판과 감시탑까지의 빈 땅 (숨을 곳은 바리케이드뿐)
    world.floor(0, 20, 90, 110, mat.dirt, 0, 1, { uv: 0.1 });
    for (let i = 0; i < 14; i++) { // 멀리 철조망 울타리 기둥
      const x = -40 + i * 6.2;
      world.box(x, 1, 62, 0.12, 2, 0.12, mat.rust, { collide: false });
      world.box(x, 1, -16, 0.12, 2, 0.12, mat.rust, { collide: false });
    }
    world.box(0, 1.3, 62, 80, 0.03, 0.03, mat.metal, { collide: false });
    world.box(0, 1.3, -16, 80, 0.03, 0.03, mat.metal, { collide: false });

    // 감시탑 (나무 기둥 + 발판 + 지붕)
    const tw = new THREE.MeshStandardMaterial({ map: woodTex(), color: 0x8a6a50, roughness: 0.9 });
    for (const [x, z] of [[-1.6, 44.4], [1.6, 44.4], [-1.6, 47.6], [1.6, 47.6]]) world.box(x, 3, z, 0.3, 6, 0.3, tw, { collide: false });
    for (const s of [-1, 1]) { const b = world.box(s * 1.6, 2.6, 46, 0.12, 4.6, 0.12, tw, { collide: false }); b.rotation.x = 0.68; const c = world.box(0, 2.6, 46 + s * 1.6, 0.12, 4.6, 0.12, tw, { collide: false }); c.rotation.z = 0.68; }
    world.box(0, 5.99, 46, 3.8, 0.25, 3.8, tw);
    world.box(0, 6.45, 44.15, 3.8, 0.7, 0.1, mat.rust, { collide: false });
    world.box(0, 6.6, 47.85, 3.8, 1, 0.1, mat.rust, { collide: false });
    for (const s of [-1, 1]) world.box(s * 1.85, 6.6, 46, 0.1, 1, 3.8, mat.rust, { collide: false });
    for (const [x, z] of [[-1.8, 44.2], [1.8, 44.2], [-1.8, 47.8], [1.8, 47.8]]) world.box(x, 7.45, z, 0.16, 2.9, 0.16, tw, { collide: false });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.3, 1.5, 4), mat.rust); roof.position.set(0, 9.6, 46); roof.rotation.y = Math.PI / 4; roof.castShadow = true; world.root.add(roof);
    world.lamp(0, 8.6, 46, 0xff3a1a, 6, 10, { flicker: 0.15 });

    // 숨는 구역 경계 (보이지 않는 벽): 바리케이드 앞으로 나갈 수 없다
    const inv = (x, z, w, d) => { const m = world.box(x, 3, z, w, 6, d, mat.dark, { cast: false }); m.visible = false; };
    inv(0, HIDE.z1 + 0.35, 30, 0.1); inv(0, HIDE.z0 - 0.35, 30, 0.1);
    inv(-HIDE.x - 0.35, (HIDE.z0 + HIDE.z1) / 2, 0.1, 6); inv(HIDE.x + 0.35, (HIDE.z0 + HIDE.z1) / 2, 0.1, 6);
    // 숨는 구역 바닥 표시
    const strip = world.box(0, 0.01, (HIDE.z0 + HIDE.z1) / 2, HIDE.x * 2 + 0.6, 0.02, HIDE.z1 - HIDE.z0 + 0.6, mat.concrete, { collide: false, cast: false });
    strip.material = strip.material.clone(); strip.material.color.setHex(0x6a645a);

    // 바리케이드: 이 저격수(턴)에게 배정된 배치. 턴 동안 부서진 채로 남는다
    this.bar = new Barricade(world.root, ctx.fx);
    this.bar.build(ctx.seed ^ 0x5bd1e995);

    // 빛의 가림막 (숨는 동안 저격수 시야를 가린다)
    const vm = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(140, 40), vm);
    this.veil.position.set(0, 12, 3.2); world.root.add(this.veil);
    this.veilA = 1;

    // 레이저
    this.laser = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2a18, transparent: true, opacity: 0.9, fog: false }));
    this.laser.geometry.translate(0, 0.5, 0); this.laser.geometry.rotateX(Math.PI / 2);
    // 빛 번짐 (굵고 옅은 바깥 줄) — 숨는 사람이 멀리서도 조준 방향을 알 수 있게
    this.glow = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3a20, transparent: true, opacity: 0.22, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.geometry.translate(0, 0.5, 0); this.glow.geometry.rotateX(Math.PI / 2);
    this.laser.add(this.glow);
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3018, fog: false }));
    this.dotHalo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0.35, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dot.add(this.dotHalo);
    this.dotLight = new THREE.PointLight(0xff2010, 6, 3.5);
    world.root.add(this.laser, this.dot, this.dotLight);
    this.aimD = new THREE.Vector3(0, -0.12, -1).normalize(); this.aimGoal = this.aimD.clone();
    this.eye = EYE_POS.clone().add(new THREE.Vector3(0, 1.63, 0));

    this.hp = HP; this.used = {}; this.seen = {}; this.bolt = 0; this.aimT = 0; this.cycle = -1; this.inited = false; this.zi = 1; this.ended = false;
    this.bot = { plan: 0, aimAt: null, track: 0, cd: 0 };
  },

  spawn(ctx, i, n) {
    if (ctx.role === 'sniper') return { pos: EYE_POS.toArray(), yaw: Math.PI };
    return spawnRow(i, n, { z: -2.7, spacing: Math.min(2.8, 24 / Math.max(1, n)) });
  },

  phase(t) {
    if (t < 0) return { name: 'intro', cyc: 0, left: -t };
    // 가림막은 턴마다 한 번뿐
    return t < PHASE.hide ? { name: 'hide', cyc: 0, left: PHASE.hide - t } : { name: 'shoot', cyc: 0, left: Math.max(0, CYCLE - t) };
  },

  // 숨는 사람: 바리케이드 뒤에서 감시탑 쪽을 보는 고정 시점 (좌우로만 따라감)
  camera(ctx) {
    if (ctx.role === 'sniper') return null;
    const x = ctx.local.pos.x;
    this.camX = (this.camX ?? x * 0.55) + (x * 0.55 - (this.camX ?? 0)) * 0.06;
    const portrait = innerHeight > innerWidth;
    return { pos: new THREE.Vector3(this.camX, portrait ? 5.4 : 4.4, portrait ? -15.5 : -12.4), look: new THREE.Vector3(this.camX * 0.55, 1.9, 14), fov: portrait ? 64 : 50 };
  },
  freeLook(ctx) { return ctx.role === 'sniper'; },
  // 가림막이 있는 동안 저격수에게는 사람이 안 보인다
  avatarVisible(ctx) { return !(ctx.role === 'sniper' && this.ph?.name === 'hide'); },

  targets(ctx) {
    const out = ctx.aliveRemotes().filter((r) => r.id !== ctx.roles.sniper).map((r) => ({ id: r.id, pos: r.pos, flags: r.flags }));
    const L = ctx.local;
    if (!ctx.role && L.alive && !L.finished) out.push({ id: ctx.myId, pos: L.pos, flags: (L.crouch ? 1 : 0) | (L.prone ? 256 : 0) });
    return out;
  },

  // 원작과 같은 판정: 앞의 엄폐물은 모두 뚫고 배율이 곱해진다. 기둥은 막는다
  resolveShot(ctx, o, d) {
    const ray = new THREE.Ray(o.clone(), d.clone().normalize());
    const hits = this.bar.raycast(ray, 140);
    const zone = rayZones(ray, this.targets(ctx));
    const groundT = ray.direction.y < 0 ? -ray.origin.y / ray.direction.y : Infinity;
    let mult = 1; const breaks = []; let end = null; let stopped = false;
    for (const h of hits) {
      if (zone && zone.t < h.t) break;
      if (h.t > groundT) break;
      breaks.push({ id: h.piece.id, p: h.point.toArray().map((v) => +v.toFixed(3)) });
      if (PEN[h.piece.type]) { mult *= PEN[h.piece.type]; continue; }
      end = h.point; stopped = true; break;
    }
    let hit = null;
    if (!stopped && zone && zone.t < groundT) { hit = { id: zone.id, part: zone.part, dmg: Math.round(DAMAGE[zone.part] * mult), p: zone.point.toArray().map((v) => +v.toFixed(2)), pen: mult < 1 }; end = zone.point; }
    if (!end) end = ray.at(groundT < 200 ? groundT : 140, new THREE.Vector3());
    return { b: breaks, h: hit, e: end.toArray().map((v) => +v.toFixed(2)), g: !stopped && !hit && groundT < 200 };
  },

  fireAt(ctx, d, bot = false) {
    const ph = this.ph;
    this.used[ph.cyc] = (this.used[ph.cyc] || 0) + 1;
    const res = this.resolveShot(ctx, this.eye, d);
    ctx.send({ k: 'shot', c: ph.cyc, o: this.eye.toArray().map((v) => +v.toFixed(2)), d: d.toArray().map((v) => +v.toFixed(4)), ...res, bot });
  },

  update(ctx, dt, t) {
    const { local, input, cam } = ctx;
    const ph = this.ph = this.phase(t);
    this.bar.update(dt);

    // 가림막: 숨는 시간에만
    const want = ph.name === 'shoot' ? 0 : 1;
    this.veilA += (want - this.veilA) * Math.min(1, dt * 5);
    this.veil.visible = this.veilA > 0.02;
    this.veil.material.opacity = 0.92 * this.veilA * (0.9 + Math.sin(t * 6) * 0.06);

    if (ctx.role === 'sniper') {
      cam.forceFirst = true;
      if (!this.inited) { this.inited = true; cam.yaw = Math.PI; cam.pitch = -0.12; }
      local.pos.copy(EYE_POS); local.vel.set(0, 0, 0);
      const zoom = ph.name === 'shoot' && input.zoom;
      cam.zoom = zoom;
      // 조준경 배율: 조준 중 휠(또는 Q)로 2x → 5x → 10x
      if (zoom && (input.wheel || input.hit('KeyQ'))) {
        this.zi = input.hit('KeyQ') ? (this.zi + 1) % ZOOMS.length : THREE.MathUtils.clamp(this.zi - Math.sign(input.wheel), 0, ZOOMS.length - 1);
        ctx.center(`조준경 ${ZOOMS[this.zi][1]}`, 0.6);
      }
      cam.zoomFov = ZOOMS[this.zi][0];
      document.getElementById('scope').classList.toggle('hidden', !zoom);
      this.bolt = Math.max(0, this.bolt - dt);
      const left = SHOTS - (this.used[ph.cyc] || 0);
      if (ph.name === 'shoot') {
        ctx.meter(left <= 0 ? '탄 소진 — 곧 다음 저격수' : this.bolt > 0 ? `노리쇠 당기는 중… (남은 탄 ${left})` : `발사 가능 · 남은 탄 ${left}/${SHOTS}`,
          left <= 0 ? 0 : 1 - this.bolt / BOLT, this.bolt > 0 || left <= 0 ? '#8d7f63' : '#b3392f');
        ctx.status(`저격 ${Math.ceil(ph.left)}초${zoom ? ` · 조준경 ${ZOOMS[this.zi][1]}` : ' · 우클릭/Z 조준경'}`, '#e0d6c8');
      } else ctx.status(ph.name === 'hide' ? `가림막 — 숨는 중 ${Math.ceil(ph.left)}초` : '곧 시작', '#e0d6c8');
      this.aimT -= dt;
      if (this.aimT <= 0) {
        this.aimT = 0.08;
        const d = new THREE.Vector3(); cam.cam.getWorldDirection(d);
        ctx.send({ k: 'aim', d: d.toArray().map((v) => +v.toFixed(4)) });
      }
      if (ph.name === 'shoot' && input.fire && this.bolt <= 0 && left > 0) {
        const d = new THREE.Vector3(); cam.cam.getWorldDirection(d);
        this.bolt = BOLT; this.fireAt(ctx, d);
        ctx.sfx.sniper(0.8); setTimeout(() => ctx.sfx.bolt(), 450);
        cam.pitch += 0.03; // 반동
      }
      this.laser.visible = false; this.dot.visible = ph.name === 'shoot'; this.dotLight.visible = false;
      if (this.dot.visible) this.placeDot(ctx, cam.cam.getWorldDirection(new THREE.Vector3()));
      return;
    }
    document.getElementById('scope').classList.add('hidden');
    if (ctx.roles.sniper === 'BOT' && ctx.isHost) this.botThink(ctx, dt, ph);

    // 레이저 (숨는 사람 화면)
    this.aimD.lerp(this.aimGoal, Math.min(1, dt * 14)).normalize();
    const on = ph.name === 'shoot' && (this.seen[ph.cyc] || 0) < SHOTS;
    this.laser.visible = this.dot.visible = this.dotLight.visible = on;
    let onMe = false;
    if (on) {
      const P = this.placeDot(ctx, this.aimD);
      const from = this.eye.clone().add(new THREE.Vector3(0.05, -0.2, 0)).addScaledVector(this.aimD, 0.6);
      this.laser.position.copy(from); this.laser.lookAt(P); this.laser.scale.set(1, 1, from.distanceTo(P));
      onMe = this.dotTarget === ctx.myId;
    }

    if (!localActive(ctx)) return;
    local.speedMul = 0.3; // 원작 속도: 걷기 1.5 · 달리기 2.3 · 숙이기 0.7 · 엎드리기 0.5 m/s (달리기는 Shift + 기력)
    const col = this.hp > 60 ? '#6fae5a' : this.hp > 30 ? '#c9a13b' : '#b3392f';
    ctx.meter(`체력 ${this.hp}`, this.hp / HP, col);
    if (onMe) ctx.status('레이저가 당신을 겨누고 있다!', '#ff4a32');
    else if (ph.name === 'hide') ctx.status(`가림막 — 숨어라 ${Math.ceil(ph.left)}초 (K 숙이기 · X 엎드리기)`, '#f0e2b0');
    else if (ph.name === 'shoot') ctx.status(`저격 중 · 남은 탄 ${Math.max(0, SHOTS - (this.seen[ph.cyc] || 0))} · ${Math.ceil(ph.left)}초`, '#e0a090');
  },

  // 조준점: 바리케이드 / 사람 / 땅 중 처음 닿는 곳
  placeDot(ctx, dir) {
    const ray = new THREE.Ray(this.eye, dir.clone().normalize());
    const hits = this.bar.raycast(ray, 140);
    const zone = rayZones(ray, this.targets(ctx));
    let t = dir.y < 0 ? -this.eye.y / dir.y : 140; t = Math.min(t, 140);
    if (hits.length) t = Math.min(t, hits[0].t);
    this.dotTarget = zone && zone.t <= t + 0.01 ? zone.id : null;
    if (zone) t = Math.min(t, zone.t);
    const P = ray.at(t, new THREE.Vector3()).addScaledVector(ray.direction, -0.03);
    this.dot.position.copy(P); this.dotLight.position.copy(P);
    const pulse = 0.85 + Math.sin(performance.now() / 90) * 0.15;
    this.dot.scale.setScalar((ctx.role === 'sniper' ? 0.6 : 1.4) * pulse);
    return P;
  },

  // 자동 사수: 표적을 정해 레이저로 따라가다 쏜다. 엄폐물 뒤는 어림짐작으로 관통 사격
  botThink(ctx, dt, ph) {
    const B = this.bot;
    if (ph.name !== 'shoot') { B.aimAt = null; B.cd = 1 + Math.random(); return; }
    B.cd -= dt;
    const used = this.used[ph.cyc] || 0;
    if (used >= SHOTS) return;
    const tgs = this.targets(ctx);
    if (!tgs.length) return;
    if (!B.aimAt || !tgs.find((x) => x.id === B.aimAt.id)) {
      const tg = tgs[Math.floor(Math.random() * tgs.length)];
      const h = tg.flags & 256 ? 0.25 : tg.flags & 1 ? 0.65 : 1.15;
      B.aimAt = { id: tg.id, off: new THREE.Vector3((Math.random() - 0.5) * 0.9, h + (Math.random() - 0.5) * 0.5, 0) };
      B.track = 0;
    }
    const tg = tgs.find((x) => x.id === B.aimAt.id);
    B.track += dt;
    const goal = tg.pos.clone().add(B.aimAt.off);
    const wob = new THREE.Vector3(Math.sin(B.track * 3) * 0.5, Math.cos(B.track * 2.3) * 0.3, 0).multiplyScalar(Math.max(0.1, 1 - B.track * 0.8));
    const d = goal.add(wob).sub(this.eye).normalize();
    this.aimT -= dt;
    if (this.aimT <= 0) { this.aimT = 0.08; ctx.send({ k: 'aim', d: d.toArray().map((v) => +v.toFixed(4)) }); }
    if (B.cd <= 0 && B.track > 1.1) {
      this.fireAt(ctx, d, true);
      B.cd = BOLT + 0.6 + Math.random() * 1.2; B.aimAt = null;
    }
  },

  onNet(ctx, msg) {
    const d = msg.d;
    if (d.k === 'aim') { this.aimGoal.set(...d.d).normalize(); return; }
    if (d.k !== 'shot') return;
    this.seen[d.c] = (this.seen[d.c] || 0) + 1;
    // 3발을 다 쏘면 턴 종료 → 다음 저격수 (쏜 사람, BOT이면 방장이 알림)
    if (this.seen[d.c] >= SHOTS && !this.ended && (msg.id === ctx.myId && (ctx.role === 'sniper' || d.bot))) { this.ended = true; ctx.endEarly?.(); }
    const o = new THREE.Vector3(...d.o); const e = new THREE.Vector3(...d.e); const D = new THREE.Vector3(...d.d);
    const mz = o.clone().add(new THREE.Vector3(0, -0.2, 0)).addScaledVector(D, 0.8);
    if (ctx.role !== 'sniper') { ctx.fx.flash(mz, 0xffc070, 80); ctx.sfx.sniper(0.7); }
    ctx.fx.tracer(ctx.role === 'sniper' ? mz.clone().addScaledVector(D, 6) : mz, e);
    for (const b of d.b || []) this.bar.breakPiece(b.id, b.p, d.d);
    if (d.g) ctx.fx.burst(e, { n: 12, color: 0x6a5a44, speed: 3, size: 0.06, life: 0.9, up: 2.5 });
    if (!d.h) { if (ctx.role === 'sniper') ctx.center('빗나감', 0.9); return; }
    const H = d.h; const P = new THREE.Vector3(...H.p);
    ctx.fx.blood(P.clone().add(new THREE.Vector3(0, -0.3, 0)));
    const label = `${H.part === 'head' ? '헤드샷!' : PART[H.part]} -${H.dmg}${H.pen ? ' (관통)' : ''}`;
    if (ctx.role === 'sniper') ctx.center(label, 1.2);
    const killer = d.bot ? 'BOT' : msg.id;
    if (H.id === ctx.myId && localActive(ctx)) {
      this.hp = Math.max(0, this.hp - H.dmg);
      if (this.hp <= 0) ctx.kill(H.part === 'head' ? '저격당함 — 머리' : '저격당함', killer, { dir: e.clone().sub(o), gore: H.part === 'head' ? 'head' : 'shot' });
      else {
        ctx.center(`${label} · 체력 ${this.hp}`, 1.8);
        ctx.sfx.thud(1);
        ctx.avatars().find((a) => a.isLocal)?.avatar.stagger();
      }
    } else ctx.avatars().find((a) => a.id === H.id)?.avatar.stagger();
  },
};
