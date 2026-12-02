// 렌더러, 분위기(안개/조명), 재질, 충돌 박스 관리
import * as THREE from 'three';

function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noise(g, s, base, spread, n = 9000) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const v = Math.random() * spread;
    g.fillStyle = `rgba(${v},${v * 0.92},${v * 0.85},${Math.random() * 0.25})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
}

function stains(g, s, color, count) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 10 + Math.random() * 60;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, color); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export function makeMaterials() {
  const concrete = canvasTex(256, (g, s) => { noise(g, s, '#4a4743', 120); stains(g, s, 'rgba(20,16,12,0.35)', 14);
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.strokeRect(0, 0, s, s); });
  const rust = canvasTex(256, (g, s) => { noise(g, s, '#4b3426', 150, 12000); stains(g, s, 'rgba(120,50,20,0.4)', 20);
    stains(g, s, 'rgba(10,8,6,0.4)', 10); });
  const metal = canvasTex(256, (g, s) => { noise(g, s, '#3d4043', 90); for (let y = 0; y < s; y += 32) {
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, s, 2); } stains(g, s, 'rgba(90,40,15,0.35)', 8); });
  const hazard = canvasTex(128, (g, s) => { g.fillStyle = '#1b1712'; g.fillRect(0, 0, s, s); g.fillStyle = '#a8862b';
    for (let i = -s; i < s * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - s, s); g.lineTo(i - s, s); g.fill(); }
    noise(g, s, 'rgba(0,0,0,0)', 60, 2000); });
  const grate = canvasTex(128, (g, s) => { g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, s, s); g.strokeStyle = '#4b4741'; g.lineWidth = 5;
    for (let i = 0; i <= s; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, s); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(s, i); g.stroke(); } });
  const dirt = canvasTex(256, (g, s) => { noise(g, s, '#2c261f', 90, 14000); stains(g, s, 'rgba(0,0,0,0.4)', 25); });
  const tile = canvasTex(128, (g, s) => { noise(g, s, '#55514b', 80, 3000); g.strokeStyle = '#141210'; g.lineWidth = 6; g.strokeRect(0, 0, s, s);
    stains(g, s, 'rgba(70,10,5,0.25)', 2); });

  const std = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0.1, ...extra });
  return {
    concrete: std(concrete), rust: std(rust, { metalness: 0.4, roughness: 0.75 }), metal: std(metal, { metalness: 0.6, roughness: 0.55 }),
    hazard: std(hazard), grate: std(grate, { metalness: 0.5 }), dirt: std(dirt), tile: std(tile),
    dark: new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 1 }),
    blood: new THREE.MeshStandardMaterial({ color: 0x3d0605, roughness: 0.35, metalness: 0.1 }),
    glowRed: new THREE.MeshBasicMaterial({ color: 0xff2a14 }),
    glowGreen: new THREE.MeshBasicMaterial({ color: 0x4dff6a }),
    glowYellow: new THREE.MeshBasicMaterial({ color: 0xffc23a }),
    glowWhite: new THREE.MeshBasicMaterial({ color: 0xf2ead8 }),
    tex: { concrete, rust, metal, hazard, grate, dirt, tile },
  };
}

// 충돌 박스: mesh와 함께 AABB를 갖는다. dynamic이면 매 프레임 mesh에서 다시 계산.
export class Collider {
  constructor(mesh, opts = {}) {
    this.mesh = mesh;
    this.box = new THREE.Box3();
    this.dynamic = !!opts.dynamic;
    this.conveyor = opts.conveyor || null; // THREE.Vector3 (m/s)
    this.onStep = opts.onStep || null;
    this.tag = opts.tag || null;
    this.enabled = true;
    this.prev = new THREE.Vector3();
    this.delta = new THREE.Vector3();
    this.refresh(true);
  }
  refresh(first = false) {
    this.mesh.updateMatrixWorld(true);
    const c = new THREE.Vector3();
    this.box.setFromObject(this.mesh);
    this.box.getCenter(c);
    if (first) this.prev.copy(c);
    this.delta.subVectors(c, this.prev);
    this.prev.copy(c);
  }
}

export class World {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 600);
    this.mat = makeMaterials();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.colliders = [];
    this.flickers = [];
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  clear() {
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.colliders = [];
    this.flickers = [];
  }

  atmosphere({ fog = 0x070707, density = 0.045, ambient = 0x2b2622, ambientI = 0.6, hemi = 0x3a3530 } = {}) {
    ambientI *= 6; density *= 0.45;
    // 안개 색도 너무 검지 않게 살짝 들어 올린다 (눈 피로 감소)
    fog = new THREE.Color(fog).lerp(new THREE.Color(0x2a2724), 0.45).getHex();
    this.scene.background = new THREE.Color(fog);
    this.scene.fog = new THREE.FogExp2(fog, density);
    // 바탕빛: 종목별 색은 살리되 너무 어둡지 않게 밝은 쪽으로 당긴다
    const amb = new THREE.Color(ambient).lerp(new THREE.Color(0x8f877a), 0.45);
    this.root.add(new THREE.AmbientLight(amb, ambientI * 0.5));
    const h = new THREE.HemisphereLight(new THREE.Color(hemi).lerp(new THREE.Color(0xb8b0a0), 0.5), 0x2a241e, 1.6);
    this.root.add(h);
    // 위에서 은은하게 비추는 보조광 (그림자 없음) — 장면 전체 윤곽이 보이도록
    const fill = new THREE.DirectionalLight(0xfff0dc, 1.1);
    fill.position.set(6, 14, -5); this.root.add(fill, fill.target);
  }

  // 깜빡이는 점광원
  lamp(x, y, z, color = 0xffb46b, intensity = 30, dist = 22, { flicker = 0.25, shadow = false, bulb = true } = {}) {
    intensity *= 3.5;
    const l = new THREE.PointLight(color, intensity, dist * 1.3, 1.4);
    l.position.set(x, y, z);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; }
    this.root.add(l);
    if (bulb) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color }));
      b.position.copy(l.position); this.root.add(b);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5), this.mat.dark);
      cage.position.set(x, y + 0.8, z); this.root.add(cage);
      l.userData.bulb = b;
    }
    this.flickers.push({ light: l, base: intensity, amt: flicker, seed: Math.random() * 100, off: 0 });
    return l;
  }

  spot(x, y, z, tx, ty, tz, color = 0xfff1d6, intensity = 200, angle = 0.35, dist = 80, shadow = true) {
    const s = new THREE.SpotLight(color, intensity * 2, dist, angle, 0.4, 1.1);
    s.position.set(x, y, z); s.target.position.set(tx, ty, tz);
    if (shadow) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0005; }
    this.root.add(s, s.target);
    return s;
  }

  // 중심 좌표 기준 박스. opts.collide=false면 충돌 없음
  box(x, y, z, w, h, d, mat, opts = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = opts.cast !== false; m.receiveShadow = true;
    const uvs = opts.uv ?? 0.4;
    if (uvs) scaleUV(m.geometry, w, h, d, uvs);
    (opts.parent || this.root).add(m);
    if (opts.collide !== false) {
      const c = new Collider(m, opts);
      this.colliders.push(c);
      m.userData.collider = c;
    }
    return m;
  }

  removeCollider(mesh) {
    const c = mesh.userData.collider;
    if (c) this.colliders = this.colliders.filter((x) => x !== c);
  }

  // 바닥 판(윗면 높이 top 기준)
  floor(x, z, w, d, mat, top = 0, thick = 1, opts = {}) {
    return this.box(x, top - thick / 2, z, w, thick, d, mat, { uv: opts.uv ?? 0.25, ...opts });
  }

  update(dt, time) {
    for (const c of this.colliders) if (c.dynamic) c.refresh();
    for (const f of this.flickers) {
      if (!f.amt) continue;
      const n = Math.sin(time * 13 + f.seed) * Math.sin(time * 7.3 + f.seed * 2);
      let k = 1 - f.amt * (0.5 + 0.5 * n);
      if (Math.random() < 0.004 * f.amt * 4) f.off = 0.08 + Math.random() * 0.25;
      if (f.off > 0) { f.off -= dt; k = 0.05; }
      f.light.intensity = f.base * k;
      if (f.light.userData.bulb) f.light.userData.bulb.visible = k > 0.3;
    }
  }
}

// 박스 UV를 월드 크기에 맞춰 반복
function scaleUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv; const n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const [a, b] = nx > 0.5 ? [d, h] : ny > 0.5 ? [w, d] : [w, h];
    uv.setXY(i, uv.getX(i) * a * s, uv.getY(i) * b * s);
  }
  uv.needsUpdate = true;
}
